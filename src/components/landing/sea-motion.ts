/**
 * The landing's motion (3 Dec 2026): calm and fast, one move per element, only transform and opacity (plus
 * one blur on the H1), CSS keyframes and shared IntersectionObservers, no scroll library.
 *
 * Nothing hides without JavaScript. The server renders every element at rest. MOTION_HEAD_SCRIPT runs in the page
 * head before the first paint and adds `lt-motion` to <html> (never under reduced motion; Save-Data adds `lt-still`,
 * which stops the aurora drift). Only that class arms the hero's load sequence (plain CSS, sea.css) and the reveals.
 *
 * Scroll reveals: React marks elements with `data-reveal` ("self", "group" or "word") and group items with `data-ri`
 * (their place in the stagger). Nothing is armed until the visitor first scrolls: until then the whole page is at rest
 * for anyone or anything that reads it without scrolling (a screen reader's view, find in page, an audit). At the
 * first scroll useReveals arms the ones still below the fold (data-rv, data-rvg or data-rw = "wait"); one shared
 * observer reveals each once when its top passes 88% of the viewport (rootMargin 0 0 -12% 0) and lets it go. A second
 * observer is the safety net: an armed element that sits on screen for 400 ms without passing that line reveals
 * anyway. Elements on screen at load never reveal. A group item with `data-own="tablet"` (below 1024) or
 * `data-own="phone"` (below 768) reveals on its own there, as it enters.
 */
import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useHydrated } from "@/components/app/ui/motion";

/** Runs in the page head before the first paint (the route adds it, with the response's CSP nonce). */
export const MOTION_HEAD_SCRIPT =
  '(function(){try{var d=document.documentElement;if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;d.classList.add("lt-motion");var c=navigator.connection;if(c&&c.saveData)d.classList.add("lt-still")}catch(e){}})()';

const REDUCE = "(prefers-reduced-motion: reduce)";

/** True when the page may move: the head script armed it and the visitor has not asked for less motion. */
export function motionOn(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("lt-motion") &&
    !window.matchMedia(REDUCE).matches
  );
}

/**
 * Below the fold with room to spare, so it has not been seen yet (the compositor may draw a scroll a little ahead of
 * the page's script; an element within 48 px of the fold stays at rest).
 */
export function belowFold(el: Element): boolean {
  return el.getBoundingClientRect().top >= window.innerHeight + 48;
}

const firstScroll = new Set<() => void>();
let scrolled = false;
function onFirstScroll() {
  scrolled = true;
  window.removeEventListener("scroll", onFirstScroll, true);
  const todo = [...firstScroll];
  firstScroll.clear();
  todo.forEach((f) => f());
}

/**
 * Run `go` once, at the visitor's first scroll (during the scroll event, before that frame is drawn); at once when the
 * page has been scrolled before (a later mount). Returns the function that cancels it.
 */
export function whenScrolled(go: () => void): () => void {
  if (scrolled) {
    go();
    return () => {};
  }
  if (!firstScroll.size) window.addEventListener("scroll", onFirstScroll, { capture: true, passive: true });
  firstScroll.add(go);
  return () => {
    firstScroll.delete(go);
    if (!firstScroll.size) window.removeEventListener("scroll", onFirstScroll, true);
  };
}

/** --settle, cubic-bezier(0.16, 1, 0.3, 1): everything that arrives, count-ups and the hero drain included. */
export function settle(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const [x1, y1, x2, y2] = [0.16, 1, 0.3, 1];
  const bez = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  const slope = (t: number, a: number, b: number) =>
    3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const d = slope(t, x1, x2);
    if (Math.abs(d) < 1e-6) break;
    t -= (bez(t, x1, x2) - x) / d;
    t = Math.min(1, Math.max(0, t));
  }
  return bez(t, y1, y2);
}

// ---------------------------------------------------------------- shared observers

const OBSERVERS = {
  /** The reveal line: the top edge at 88% of the viewport. */
  trigger: { rootMargin: "0px 0px -12% 0px" },
  /** On screen at all (the safety net, the aurora and the S3 spinner). */
  edge: {},
  seen: {},
  /** The footer wordmark: when the footer's top passes 90%. */
  foot: { rootMargin: "0px 0px -10% 0px" },
  /** Count-ups start at 50% in view, the S3 mini UIs when the card is fully in view, the hero drain at 30%. */
  half: { threshold: 0.5 },
  full: { threshold: 0.95 },
  peek: { threshold: 0.3 },
} satisfies Record<string, IntersectionObserverInit>;

