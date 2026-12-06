import "@tanstack/react-start/server-only";
/**
 * The Watch API (spec: docs/ARCHITECTURE.md, Watch). No accounts: creating a watch returns
 * a watchId, the only key to it. Errors use the ApiError contract.
 *
 *   GET    /api/watch/config         -> WatchConfig
 *   POST   /api/watch                -> 201 WatchState   (503 service_unavailable/push without VAPID keys,
 *                                                          503 service_unavailable/watch when the watcher is full)
 *   GET    /api/watch/$watchId       -> WatchState        (404 when unknown)
 *   PATCH  /api/watch/$watchId       -> WatchState        (body { enabled?, rules? })
 *   DELETE /api/watch/$watchId       -> 204
 *   POST   /api/watch/$watchId/test  -> 202 WatchState    (one test push; at most one a minute per watch, else 429)
 *
 * Limits per IP: every Watch call takes from a requests bucket (bursts of 30, then one every 2 s) and creating a watch
 * from a smaller one (5, then one every 2 minutes); one network holds at most WATCH_MAX_PER_NETWORK watches. Watches
 * end on their own when unused (lease.ts), so Watch never stays full. Bodies are JSON, at most 8 KB. The push endpoint must be a known
 * browser push service. The log never gets a watch id, an address or a push endpoint.
 */
import { createHash } from "node:crypto";
import {
  API_ERROR_STATUS,
  WATCH_CHECK_EVERY_MINUTES,
  WATCH_PUSH_TITLE,
  WATCH_TEST_EVERY_SEC,
  WATCH_TEST_TEXT,
  WatchConfig,
  WatchCreateRequest,
  WatchId,
  WatchState,
  WatchUpdateRequest,
  type ApiError,
} from "@/contracts";
import { createBudget, MEASURED_PER_10S, PUBLIC_RPC_URL } from "@/engine/context";
import { getEngine, type Engine } from "@/engine/engine";
import { apiError, json } from "../http";
import { clientIp, IpRateLimiter } from "../rate-limit";
import {
  createPushSender,
  isPushService,
  isUsableKey,
  pushSenderFor,
  vapidFromEnv,
  type PushSender,
  type Vapid,
} from "./push";
import { creatorOf, endLeases, leaseEnded, renewed, WATCH_MAX_PER_NETWORK } from "./lease";
import { emptyMemory } from "./rules";
import { newWatchId, watchDir, WatchStore, type StoredWatch } from "./store";
import { Watcher } from "./watcher";

type Result<T> = { ok: true; status: number; value: T } | { ok: false; status: number; error: ApiError };

/** The watcher's share of each measured free limit, in percent (under the 20% ceiling, retries included). */
export const WATCH_SHARE_PCT = 15;
/** Quoted rows assumed per wallet for the capacity (the five research wallets of 2-3 Dec had 3 to 24). */
export const WATCH_ROWS_ASSUMED = 20;
/** Watches kept at most, whatever the wallets (each is a small file). */
export const WATCH_MAX_WATCHES = 2_000;
export const WATCH_BODY_MAX_BYTES = 8 * 1024;
export const WATCH_LIMITS = {
  requests: { capacity: 30, refillPerSec: 0.5 },
  create: { capacity: 5, refillPerSec: 1 / 120 },
} as const;
const TEST_TTL_SEC = 300;

/**
 * How many different wallets the watcher can check once per interval inside its share, with 20% to spare: the RPC
 * share for getTokenAccountsByOwner (two per wallet, SPL Token and Token-2022) and the quote share (one full-sale quote
 * per row, WATCH_ROWS_ASSUMED rows). Public endpoints: 12 wallets at 5 minutes, 24 at 10.
 */
export function watchCapacity(everyMinutes: number, publicRpc: boolean): number {
  const windows = (everyMinutes * 60) / 10;
  const share = (perWindow: number) => Math.max(1, Math.floor((perWindow * WATCH_SHARE_PCT) / 100));
  const byRpc = (windows * share(MEASURED_PER_10S.rpc.getTokenAccountsByOwner! * (publicRpc ? 1 : 4))) / 2;
  const byQuotes = (windows * share(MEASURED_PER_10S.jupiter)) / WATCH_ROWS_ASSUMED;
  return Math.max(1, Math.floor(Math.min(byRpc, byQuotes) * 0.8));
}

/** LOWTIDE_WATCH_EVERY_MINUTES (a whole number, 1 to 60), else WATCH_CHECK_EVERY_MINUTES. */
export function everyMinutesFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number(env.LOWTIDE_WATCH_EVERY_MINUTES?.trim());
  return Number.isInteger(n) && n >= 1 && n <= 60 ? n : WATCH_CHECK_EVERY_MINUTES;
}

