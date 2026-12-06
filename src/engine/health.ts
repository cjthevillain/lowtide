/**
 * Live health per outside source, from the calls the engine actually made (no extra traffic). Every payload carries
 * a copy, and GET /api/health shows the same thing.
 *
 *  unknown   no call yet (cold start), or live data is switched off
 *  ok        recent calls answered, quickly
 *  slow      answering, but slowly, or we are serving a cached value or waiting out a rate limit
 *  degraded  some recent calls failed (for example rate limits)
 *  down      every recent call failed
 */
import type { CoinGeckoKeyStatus, ExternalSource, SourceHealth, SourceStatus } from "@/contracts/client";
import { KEY_PROBLEM_WORDS, SOURCE_NOUN } from "@/contracts/labels";

const WINDOW_MS = 120_000;
/** CoinGecko's error code for a call the key's plan does not include (sent with a 401). */
const PLAN_RESTRICTED = 10005;
/** A source answering slower than this (median over the window) counts as slow. */
const SLOW_MS: Record<ExternalSource, number> = { coingecko: 2500, jupiter: 2500, solana_rpc: 2500 };

type Event = { at: number; ok: boolean; ms: number; rateLimited: boolean };

export class SourceHealthTracker {
  private events: Event[] = [];
  private lastOkAt: number | null = null;
  private checkedAt: number | null = null;
  private cachedFrom: number | null = null;
  private waitingUntil = 0;
  /** CoinGecko only: the key's status; undefined while a key is set and no call has said. */
  private key: CoinGeckoKeyStatus | undefined;

  constructor(
    readonly source: ExternalSource,
    private readonly now: () => number,
    private readonly offline = false,
    keySet?: boolean,
  ) {
    if (source === "coingecko" && keySet === false) this.key = "missing";
  }

  /**
   * CoinGecko answered a call made with the key: 401 or 403 is a rejected key, any other answer an accepted one. A 401
   * that says "Plan Restricted" (error code 10005) is a call outside the key's plan: the key itself was accepted.
   */
  keyAnswered(httpStatus: number, body?: unknown): void {
    if (this.key === "missing") return;
    const code = (body as { status?: { error_code?: unknown } } | null)?.status?.error_code;
    this.key = (httpStatus === 401 || httpStatus === 403) && code !== PLAN_RESTRICTED ? "rejected" : "ok";
  }

  /** The key's status (CoinGecko only; undefined while not known). Never the key. */
  keyStatus(): CoinGeckoKeyStatus | undefined {
    return this.source === "coingecko" ? this.key : undefined;
  }

  record(ok: boolean, ms: number, rateLimited = false): void {
    const at = this.now();
    this.checkedAt = at;
    if (ok) {
      this.lastOkAt = at;
      this.cachedFrom = null;
    }
    this.events.push({ at, ok, ms, rateLimited });
    this.prune(at);
  }

  /** We answered with a cached value read at `readAt` because the source failed. */
  servedCached(readAt: number): void {
    if (this.cachedFrom === null || readAt < this.cachedFrom) this.cachedFrom = readAt;
  }

  /** We are holding calls back until `untilMs` (a rate-limit pause). */
  waitingFor(untilMs: number): void {
    this.waitingUntil = Math.max(this.waitingUntil, untilMs);
  }

  private prune(now: number) {
    const from = now - WINDOW_MS;
    while (this.events.length && this.events[0]!.at < from) this.events.shift();
  }

  snapshot(): SourceHealth {
    const now = this.now();
    this.prune(now);
    const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
    const noun = SOURCE_NOUN[this.source];
    const key = this.keyStatus();
    const base = {
      source: this.source,
      checkedAt: iso(this.checkedAt),
      lastOkAt: iso(this.lastOkAt),
      showingCachedFrom: iso(this.cachedFrom),
      ...(key ? { keyStatus: key } : {}),
    };
    const rateLimited = this.events.some((e) => e.rateLimited) || now < this.waitingUntil;
    const make = (status: SourceStatus, message: string | null): SourceHealth => ({
      ...base,
      status,
      message,
      rateLimited,
    });

    if (this.offline) return make("unknown", "Live data is off on this server.");
    // CoinGecko with no key, or a key it turned down: down until the key is fixed, whatever the last calls did.
    if (key === "missing" || key === "rejected") return make("down", KEY_PROBLEM_WORDS[key]);
    if (!this.events.length) return this.checkedAt === null ? make("unknown", "Not checked yet.") : this.quiet(make);
    const fails = this.events.filter((e) => !e.ok).length;
    const oks = this.events.length - fails;
    if (fails && !oks) return make("down", `${noun} are down right now. Numbers that need them say Not available.`);
    if (fails) {
      return make(
        "degraded",
        rateLimited
          ? `${noun} are busy right now. Some numbers say Not available.`
          : `${noun} are partly down. Some numbers say Not available.`,
      );
    }
    const times = this.events.map((e) => e.ms).sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)]!;
    if (this.cachedFrom !== null)
      return make("slow", `${noun} are slow right now. Some numbers are from a little earlier.`);
    if (median > SLOW_MS[this.source] || now < this.waitingUntil) return make("slow", `${noun} are slow right now.`);
    return make("ok", null);
  }

  /** No call in the window: report the last known state as ok when the last call was fine. */
  private quiet(make: (s: SourceStatus, m: string | null) => SourceHealth): SourceHealth {
    if (this.lastOkAt !== null && this.lastOkAt === this.checkedAt) return make("ok", null);
    return make("unknown", "Not checked lately.");
  }
}

export type HealthBoard = Record<ExternalSource, SourceHealthTracker>;

export function createHealthBoard(now: () => number, offline: boolean, coingeckoKeySet = true): HealthBoard {
  return {
    coingecko: new SourceHealthTracker("coingecko", now, offline, coingeckoKeySet),
    jupiter: new SourceHealthTracker("jupiter", now, offline),
    solana_rpc: new SourceHealthTracker("solana_rpc", now, offline),
  };
}

export const healthList = (b: HealthBoard): SourceHealth[] => [
  b.coingecko.snapshot(),
  b.jupiter.snapshot(),
  b.solana_rpc.snapshot(),
];
