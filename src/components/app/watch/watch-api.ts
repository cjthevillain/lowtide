/**
 * The Watch API client (watch-api-spec.md) and what this device keeps: the watchIds it created, in localStorage, and
 * nothing else. The server keeps the address, the rules and the push subscription; deleting a watch removes all of it.
 * No zod here: the types come from the local mirror (watch-contract.ts) as types only.
 */
import { useSyncExternalStore } from "react";
import type { WatchRules } from "@/contracts/client";
import { isObject, requestJson, type Loaded } from "../data/api";
import type { WatchConfig, WatchCreateRequest, WatchState, WatchUpdateRequest } from "./watch-contract";

export type { WatchConfig, WatchState };

/** Same rule as the mirror's WATCH_ID (kept here so the browser bundle needs no zod). */
const WATCH_ID = /^[A-Za-z0-9_-]{22,128}$/;
const isState = (b: unknown) => isObject(b) && typeof b.watchId === "string" && isObject(b.subscription) && Array.isArray(b.alerts);
const enc = encodeURIComponent;

export const watchApi = {
  /**
   * GET /api/watch/config. A server without the watch API has no alerts switched on either: it answers 404, or 406
   * (the app server's "only HTML here" answer for a path with no API route behind it).
   */
  config: async (signal?: AbortSignal): Promise<Loaded<WatchConfig>> => {
    const r = await requestJson<WatchConfig>("/api/watch/config", { signal, accept: (b) => isObject(b) && (b.push === "ready" || b.push === "not_configured") });
    if (!r.ok && (r.error.kind === "bad_response" || r.error.kind === "api") && (r.error.status === 404 || r.error.status === 406)) {
      return { ok: true, data: { push: "not_configured", vapidPublicKey: null, checkEveryMinutes: 0 } };
    }
    return r;
  },
  create: (body: WatchCreateRequest) => requestJson<WatchState>("/api/watch", { method: "POST", body, accept: isState }),
  get: (id: string, signal?: AbortSignal) => requestJson<WatchState>(`/api/watch/${enc(id)}`, { signal, accept: isState }),
  update: (id: string, body: WatchUpdateRequest) => requestJson<WatchState>(`/api/watch/${enc(id)}`, { method: "PATCH", body, accept: isState }),
  remove: (id: string) => requestJson<null>(`/api/watch/${enc(id)}`, { method: "DELETE", accept: () => true, empty: true }),
  test: (id: string) => requestJson<null>(`/api/watch/${enc(id)}/test`, { method: "POST", accept: () => true, empty: true }),
};

export const watchKeys = {
  config: "watch-config",
  /** Every watch this device created, loaded together (usually one). */
  states: (ids: string[]) => `watches:${ids.join(",")}`,
};

/** Load every stored watch. A watch the server no longer knows (404) is dropped from this device. */
export async function loadWatches(ids: string[], signal: AbortSignal): Promise<Loaded<WatchState[]>> {
  const answers = await Promise.all(ids.map((id) => watchApi.get(id, signal)));
  const out: WatchState[] = [];
  for (const [i, r] of answers.entries()) {
    if (r.ok) out.push(r.data);
    else if (r.error.kind === "api" && r.error.status === 404) forgetWatch(ids[i]!);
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
    if (Array.isArray(v)) ids = v.filter((x): x is string => typeof x === "string" && WATCH_ID.test(x)).slice(0, 10);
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

/** The rules a new watch starts with: both pool alerts on, the % real line and quiet hours off. */
export const DEFAULT_RULES: WatchRules = { noBuyers: true, poolDropsByHalf: true, pctRealBelow: null, quietHours: null };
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

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;

export function devicePush(): DevicePush {
  const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (isIos()) {
    if (!isInstalled()) return "ios_install";
    if (!capable) return "ios_update";
  }
  if (!capable) return "unsupported";
  return Notification.permission === "denied" ? "denied" : Notification.permission === "granted" ? "granted" : "default";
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
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "="));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

export type PushResult = { ok: true; push: WatchCreateRequest["push"] } | { ok: false; reason: "denied" | "dismissed" | "failed" };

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
      const same = had && new Uint8Array(had).every((b, i) => b === key[i]) && new Uint8Array(had).length === key.length;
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