export type WatchDeps = {
  store: WatchStore;
  vapid: Vapid | null;
  send: PushSender | null;
  everyMinutes: number;
  maxAddresses: number;
  now: () => number;
  requests: IpRateLimiter;
  creates: IpRateLimiter;
  /** watchId -> last test push (ms). */
  lastTest: Map<string, number>;
};

export function createWatchDeps(opts: Partial<WatchDeps> & Pick<WatchDeps, "store">): WatchDeps {
  const now = opts.now ?? Date.now;
  return {
    vapid: null,
    send: opts.vapid ? createPushSender(opts.vapid) : null,
    everyMinutes: WATCH_CHECK_EVERY_MINUTES,
    maxAddresses: watchCapacity(opts.everyMinutes ?? WATCH_CHECK_EVERY_MINUTES, true),
    requests: new IpRateLimiter(WATCH_LIMITS.requests, now),
    creates: new IpRateLimiter(WATCH_LIMITS.create, now),
    lastTest: new Map(),
    ...opts,
    now,
  };
}

// ---------------------------------------------------------------- the process-wide service

type Service = { deps: WatchDeps; watcher: Watcher | null };
const SERVICE = Symbol.for("lowtide.watch");
const holder = globalThis as { [SERVICE]?: Service };
const log = (msg: string) => console.log(`[watch] ${msg}`);

/** The process-wide Watch deps, from the environment (one per process, shared by the routes and the plugin). */
export function watchService(): Service {
  if (holder[SERVICE]) return holder[SERVICE];
  const { vapid, problem } = vapidFromEnv();
  if (problem) log(`push is off: ${problem}`);
  const engine = getEngine();
  const everyMinutes = everyMinutesFromEnv();
  const max = Number(process.env.LOWTIDE_WATCH_MAX_WALLETS?.trim());
  const deps = createWatchDeps({
    store: new WatchStore(watchDir()),
    vapid,
    // Offline (CI) nothing goes out, pushes included: a send fails without a call. The end-to-end test hook
    // (LOWTIDE_E2E_PUSH_SINK, push.ts) sends every push to a local mock push service instead, and logs that it is on.
    send: pushSenderFor(vapid, { offline: engine.ctx.offline, log }),
    everyMinutes,
    maxAddresses:
      Number.isInteger(max) && max > 0 ? max : watchCapacity(everyMinutes, engine.ctx.config.rpcUrl === PUBLIC_RPC_URL),
  });
  holder[SERVICE] = { deps, watcher: null };
  return holder[SERVICE];
}

/** Starts the watcher loop (the Nitro plugin calls this on boot). Off when offline or when push is not configured. */
export function startWatcher(engine: Engine = getEngine()): Watcher | null {
  const svc = watchService();
  if (svc.watcher) return svc.watcher;
  if (engine.ctx.offline) {
    log("offline: the watcher is off");
    return null;
  }
  if (!svc.deps.send) {
    log("push is not configured: the watcher is off");
    return null;
  }
  const budget = createBudget("watch", WATCH_SHARE_PCT, engine.ctx.clock, {
    publicRpc: engine.ctx.config.rpcUrl === PUBLIC_RPC_URL,
    coingeckoPlan: engine.ctx.config.coingeckoPlan,
  });
  svc.watcher = new Watcher({
    store: svc.deps.store,
    view: (a) => engine.watchView(a, budget),
    send: svc.deps.send,
    now: svc.deps.now,
    everyMinutes: svc.deps.everyMinutes,
    log,
  });
  svc.watcher.start();
  log(`checking each watched wallet every ${svc.deps.everyMinutes} min (up to ${svc.deps.maxAddresses} wallets)`);
  return svc.watcher;
}

// ---------------------------------------------------------------- results

const fail = (error: ApiError): Result<never> => ({ ok: false, status: API_ERROR_STATUS[error.code], error });
const NOT_FOUND = fail({
  code: "not_found",
  message: "There is no watch with this id. It may have been deleted, or its notifications were switched off.",
});
const PUSH_OFF = fail({
  code: "service_unavailable",
  feature: "push",
  message: "Alerts aren't switched on yet on this server.",
  retryAfterSec: null,
});

function limited(d: WatchDeps, ip: string, create = false): Result<never> | null {
  const wait = d.requests.take(ip) || (create ? d.creates.take(ip) : 0);
  return wait
    ? fail({
        code: "rate_limited",
        message: "Too many Watch requests from this connection. Try again soon.",
        retryAfterSec: wait,
      })
    : null;
}

const invalid = (message: string, issues: { path: string; message: string }[]): Result<never> =>
  fail({ code: "invalid_request", message, issues: issues.slice(0, 20) });

