/**
 * Motion and time helpers. Motion is calm: numbers count up once, the gauge fills once, sheets rise. Everything
 * respects prefers-reduced-motion (then values appear at once).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const REDUCE = "(prefers-reduced-motion: reduce)";

function subscribeReduce(cb: () => void) {
  const mq = window.matchMedia(REDUCE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** True when the person asked for less motion. False on the server. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduce,
    () => window.matchMedia(REDUCE).matches,
    () => false,
  );
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

/**
 * Where each counted number came to rest, by its key ("wallet:<address>:sold-now"), for this tab. A number that is
 * mounted again with the same key (the layout switching at 1024 px, a phone rotating, the way back from a token page)
 * starts there, so it moves only when its value changes. Written in the browser only (from effects), so the server
 * and the first render in the browser always agree.
 */
const rested = new Map<string, number>();

/** The value a keyed number last came to rest at in this tab, if any. */
export function restedAt(key: string | undefined): number | undefined {
  return key === undefined ? undefined : rested.get(key);
}

const restListeners = new Set<() => void>();

/** Remember where a keyed number came to rest. */
export function rest(key: string | undefined, value: number): void {
  if (key === undefined) return;
  const first = !rested.has(key);
  rested.set(key, value);
  if (first) restListeners.forEach((f) => f());
}

function subscribeRest(cb: () => void) {
  restListeners.add(cb);
  return () => {
    restListeners.delete(cb);
  };
}

/** Whether a keyed number has come to rest in this tab yet; it re-renders the moment it does. False on the server. */
export function useRested(key: string): boolean {
  return useSyncExternalStore(
    subscribeRest,
    () => rested.has(key),
    () => false,
  );
}

/** Forget every rested number (tests). */
export function forgetRested(): void {
  rested.clear();
}

/**
 * Where a count starts: at once at the target under reduced motion; from where the same number last came to rest
 * (so a re-mount of the same value does not move at all); else from 0, the first time it is shown.
 */
export function countStart(target: number, reduce: boolean, key?: string): number {
  if (reduce) return target;
  return restedAt(key) ?? 0;
}

/** Where a count starts when not from 0 (`from`), and its curve (`ease`, default a strong ease-out). */
export type CountOptions = { from?: number; ease?: (t: number) => number };

/**
 * Count a number up to `target` the first time it is shown (and glide when it changes). Returns the value to draw;
 * put the exact final value in text for screen readers next to it. With a `key`, the number remembers where it came to
 * rest: mounted again with the same value (a resize that swaps the layout, a page shown again) it does not count up
 * again; mounted with a new value it glides from the old one. `from` starts the first count somewhere else than 0
 * (the landing's hero drains down from the on-screen value); under reduced motion it still starts at the target.
 */
export function useCountUp(target: number, duration = 900, key?: string, options?: CountOptions): number {
  const reduce = useReducedMotion();
  const ease = options?.ease ?? easeOut;
  const [start] = useState(() =>
    options?.from !== undefined && !reduce ? options.from : countStart(target, reduce, key),
  );
  const [shown, setShown] = useState(start);
  const from = useRef(start);
  // Reduced motion, or no glide asked for (a value under a dragging finger): the value is drawn as it is, this render.
  const instant = reduce || duration <= 0;
  useEffect(() => {
    if (instant) {
      from.current = target;
      rest(key, target);
      const id = requestAnimationFrame(() => setShown(target));
      return () => cancelAnimationFrame(id);
    }
    const a = from.current;
    if (a === target) {
      // Already there (a re-mount of the same value): nothing moves.
      rest(key, target);
      const id = requestAnimationFrame(() => setShown(target));
      return () => cancelAnimationFrame(id);
    }
    const begin = performance.now();
    let id = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - begin) / duration);
      // The last frame is exactly the target (no rounding left over from the curve).
      const v = p >= 1 ? target : a + (target - a) * ease(p);
      setShown(v);
      if (p < 1) id = requestAnimationFrame(tick);
      else {
        from.current = target;
        rest(key, target);
      }
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      // Cut short (a new value, or the layout swapped mid-count): the next count starts from the target.
      from.current = target;
      rest(key, target);
    };
    // `ease` is read when a count starts; a new function each render must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration, instant, key]);
  return instant ? target : shown;
}

// ---------------------------------------------------------------- a shared clock for "updated 12s ago"

let now = 0;
const clockListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribeClock(cb: () => void) {
  clockListeners.add(cb);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      clockListeners.forEach((f) => f());
    }, 5000);
  }
  return () => {
    clockListeners.delete(cb);
    if (!clockListeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** The current time, refreshed every 5 s while something shows it. 0 on the server (render nothing time-based then). */
export function useNow(): number {
  return useSyncExternalStore(
    subscribeClock,
    () => now || (now = Date.now()),
    () => 0,
  );
}

/** True once the page is running in the browser (after hydration). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/**
 * One subscribe function per query, made once: useSyncExternalStore re-subscribes whenever it is handed a new one, so a
 * function made on each render would add and remove the listener on every render.
 */
const mediaSubscribers = new Map<string, (cb: () => void) => () => void>();
export function subscribeMedia(query: string): (cb: () => void) => () => void {
  let subscribe = mediaSubscribers.get(query);
  if (!subscribe) {
    subscribe = (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    };
    mediaSubscribers.set(query, subscribe);
  }
  return subscribe;
}

/**
 * A media query that holds now. False on the server, so it must never choose what the page is made of (the server
 * HTML would be the phone's): use it for behaviour only, and let CSS choose the layout.
 */
function useMinWidth(query: string): boolean {
  return useSyncExternalStore(
    subscribeMedia(query),
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Desktop layout (sidebar, table, token page beside or instead of the list) from 1024 px. False on the server. */
export function useIsDesktop(): boolean {
  return useMinWidth("(min-width: 64rem)");
}

/** 768 px and wider: Check's two market lists side by side instead of a switch. */
export function useIsTablet(): boolean {
  return useMinWidth("(min-width: 48rem)");
}

/** 1280 px and wider: the wallet's summary and history side by side, the Exit door column, the token side panel. */
export function useIsWide(): boolean {
  return useMinWidth("(min-width: 80rem)");
}
