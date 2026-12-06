/**
 * The Watch API client (docs/ARCHITECTURE.md, Watch; contracts in src/contracts/watch.ts) and what this device keeps:
 * the watchIds it created, in localStorage, and nothing else. The server keeps the address, the rules and the push
 * subscription; deleting a watch removes all of it. No zod here: the contract types come in as types only, from
 * "@/contracts/client", and the server checks every answer against the schemas before it sends it.
 *
 * Answers the screen relies on:
 *  - POST /api/watch/$watchId/test is a 202 with the watch's WatchState (the screen refreshes from it).
 *  - A watch the server no longer has answers 404 on every call. That happens when the push service says this
 *    device's subscription is gone (the server then deletes the watch). The device forgets the id and the screen says
 *    alerts stopped here (see markGone).
 *  - 503 service_unavailable says which of our features cannot serve: `push` (no keys on the server) or `watch` (the
 *    watcher is full).
 */
import { useSyncExternalStore } from "react";
import {
  WATCH_CHECK_EVERY_MINUTES,
  WATCH_ID_PATTERN,
  type WatchConfig,
  type WatchCreateRequest,
  type WatchRules,
  type WatchState,
  type WatchUpdateRequest,
} from "@/contracts/client";
import { isObject, requestJson, type LoadError, type Loaded } from "../data/api";

export type { WatchConfig, WatchState };

const isState = (b: unknown) =>
  isObject(b) &&
  typeof b.watchId === "string" &&
  WATCH_ID_PATTERN.test(b.watchId) &&
  isObject(b.subscription) &&
  Array.isArray(b.alerts);
const enc = encodeURIComponent;
/** A WatchState answer, with its wallet noted (see markGone). */
const state = async (p: Promise<Loaded<WatchState>>): Promise<Loaded<WatchState>> => {
  const r = await p;
  if (r.ok) seen(r.data);
  return r;
};

/** What a build with no Watch API at all answers for its config: alerts are not switched on there. */
const NOT_CONFIGURED: WatchConfig = {
  push: "not_configured",
  vapidPublicKey: null,
  checkEveryMinutes: WATCH_CHECK_EVERY_MINUTES,
};

export const watchApi = {
  /**
   * GET /api/watch/config. Unknown API paths answer a JSON 404 (not_found), so a server without the Watch API reads as
   * alerts not switched on (no button), never as an error.
   */
  config: async (signal?: AbortSignal): Promise<Loaded<WatchConfig>> => {
    const r = await requestJson<WatchConfig>("/api/watch/config", {
      signal,
      accept: (b) => isObject(b) && (b.push === "ready" || b.push === "not_configured"),
    });
    if (!r.ok && r.error.kind === "api" && r.error.status === 404) return { ok: true, data: NOT_CONFIGURED };
    return r;
  },
  create: (body: WatchCreateRequest) =>
    state(requestJson<WatchState>("/api/watch", { method: "POST", body, accept: isState })),
  get: (id: string, signal?: AbortSignal) =>
    state(requestJson<WatchState>(`/api/watch/${enc(id)}`, { signal, accept: isState })),
  update: (id: string, body: WatchUpdateRequest) =>
    state(requestJson<WatchState>(`/api/watch/${enc(id)}`, { method: "PATCH", body, accept: isState })),
  remove: (id: string) =>
    requestJson<null>(`/api/watch/${enc(id)}`, { method: "DELETE", accept: () => true, empty: true }),
  /** 202 with the watch's WatchState after one test push. */
  test: (id: string) =>
    state(requestJson<WatchState>(`/api/watch/${enc(id)}/test`, { method: "POST", accept: isState })),
};

/** The server no longer has this watch (404): its subscription is gone, or the watch was deleted. */
export const isGone = (e: LoadError) => e.kind === "api" && e.status === 404 && e.error.code === "not_found";

