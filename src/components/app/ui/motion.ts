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

/** Remember where a keyed number came to rest. */
export function rest(key: string | undefined, value: number): void {
  if (key !== undefined) rested.set(key, value);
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

/**
 * Count a number up to `target` the first time it is shown (and glide when it changes). Returns the value to draw;
 * put the exact final value in text for screen readers next to it. With a `key`, the number remembers where it came to
 * rest: mounted again with the same value (a resize that swaps the layout, a page shown again) it does not count up
 * again; mounted with a new value it glides from the old one.
 */
export function useCountUp(target: number, duration = 900, key?: string): number {
  const reduce = useReducedMotion();
  const [start] = useState(() => countStart(target, reduce, key));
  const [shown, setShown] = useState(start);
  const from = useRef(start);
  useEffect(() => {
    if (reduce) {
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
      const v = a + (target - a) * easeOut(p);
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
  }, [target, duration, reduce, key]);
  return shown;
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

/** A media query that holds now. False on the server. */
function useMinWidth(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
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
