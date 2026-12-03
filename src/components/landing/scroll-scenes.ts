/**
 * The landing's scroll-linked motion (motion spec sections 4 to 6), in one requestAnimationFrame per scroll frame:
 *  - hero parallax: the tide photo moves down at 18% of scroll speed while the hero is on screen;
 *  - the tide story: the water level follows the money ($9,901, minus price slips, minus no buyers, $3,321), the big
 *    number counts down with it, the bands and labels fade in at their points, and scrolling back refills the tank;
 *  - the app panel rises from a 16 degree tilt as it enters, its glow grows, and one light sweep crosses it on landing.
 * The server renders every scene at rest (the tide story's end state, the panel flat), so with reduced motion or no
 * JavaScript the page reads correctly and nothing moves.
 */
import { formatUsd } from "@/lib/format";
import { RESEARCH_USD } from "./research";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

/** Whole dollars, through the shared money format: "$9,901". */
export function wholeUsd(n: number): string {
  return formatUsd(Math.round(n)).replace(/\.00$/, "");
}

/** The tide story at scroll progress p (0 to 1): water level (0 to 1) and the flags for its labels. */
export function drainAt(p: number) {
  const a = easeInOutCubic(clamp01((p - 0.08) / 0.42)); // phase A: price slips
  const b = easeInOutCubic(clamp01((p - 0.56) / 0.26)); // phase B: no buyers
  const usd = RESEARCH_USD.onScreen - a * RESEARCH_USD.priceImpact - b * RESEARCH_USD.noRoute;
  return { usd, level: usd / RESEARCH_USD.onScreen, slipsOn: a > 0.25, noBuyersOn: b > 0.35, started: a > 0.05, done: b > 0.97 };
}

export function startScrollScenes(root: HTMLElement): () => void {
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
  const hero = q("[data-lt=hero]");
  const tide = q("[data-lt=tide-in]");
  const drain = q("[data-lt=drain]");
  const tank = q("[data-lt=tank]");
  const val = q("[data-lt=val]");
  const b1 = q("[data-lt=b1]");
  const b2 = q("[data-lt=b2]");
  const pct = q("[data-lt=pct]");
  const l1 = q("[data-lt=l1]");
  const l2 = q("[data-lt=l2]");
  const product = q("[data-lt=product]");
  const panel = q("[data-lt=panel]");

  let lastVal = "";
  const frame = () => {
    const vh = window.innerHeight;
    const y = window.scrollY;
    if (tide && y < vh * 1.2) tide.style.transform = `translate3d(0, ${(y * 0.18).toFixed(1)}px, 0)`;

    if (drain && tank) {
      const r = drain.getBoundingClientRect();
      if (r.bottom > -vh && r.top < vh * 2) {
        const d = drainAt(clamp01(-r.top / Math.max(1, r.height - vh)));
        tank.style.setProperty("--lvl", `${(d.level * 100).toFixed(3)}%`);
        const text = wholeUsd(d.usd);
        if (val && text !== lastVal) val.textContent = lastVal = text;
        b1?.classList.toggle("on", d.slipsOn);
        b2?.classList.toggle("on", d.noBuyersOn);
        pct?.classList.toggle("on", d.done);
        if (l1) l1.style.opacity = d.started ? "0" : "1";
        if (l2) l2.style.opacity = d.done ? "1" : "0";
      }
    }

    if (panel && product) {
      const pr = panel.getBoundingClientRect();
      if (pr.top < vh * 1.5 && pr.bottom > -vh) {
        const k = easeOutCubic(clamp01((vh - pr.top) / (vh * 0.75)));
        panel.style.transform = `translateY(${((1 - k) * 120).toFixed(1)}px) rotateX(${((1 - k) * 16).toFixed(2)}deg) scale(${(0.92 + 0.08 * k).toFixed(4)})`;
        panel.style.opacity = (0.2 + 0.8 * k).toFixed(3);
        product.style.setProperty("--pg", k.toFixed(3));
        if (k > 0.92) panel.classList.add("lit");
      }
    }
  };

  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      frame();
    });
  };

  // Pause the endless bits (light sweep, surface waves) while they are off screen.
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) e.target.classList.toggle("is-off", !e.isIntersecting);
  });
  if (hero) io.observe(hero);
  if (drain) io.observe(drain);

  frame();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  return () => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
    io.disconnect();
  };
}