export type ObserverKey = keyof typeof OBSERVERS;
type Watcher = (entry: IntersectionObserverEntry) => void;
const shared = new Map<ObserverKey, { io: IntersectionObserver; watchers: Map<Element, Set<Watcher>> }>();

/** Watch an element with one of the shared observers. Returns the function that stops watching it. */
export function watch(el: Element, key: ObserverKey, cb: Watcher): () => void {
  let s = shared.get(key);
  if (!s) {
    const watchers = new Map<Element, Set<Watcher>>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) for (const f of [...(watchers.get(e.target) ?? [])]) f(e);
    }, OBSERVERS[key]);
    s = { io, watchers };
    shared.set(key, s);
  }
  const { io, watchers } = s;
  const set = watchers.get(el) ?? new Set<Watcher>();
  watchers.set(el, set);
  if (set.has(cb)) return () => {};
  set.add(cb);
  // Observed again when a second watcher joins, so it too gets the element's current state first.
  if (set.size > 1) io.unobserve(el);
  io.observe(el);
  let on = true;
  return () => {
    if (!on) return;
    on = false;
    set.delete(cb);
    if (!set.size) {
      watchers.delete(el);
      io.unobserve(el);
    }
  };
}

/** The share of the element in view at which each observer counts it as in (its threshold). */
const AT: Partial<Record<ObserverKey, number>> = { half: 0.49, full: 0.94, peek: 0.29 };
export const inView = (e: IntersectionObserverEntry, key: ObserverKey) =>
  e.isIntersecting && e.intersectionRatio >= (AT[key] ?? 0);

/**
 * After a client-side visit to "/" (from another page of the app) the head script did not run: switch motion on before
 * the first paint, so the hero plays its load sequence then too. On the first load it is already on (or rightly off).
 */
export function useMotionSwitch(): void {
  const hydrated = useHydrated();
  const [clientMount] = useState(hydrated);
  useLayoutEffect(() => {
    if (!clientMount || window.matchMedia(REDUCE).matches) return;
    const d = document.documentElement;
    d.classList.add("lt-motion");
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData)
      d.classList.add("lt-still");
  }, [clientMount]);
}

// ---------------------------------------------------------------- reveals

type Attr = "rv" | "rvg" | "rw" | "play";

/**
 * Call `go` once when the element passes its observer's line, or once it has sat on screen for `safety` ms without
 * passing it (400 ms for reveals: nothing stays hidden; 1 s for the S3 mini UIs, which wait for the whole card).
 * Returns the function that stops waiting.
 */
export function whenIn(el: Element, key: ObserverKey, go: () => void): () => void {
  const safety = key === "full" ? 1000 : 400;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  const fire = () => {
    if (done) return;
    stop();
    go();
  };
  const stopLine = watch(el, key, (e) => {
    if (inView(e, key)) fire();
  });
  const stopEdge = watch(el, "edge", (e) => {
    clearTimeout(timer);
    if (e.isIntersecting) timer = setTimeout(fire, safety);
  });
  const stop = () => {
    done = true;
    clearTimeout(timer);
    stopLine();
    stopEdge();
  };
  return stop;
}

/** Arm an element that is still below the fold (data-<attr>="wait"), and reveal it ("in") once it comes in. */
function arm(el: HTMLElement, attr: Attr, key: ObserverKey, stops: (() => void)[]) {
  if (!belowFold(el)) return;
  el.dataset[attr] = "wait";
  stops.push(whenIn(el, key, () => (el.dataset[attr] = "in")));
}

/**
 * Arm the page's reveals once, at the first scroll (Landing calls it). Also: the hero aurora drifts only while the
 * hero is on screen, the S3 "Checking" spinner turns only while its card is, and asking for reduced motion while the
 * page is open puts everything at rest.
 */