/** One of Watch's own features cannot serve right now (503 service_unavailable): push not switched on, or Watch full. */
export function watchUnavailable(e: LoadError): { feature: "push" | "watch"; retryAfterSec: number | null } | null {
  return e.kind === "api" && e.error.code === "service_unavailable"
    ? { feature: e.error.feature, retryAfterSec: e.error.retryAfterSec }
    : null;
}

export const watchKeys = {
  config: "watch-config",
  /** Every watch this device created, loaded together (usually one). */
  states: (ids: string[]) => `watches:${ids.join(",")}`,
};

/** Load every stored watch. A watch the server no longer has (404) is dropped from this device (see markGone). */
export async function loadWatches(ids: string[], signal: AbortSignal): Promise<Loaded<WatchState[]>> {
  const answers = await Promise.all(ids.map((id) => watchApi.get(id, signal)));
  const out: WatchState[] = [];
  for (const [i, r] of answers.entries()) {
    if (r.ok) out.push(r.data);
    else if (isGone(r.error)) markGone(ids[i]!);
    else return r;
  }
  return { ok: true, data: out };
}

// ---------------------------------------------------------------- this device's watchIds

const KEY = "lowtide.watches";
const listeners = new Set<() => void>();
let cache: string[] | null = null;

function read(): string[] {
  if (cache) return cache;
  let ids: string[] = [];
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(v))
      ids = v.filter((x): x is string => typeof x === "string" && WATCH_ID_PATTERN.test(x)).slice(0, 10);
  } catch {
    /* storage blocked or garbled: nothing stored */
  }
  return (cache = ids);
}

function write(ids: string[]) {
  cache = ids;
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {
    /* storage blocked: the watch still works for this visit */
  }
  listeners.forEach((f) => f());
}

export function rememberWatch(id: string) {
  if (!read().includes(id)) write([...read(), id]);
}

export function forgetWatch(id: string) {
  if (read().includes(id)) write(read().filter((x) => x !== id));
}

// ---------------------------------------------------------------- watches the server no longer has

/** The wallet of each watch seen in an answer during this visit (in memory only), to keep it on screen once it is gone. */
const addressOf = new Map<string, string>();
const seen = (s: WatchState) => addressOf.set(s.watchId, s.subscription.address);

/** A watch this device kept that the server no longer has, found during this visit. `address` when it was seen before. */
export type GoneWatch = { watchId: string; address: string | null };
let gone: GoneWatch | null = null;
const goneListeners = new Set<() => void>();

/**
 * The server answered 404 for a stored watch: the push service said this device's subscription is gone (or the watch
 * was deleted). Forget the id here, and remember it for the plain-English line the screen shows.
 */
export function markGone(id: string) {
  gone = { watchId: id, address: addressOf.get(id) ?? null };
  forgetWatch(id);
  // Nothing left to watch here: drop the device's push subscription too, so turning alerts on again makes a fresh one.
  if (!read().length) void unsubscribePush();
  goneListeners.forEach((f) => f());
}

/** The line is shown until alerts are turned on again (or another wallet is picked). */
export function clearGone() {
  if (!gone) return;
  gone = null;
  goneListeners.forEach((f) => f());
}

export function useGoneWatch(): GoneWatch | null {
  return useSyncExternalStore(
    (f) => {
      goneListeners.add(f);
      return () => goneListeners.delete(f);
    },
    () => gone,
    () => null,
  );
}

function subscribe(f: () => void) {
  listeners.add(f);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== KEY) return;
    cache = null;
    f();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(f);
    window.removeEventListener("storage", onStorage);
  };
}

/** The watchIds on this device; null during the server render (unknown until the browser reads them). */
export function useStoredWatches(): string[] | null {
  return useSyncExternalStore(subscribe, read, () => null);
}

// ---------------------------------------------------------------- quiet hours (stored in UTC, shown in local time)

const pad = (n: number) => String(n).padStart(2, "0");
const parts = (hhmm: string) => hhmm.split(":").map(Number) as [number, number];

