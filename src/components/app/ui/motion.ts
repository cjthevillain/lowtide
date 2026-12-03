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
 * Count a number up to `target` the first time it is shown (and glide when it changes). Returns the value to draw;
 * put the exact final value in text for screen readers next to it.
 */
export function useCountUp(target: number, duration = 900): number {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? target : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reduce) {
      from.current = target;
      const id = requestAnimationFrame(() => setShown(target));
      return () => cancelAnimationFrame(id);
    }
    const start = performance.now();
    const a = from.current;
    let id = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const v = a + (target - a) * easeOut(p);
      setShown(v);
      if (p < 1) id = requestAnimationFrame(tick);
      else from.current = target;
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      from.current = target;
    };
  }, [target, duration, reduce]);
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

/** Desktop layout (sidebar, table, side panel) from 1024 px. False on the server. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 64rem)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 64rem)").matches,
    () => false,
  );
}