export function useReveals(): void {
  useEffect(() => {
    if (!motionOn()) return;
    const stops: (() => void)[] = [];
    const armAll = () => {
      const desktop = window.matchMedia("(min-width: 1024px)").matches;
      const phone = window.matchMedia("(max-width: 767.98px)").matches;
      const ownsIt = (el: HTMLElement) =>
        el.dataset.own === "tablet" ? !desktop : el.dataset.own === "phone" ? phone : false;
      for (const el of document.querySelectorAll<HTMLElement>(".sg [data-reveal]")) {
        const mode = el.dataset.reveal;
        if (mode === "self") arm(el, "rv", "trigger", stops);
        else if (mode === "word") arm(el, "rw", "foot", stops);
        else if (mode === "group") {
          for (const item of el.querySelectorAll<HTMLElement>("[data-ri]"))
            if (ownsIt(item)) arm(item, "rv", "trigger", stops);
          arm(el, "rvg", "trigger", stops);
        }
      }
      // The S3 mini UIs play once when the card is fully in view.
      for (const el of document.querySelectorAll<HTMLElement>(".sg [data-play]")) arm(el, "play", "full", stops);
    };
    stops.push(whenScrolled(armAll));
    // The S3 "Checking" ring turns only while its card is on screen.
    for (const el of document.querySelectorAll<HTMLElement>(".sg [data-play]"))
      stops.push(watch(el, "seen", (e) => (el.dataset.vis = e.isIntersecting ? "1" : "0")));
    // The one loop: the hero aurora drifts only while the hero is on screen.
    const hero = document.querySelector<HTMLElement>(".sg-hero");
    const aurora = document.querySelector<HTMLElement>(".sg-aurora-hero");
    if (hero && aurora) {
      stops.push(
        watch(hero, "seen", (e) => {
          if (e.isIntersecting) delete aurora.dataset.off;
          else aurora.dataset.off = "";
        }),
      );
    }
    const mq = window.matchMedia(REDUCE);
    const onReduce = () => {
      if (mq.matches) document.documentElement.classList.remove("lt-motion");
    };
    mq.addEventListener("change", onReduce);
    return () => {
      mq.removeEventListener("change", onReduce);
      stops.forEach((f) => f());
    };
  }, []);
}

// ---------------------------------------------------------------- count-ups

export type Armed = "rest" | "armed" | "run";

/**
 * A number that counts up once when it comes into view: "rest" (the server's and the first render: the real value),
 * "armed" (still below the fold at the first scroll: shows the start value), then "run" when the observer sees it.
 * `finish` puts it back at rest once the count is done. `target` picks the element to watch (default: the ref itself).
 */
export function useArmed(
  ref: RefObject<HTMLElement | null>,
  key: ObserverKey,
  target?: (el: HTMLElement) => Element,
): [Armed, () => void] {
  const [phase, setPhase] = useState<Armed>("rest");
  useEffect(() => {
    const el = ref.current;
    if (!el || !motionOn()) return;
    let inScroll = false;
    let stop = () => {};
    const cancel = whenScrolled(() => {
      const watched = target ? target(el) : el;
      if (!belowFold(watched)) return;
      // In the scroll event the start value is drawn before that frame is painted.
      if (inScroll) flushSync(() => setPhase("armed"));
      else setPhase("armed");
      stop = whenIn(watched, key, () => setPhase("run"));
    });
    inScroll = true;
    return () => {
      cancel();
      stop();
    };
    // Armed once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const finish = useCallback(() => setPhase("rest"), []);
  return [phase, finish];
}

// ---------------------------------------------------------------- the hero clock

/**
 * When the hero's load sequence started (document timeline ms), read from the peek card's own CSS animation, so the
 * drain lines up with the CSS. Null when there is none any more (hydration came after the peek landed) or no motion.
 */
export function heroOrigin(): number | null {
  const peek = document.querySelector(".sg-peek");
  if (!peek || !motionOn()) return null;
  for (const a of peek.getAnimations()) {
    if ("animationName" in a && (a as CSSAnimation).animationName === "sg-peek-in" && typeof a.startTime === "number")
      return a.startTime;
  }
  return null;
}

/** Milliseconds since the hero's load sequence started. */
export const sinceOrigin = (origin: number) => Number(document.timeline.currentTime ?? performance.now()) - origin;
