import "@tanstack/react-start/server-only";
/**
 * The watcher: one loop in the server process that checks every enabled watch about every `checkEveryMinutes`.
 *
 *  - Watches of the same wallet share one check. Wallets are checked one at a time, the most overdue first.
 *  - A check is the engine's watch report (Engine.watchView): a visitor's fresh snapshot when there is one, else a
 *    private snapshot whose calls go through the watcher's own budget (WATCH_SHARE_PCT of each measured free limit,
 *    queued below every visitor). Docs: docs/ARCHITECTURE.md, Watch (the load math and the capacity).
 *  - Each watch's rules turn the check into alerts (rules.ts). Alerts are saved first, then pushed, except in the
 *    watch's quiet hours (saved, not pushed). A subscription the push service calls gone deletes the watch.
 *  - A failed check is tried again after 1, 2, 4... minutes (at most the check interval); lastCheckedAt only moves on
 *    a check that read the wallet.
 *  - Each round first deletes the watches whose lease has ended (lease.ts); a complete check counts the empty checks
 *    in a row that end one.
 * The loop never runs when the engine is offline (CI) or push is not configured.
 */
import { randomBytes } from "node:crypto";
import { WATCH_PUSH_TITLE, type WatchPushPayload } from "@/contracts";
import type { EngineResult, WatchView } from "@/engine/engine";
import { endLeases } from "./lease";
import { evaluate, inQuietHours, seenIn, withNewAlerts } from "./rules";
import type { StoredWatch, WatchStore } from "./store";
import type { PushSender } from "./push";

const MINUTE = 60_000;
/** How often the loop looks for due wallets. */
export const WATCH_TICK_MS = 15_000;

export type WatcherDeps = {
  store: WatchStore;
  view: (address: string) => Promise<EngineResult<WatchView>>;
  send: PushSender;
  now: () => number;
  everyMinutes: number;
  log?: (msg: string) => void;
};

export type CheckOutcome = {
  address: string;
  ok: boolean;
  watches: number;
  alerts: number;
  pushed: number;
  quiet: number;
  gone: number;
  reused: boolean;
};

export const newAlertId = () => `al_${randomBytes(12).toString("base64url")}`;

export class Watcher {
  private failures = new Map<string, { count: number; until: number }>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<unknown> | null = null;
  private stopped = true;
  private halted = false;

  constructor(private readonly d: WatcherDeps) {}

  /** Wallets with an enabled watch whose last check is older than the interval (never checked first). */
  due(): string[] {
    const now = this.d.now();
    const last = new Map<string, number>();
    for (const w of this.d.store.all()) {
      if (!w.enabled) continue;
      const at = w.lastCheckedAt ? Date.parse(w.lastCheckedAt) : 0;
      last.set(w.address, Math.min(last.get(w.address) ?? Infinity, at));
    }
    return [...last]
      .filter(([a, at]) => now - at >= this.d.everyMinutes * MINUTE && (this.failures.get(a)?.until ?? 0) <= now)
      .sort((a, b) => a[1] - b[1])
      .map(([a]) => a);
  }

  /** Checks one wallet for all its enabled watches: rules, save, push. */
  async checkAddress(address: string): Promise<CheckOutcome> {
    const out: CheckOutcome = {
      address,
      ok: false,
      watches: 0,
      alerts: 0,
      pushed: 0,
      quiet: 0,
      gone: 0,
      reused: false,
    };
    const r: EngineResult<WatchView> = await this.d.view(address).catch((e: unknown) => ({
      ok: false as const,
      error: {
        code: "internal" as const,
        message: String((e as Error)?.message ?? e).slice(0, 200) || "check failed",
        requestId: null,
      },
    }));
    const now = this.d.now();
    if (!r.ok) {
      const count = (this.failures.get(address)?.count ?? 0) + 1;
      this.failures.set(address, { count, until: now + Math.min(this.d.everyMinutes, 2 ** (count - 1)) * MINUTE });
      this.d.log?.(
        `check failed (${r.error.code}); next try in ${Math.min(this.d.everyMinutes, 2 ** (count - 1))} min`,
      );
      return out;
    }
    this.failures.delete(address);
    out.ok = true;
    out.reused = r.value.reused;
    const seen = seenIn(r.value.report, r.value.reserves, now, r.value.held);
    // Watches may have changed while the check ran: read them again.
    for (const { watchId } of this.d.store.all().filter((x) => x.address === address)) {
      const w = this.d.store.get(watchId);
      if (!w || !w.enabled) continue;
      out.watches++;
      const { memory, alerts } = evaluate({ address, rules: w.rules, memory: w.memory, seen, newId: newAlertId });
      const next: StoredWatch = {
        ...w,
        memory,
        lastCheckedAt: new Date(now).toISOString(),
        alerts: withNewAlerts(w.alerts, alerts),
        // An incomplete check says nothing about an empty wallet: the count waits for a complete one.
        emptyChecks: seen.complete ? (memory.wallet?.empty ? w.emptyChecks + 1 : 0) : w.emptyChecks,
      };
      await this.d.store.put(next);
      out.alerts += alerts.length;
      if (!alerts.length) continue;
      if (inQuietHours(w.rules.quietHours, now)) {
        out.quiet += alerts.length;
        continue;
      }
      for (const a of alerts) {
        const payload: WatchPushPayload = { title: WATCH_PUSH_TITLE, body: a.text, url: "/watch", tag: a.id };
        const sent = await this.d.send(w.push, payload);
        if (sent.ok) out.pushed++;
        else if (sent.gone) {
          await this.d.store.remove(w.watchId);
          out.gone++;
          break;
        }
      }
    }
    return out;
  }

  /** One round: ends the watches whose lease is over, then checks every due wallet, one at a time. */
  async round(): Promise<CheckOutcome[]> {
    const ended = await endLeases(this.d.store, this.d.now(), this.d.everyMinutes);
    if (ended) this.d.log?.(`${ended} watch(es) ended: unused or empty`);
    const outcomes: CheckOutcome[] = [];
    for (const address of this.due()) {
      if (this.halted) break;
      outcomes.push(await this.checkAddress(address));
    }
    return outcomes;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.halted = false;
    const tick = async () => {
      this.timer = null;
      if (this.stopped) return;
      try {
        await this.d.store.load();
        this.running = this.round();
        const outcomes = (await this.running) as CheckOutcome[];
        const alerts = outcomes.reduce((s, o) => s + o.alerts, 0);
        if (outcomes.length)
          this.d.log?.(
            `checked ${outcomes.length} wallet(s), ${outcomes.filter((o) => o.ok).length} ok, ${alerts} alert(s)`,
          );
      } catch (e) {
        this.d.log?.(`round failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      } finally {
        this.running = null;
      }
      if (!this.stopped) {
        this.timer = setTimeout(tick, WATCH_TICK_MS);
        this.timer.unref?.();
      }
    };
    this.timer = setTimeout(tick, 1_000);
    this.timer.unref?.();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.halted = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running;
  }
}
