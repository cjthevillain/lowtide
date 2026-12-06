/**
 * A very small cache for API payloads, shared by every screen in the tab (in memory only, nothing is written to the
 * device). One request per key at a time; a reload keeps the last payload on screen while the new one loads.
 * The server render always sees the idle state, so pages render their loading skeleton first and fetch in the browser.
 *
 * A loader may hand over partial payloads while it keeps working (a wallet report whose quotes are still coming in):
 * each one is shown at once, with `incomplete` set until the loader finishes. When no screen shows a key any more,
 * its unfinished loader is stopped after a short grace period; the next screen that needs the key picks it up again.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { LoadError, Loaded } from "./api";

export type ResourceState<T> = {
  status: "idle" | "loading" | "ready" | "error";
  data: T | null;
  error: LoadError | null;
  /** A reload is running while the last payload stays on screen. */
  refreshing: boolean;
  /** The payload on screen is partial and the loader is (or was, until it stopped) filling it in. */
  incomplete: boolean;
};

const IDLE: ResourceState<never> = Object.freeze({
  status: "idle",
  data: null,
  error: null,
  refreshing: false,
  incomplete: false,
});

/**
 * Loads one payload. `emit` shows a partial payload while the loader keeps going; `current` is the payload on screen
 * when the load started (a loader can resume from it).
 */
export type Loader<T> = (signal: AbortSignal, emit: (partial: T) => void, current: T | null) => Promise<Loaded<T>>;

const entries = new Map<string, ResourceState<unknown>>();
const listeners = new Map<string, Set<() => void>>();
const inflight = new Map<string, AbortController>();
const idleTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** How long an unfinished loader keeps going after the last screen showing its key has gone. */
const IDLE_STOP_MS = 15_000;

function set(key: string, next: ResourceState<unknown>) {
  entries.set(key, next);
  listeners.get(key)?.forEach((f) => f());
}

const current = <T>(key: string) => (entries.get(key) as ResourceState<T> | undefined) ?? IDLE;

/** Start (or restart, with `force`) loading a key. */
export function load<T>(key: string, loader: Loader<T>, force = false): void {
  if (inflight.has(key)) {
    if (!force) return;
    inflight.get(key)!.abort();
  }
  const prev = current<T>(key);
  const ctrl = new AbortController();
  inflight.set(key, ctrl);
  set(
    key,
    prev.data !== null
      ? { ...prev, error: null, refreshing: !prev.incomplete }
      : { status: "loading", data: null, error: null, refreshing: false, incomplete: false },
  );
  const emit = (partial: T) => {
    if (inflight.get(key) !== ctrl) return;
    set(key, { status: "ready", data: partial, error: null, refreshing: false, incomplete: true });
  };
  loader(ctrl.signal, emit, prev.data).then(
    (res) => {
      if (inflight.get(key) !== ctrl) return;
      inflight.delete(key);
      const now = current<T>(key);
      if (res.ok) set(key, { status: "ready", data: res.data, error: null, refreshing: false, incomplete: false });
      // A failed load keeps the last payload on screen (partial or not) and reports the error next to it.
      else
        set(
          key,
          now.data !== null
            ? { status: "ready", data: now.data, error: res.error, refreshing: false, incomplete: now.incomplete }
            : { status: "error", data: null, error: res.error, refreshing: false, incomplete: false },
        );
    },
    () => {
      // Aborted: a newer load took over, or nobody is looking any more (the partial payload stays, marked incomplete).
      if (inflight.get(key) !== ctrl) return;
      inflight.delete(key);
      const now = current<T>(key);
      if (now.refreshing || now.status === "loading")
        set(key, now.data !== null ? { ...now, refreshing: false } : IDLE);
    },
  );
}

/** Put a payload the screen already has (the answer to a change it sent) under a key, as if it had been loaded. */
export function put<T>(key: string, data: T): void {
  inflight.get(key)?.abort();
  inflight.delete(key);
  set(key, { status: "ready", data, error: null, refreshing: false, incomplete: false });
}

/** The cached payload for a key, if any (for example the wallet report behind a token page). */
export function peek<T>(key: string): T | null {
  return (entries.get(key)?.data as T | undefined) ?? null;
}

/** True while a loader for the key is running. */
export function isLoading(key: string): boolean {
  return inflight.has(key);
}

function watch(key: string, cb: () => void): () => void {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(cb);
  clearTimeout(idleTimers.get(key));
  idleTimers.delete(key);
  return () => {
    set!.delete(cb);
    if (set!.size || !inflight.has(key) || !current(key).incomplete) return;
    // Nobody shows this key any more: stop filling it in after a grace period (a quick back-and-forth keeps it going).
    idleTimers.set(
      key,
      setTimeout(() => {
        idleTimers.delete(key);
        if (!listeners.get(key)?.size) inflight.get(key)?.abort();
      }, IDLE_STOP_MS),
    );
  };
}

/**
 * Read a key and load it once when the screen needs it. `key` null means "nothing to load yet". With `autoload`
 * false the screen only reads what another screen already loaded (for example the wallet report behind a token).
 * A partial payload whose loader was stopped while nobody looked picks up again when a screen needs it.
 */
export function useResource<T>(
  key: string | null,
  loader: Loader<T>,
  autoload = true,
): ResourceState<T> & { reload: () => void } {
  const subscribe = useCallback((cb: () => void) => (key ? watch(key, cb) : () => {}), [key]);
  const state = useSyncExternalStore(
    subscribe,
    () => ((key ? entries.get(key) : undefined) as ResourceState<T> | undefined) ?? IDLE,
    () => IDLE,
  );
  useEffect(() => {
    if (!key || inflight.has(key)) return;
    const s = current(key);
    const resume = s.incomplete && s.error === null;
    if ((autoload && s.status === "idle") || resume) load(key, loader);
    // The loader is tied to the key; a new key means a new loader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, autoload]);
  const reload = useCallback(() => {
    if (key) load(key, loader, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { ...state, reload };
}