/** "21:00" UTC as this device's local time today ("22:00" in Berlin in winter). */
export function utcToLocal(hhmm: string, today = new Date()): string {
  const [h, m] = parts(hhmm);
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), h, m));
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A local time today as UTC ("22:00" in Berlin in winter is "21:00"). */
export function localToUtc(hhmm: string, today = new Date()): string {
  const [h, m] = parts(hhmm);
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate(), h, m);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** The rules a new watch starts with: no buyers, pool drops and tokens leaving on; the % real line and quiet hours off. */
export const DEFAULT_RULES: WatchRules = {
  noBuyers: true,
  poolDropsByHalf: true,
  tokensLeave: true,
  pctRealBelow: null,
  quietHours: null,
};
/** Where the % real line starts when it is switched on, and the quiet hours (local time). */
export const DEFAULT_PCT_REAL_BELOW = 60;
export const DEFAULT_QUIET_LOCAL = { from: "22:00", to: "07:00" } as const;

// ---------------------------------------------------------------- push on this device

/** Whether this device can get alerts, and what to tell the person when it cannot. */
export type DevicePush =
  | "unknown"
  /** iPhone or iPad in the browser: alerts need Lowtide on the Home Screen (iOS 16.4+). */
  | "ios_install"
  /** Installed on an iPhone or iPad that has no web push: iOS before 16.4. */
  | "ios_update"
  | "unsupported"
  | "denied"
  | "default"
  | "granted";

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  window.matchMedia?.("(display-mode: standalone)").matches === true;

export function devicePush(): DevicePush {
  const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (isIos()) {
    if (!isInstalled()) return "ios_install";
    if (!capable) return "ios_update";
  }
  if (!capable) return "unsupported";
  return Notification.permission === "denied"
    ? "denied"
    : Notification.permission === "granted"
      ? "granted"
      : "default";
}

const pushListeners = new Set<() => void>();
let pushNow: DevicePush | null = null;
/** Read the device again (after asking for permission, or when the tab comes back). */
export function refreshDevicePush() {
  pushNow = devicePush();
  pushListeners.forEach((f) => f());
}

export function useDevicePush(): DevicePush {
  return useSyncExternalStore(
    (f) => {
      pushListeners.add(f);
      const onVisible = () => document.visibilityState === "visible" && refreshDevicePush();
      document.addEventListener("visibilitychange", onVisible);
      return () => {
        pushListeners.delete(f);
        document.removeEventListener("visibilitychange", onVisible);
      };
    },
    () => (pushNow ??= devicePush()),
    () => "unknown",
  );
}

const b64urlBytes = (s: string) => {
  const b = atob(
    s
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(s.length / 4) * 4, "="),
  );
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

export type PushResult =
  { ok: true; push: WatchCreateRequest["push"] } | { ok: false; reason: "denied" | "dismissed" | "failed" };

/**
 * Ask for permission (only ever from a tap) and get this device's push subscription for the server's VAPID key.
 * Uses Lowtide's service worker (registering it if the page has not yet).
 */
export async function subscribePush(vapidPublicKey: string): Promise<PushResult> {
  const permission = await Notification.requestPermission();
  refreshDevicePush();
  if (permission === "denied") return { ok: false, reason: "denied" };
  if (permission !== "granted") return { ok: false, reason: "dismissed" };
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("service worker not ready")), 10_000)),
    ]);
    const key = b64urlBytes(vapidPublicKey);
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      // A subscription made for another server key cannot be reused: replace it.
      const had = sub.options?.applicationServerKey;
      const same =
        had && new Uint8Array(had).every((b, i) => b === key[i]) && new Uint8Array(had).length === key.length;
      if (!same) {
        await sub.unsubscribe();
        sub = null;
      }
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return { ok: false, reason: "failed" };
    return { ok: true, push: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } } };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/** Drop this device's push subscription (when it watches nothing any more). */
export async function unsubscribePush(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = await reg?.pushManager.getSubscription();
    await sub?.unsubscribe();
  } catch {
    /* nothing to drop */
  }
}