function zodIssues(e: { issues: { path: PropertyKey[]; message: string }[] }) {
  return e.issues.map((i) => ({ path: i.path.map(String).join(".") || "(body)", message: i.message }));
}

export function stateOf(w: StoredWatch, d: WatchDeps): WatchState {
  return WatchState.parse({
    watchId: w.watchId,
    subscription: { address: w.address, enabled: w.enabled, rules: w.rules, push: "on" },
    alerts: w.alerts,
    lastCheckedAt: w.lastCheckedAt,
    checkEveryMinutes: d.everyMinutes,
  });
}

export function configOf(d: WatchDeps): WatchConfig {
  return WatchConfig.parse({
    push: d.vapid ? "ready" : "not_configured",
    vapidPublicKey: d.vapid?.publicKey ?? null,
    checkEveryMinutes: d.everyMinutes,
  });
}

/** The watch, or null when there is none or its lease has ended (then it is deleted now). */
async function found(d: WatchDeps, id: string): Promise<StoredWatch | null> {
  if (!WatchId.safeParse(id).success) return null;
  await d.store.load();
  const w = d.store.get(id);
  if (w && leaseEnded(w, d.now(), d.everyMinutes)) {
    await d.store.remove(w.watchId);
    return null;
  }
  return w;
}

/** The device asked about its watch: renew the lease (saved at most once per WATCH_SEEN_SAVE_MS). */
async function seen(d: WatchDeps, w: StoredWatch): Promise<StoredWatch> {
  const next = renewed(w, d.now());
  if (!next) return w;
  await d.store.put(next);
  return next;
}

const FULL = fail({
  code: "service_unavailable",
  feature: "watch",
  message: "Watch is full right now: it checks only as many wallets as its share of the data limits allows.",
  retryAfterSec: null,
});

export async function createResult(body: unknown, ip: string, d: WatchDeps): Promise<Result<WatchState>> {
  const stop = limited(d, ip, true);
  if (stop) return stop;
  if (!d.vapid) return PUSH_OFF;
  const parsed = WatchCreateRequest.safeParse(body);
  if (!parsed.success) {
    const issues = zodIssues(parsed.error);
    if (issues.every((i) => i.path === "address" || i.path.startsWith("address.")))
      return fail({
        code: "invalid_address",
        message: "That is not a Solana address. Check it and paste again.",
        field: "address",
      });
    return invalid("Check the watch settings and try again.", issues);
  }
  const req = parsed.data;
  if (!isPushService(req.push.endpoint))
    return invalid("This browser's push service is not one we can send to.", [
      { path: "push.endpoint", message: "not a known browser push service" },
    ]);
  if (!isUsableKey(req.push.keys.p256dh))
    return invalid("This browser's push key is not valid.", [
      { path: "push.keys.p256dh", message: "not a P-256 public key" },
    ]);
  await d.store.load();
  const now = d.now();
  await endLeases(d.store, now, d.everyMinutes);
  const creator = creatorOf(ip, d.vapid.privateKey);
  if (d.store.all().filter((w) => w.creator === creator).length >= WATCH_MAX_PER_NETWORK)
    return fail({
      code: "service_unavailable",
      feature: "watch",
      message: `This connection already has ${WATCH_MAX_PER_NETWORK} watches. Stop one to start another.`,
      retryAfterSec: null,
    });
  const watched = d.store.all().some((w) => w.address === req.address);
  if (d.store.size >= WATCH_MAX_WATCHES || (!watched && d.store.addresses() >= d.maxAddresses)) return FULL;
  const w: StoredWatch = {
    v: 1,
    watchId: newWatchId(),
    address: req.address,
    rules: req.rules,
    enabled: true,
    push: req.push,
    createdAt: new Date(now).toISOString(),
    lastCheckedAt: null,
    alerts: [],
    memory: emptyMemory(),
    lastSeenAt: new Date(now).toISOString(),
    emptyChecks: 0,
    creator,
  };
  await d.store.put(w);
  return { ok: true, status: 201, value: stateOf(w, d) };
}

export async function getResult(id: string, ip: string, d: WatchDeps): Promise<Result<WatchState>> {
  const stop = limited(d, ip);
  if (stop) return stop;
  const w = await found(d, id);
  return w ? { ok: true, status: 200, value: stateOf(await seen(d, w), d) } : NOT_FOUND;
}

export async function updateResult(id: string, body: unknown, ip: string, d: WatchDeps): Promise<Result<WatchState>> {
  const stop = limited(d, ip);
  if (stop) return stop;
  const parsed = WatchUpdateRequest.safeParse(body);
  if (!parsed.success) return invalid("Check the watch settings and try again.", zodIssues(parsed.error));
  const w = await found(d, id);
  if (!w) return NOT_FOUND;
  const enabled = parsed.data.enabled ?? w.enabled;
  // A watch switched back on starts over: what it remembered may be days old.
  const memory = enabled && !w.enabled ? emptyMemory() : w.memory;
  const next: StoredWatch = {
    ...w,
    enabled,
    rules: parsed.data.rules ?? w.rules,
    memory,
    lastSeenAt: new Date(d.now()).toISOString(),
  };
  await d.store.put(next);
  return { ok: true, status: 200, value: stateOf(next, d) };
}

export async function deleteResult(id: string, ip: string, d: WatchDeps): Promise<Result<null>> {
  const stop = limited(d, ip);
  if (stop) return stop;
  const w = await found(d, id);
  if (!w) return NOT_FOUND;
  await d.store.remove(w.watchId);
  d.lastTest.delete(w.watchId);
  return { ok: true, status: 204, value: null };
}

export async function testResult(id: string, ip: string, d: WatchDeps): Promise<Result<WatchState>> {
  const stop = limited(d, ip);
  if (stop) return stop;
  const asked = await found(d, id);
  if (!asked) return NOT_FOUND;
  if (!d.send) return PUSH_OFF;
  const w = await seen(d, asked);
  const now = d.now();
  const last = d.lastTest.get(w.watchId);
  if (last !== undefined && now - last < WATCH_TEST_EVERY_SEC * 1000) {
    return fail({
      code: "rate_limited",
      message: "One test alert a minute. Try again soon.",
      retryAfterSec: Math.max(1, Math.ceil((last + WATCH_TEST_EVERY_SEC * 1000 - now) / 1000)),
    });
  }
  d.lastTest.set(w.watchId, now);
  if (d.lastTest.size > WATCH_MAX_WATCHES) d.lastTest.delete(d.lastTest.keys().next().value!);
  const tag = `test_${createHash("sha256").update(w.watchId).digest("base64url").slice(0, 12)}`;
  const sent = await d.send(
    w.push,
    { title: WATCH_PUSH_TITLE, body: WATCH_TEST_TEXT, url: "/watch", tag },
    { ttlSec: TEST_TTL_SEC },
  );
  if (!sent.ok && sent.gone) {
    await d.store.remove(w.watchId);
    return NOT_FOUND;
  }
  if (!sent.ok)
    return fail({
      code: "service_unavailable",
      feature: "push",
      message: "The push service did not take the test alert. Try again in a minute.",
      retryAfterSec: 60,
    });
  return { ok: true, status: 202, value: stateOf(w, d) };
}

// ---------------------------------------------------------------- HTTP

/** The JSON body, at most WATCH_BODY_MAX_BYTES; a Result error when it is not JSON or too big. */
export async function readJson(request: Request): Promise<{ ok: true; body: unknown } | Result<never>> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\b/i.test(type.trim()))
    return invalid("Send the body as JSON.", [{ path: "(body)", message: "content-type must be application/json" }]);
  const tooBig = invalid("That request is too big.", [
    { path: "(body)", message: `at most ${WATCH_BODY_MAX_BYTES} bytes` },
  ]);
  if (Number(request.headers.get("content-length") ?? 0) > WATCH_BODY_MAX_BYTES) return tooBig;
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > WATCH_BODY_MAX_BYTES) {
        await reader.cancel().catch(() => {});
        return tooBig;
      }
      chunks.push(value);
    }
  }
  try {
    return { ok: true, body: JSON.parse(Buffer.concat(chunks).toString("utf8")) };
  } catch {
    return invalid("Send the body as JSON.", [{ path: "(body)", message: "not valid JSON" }]);
  }
}

function respond<T>(r: Result<T>): Response {
  if (!r.ok) return apiError(r.error);
  if (r.status === 204) return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  return json(r.value, r.status);
}

const deps = () => watchService().deps;

export function handleConfig(): Response {
  return json(configOf(deps()));
}

export async function handleCreate(request: Request): Promise<Response> {
  const body = await readJson(request);
  return respond("body" in body ? await createResult(body.body, clientIp(request), deps()) : body);
}

export async function handleGet(id: string, request: Request): Promise<Response> {
  return respond(await getResult(id, clientIp(request), deps()));
}

export async function handleUpdate(id: string, request: Request): Promise<Response> {
  const body = await readJson(request);
  return respond("body" in body ? await updateResult(id, body.body, clientIp(request), deps()) : body);
}

export async function handleDelete(id: string, request: Request): Promise<Response> {
  return respond(await deleteResult(id, clientIp(request), deps()));
}

export async function handleTest(id: string, request: Request): Promise<Response> {
  return respond(await testResult(id, clientIp(request), deps()));
}
