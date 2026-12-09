/**
 * The first-visit guide on the wallet page: three tips (On screen, If sold now, % real), each with a ring around the
 * number it explains and a tip card beside it. Loaded only when it is about to show (see state.ts).
 *
 * Nothing in the page moves, and nothing is dimmed:
 *  - The ring and the card live in a layer on <body>, placed in document coordinates by transforms only, so even their
 *    own moves are not layout shifts. The page is only read, never changed.
 *  - Each step's card is a new element (it pops in), so its words changing never moves anything already on screen.
 *  - The card never covers the CoinGecko credit, and stays inside the window and above the tab bar (place.ts).
 * Before each step the target scrolls to the middle of the window (smoothly; at once with reduced motion). While the
 * page scrolls or the window resizes the layer follows, every frame.
 *
 * The card is a non-modal dialog, in the opposite theme so it stands out in both ("Guide, 1 of 3" plus its title).
 * Focus goes to Next when it opens and to the main button on each step; on close, back to what had it before (or the
 * page title). While it is open, Tab and Shift+Tab go round its own buttons (it sits at the end of the page, so Tab
 * would otherwise leave it for the page behind). Esc closes, → is Next, ← is Back, except while a sheet, a field or a
 * set of tabs has the keys.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import type { WalletReport } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import symbols from "@/assets/fonts-web/geist-landing-symbols.woff2?url";
import { useIsDesktop, useReducedMotion } from "../ui/motion";
import {
  cardWidth,
  grow,
  guideSteps,
  placeCard,
  scrollGoal,
  union,
  type Box,
  type GuideTarget,
  type Placement,
  type Side,
} from "./place";

// "÷" (If sold now ÷ On screen) is not in the app's Geist subset: the landing's two-glyph Geist face has it.
if (typeof document !== "undefined" && typeof FontFace !== "undefined") {
  const face = new FontFace("Geist", `url(${symbols}) format("woff2")`, {
    unicodeRange: "U+00F7",
    weight: "100 900",
    display: "swap",
  });
  document.fonts.add(face);
  void face.load().catch(() => undefined);
}

const RING_MOVE = ["transform", "width", "height", "border-radius"]
  .map((p) => `${p} 240ms cubic-bezier(0.2, 0.8, 0.2, 1)`)
  .join(", ");
const KEYS_TAKEN =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="tablist"], [role="radiogroup"], [role="slider"], [role="listbox"], [role="menu"]';

type Layout = { ring: Box; radius: number; place: Placement; width: number; scrollTo: number };

const shown = (el: Element) => el.getClientRects().length > 0;
const firstShown = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].find(shown) ?? null;

/** What an element draws (its text and graphics) in window coordinates: no empty room, buttons or screen-reader text. */
function inkBox(el: Element): Box | null {
  let box: Box | null = null;
  const add = (r: DOMRect) => {
    if (r.width > 0 && r.height > 0) box = union(box, r);
  };
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.textContent?.trim()) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) add(r);
      return;
    }
    if (!(node instanceof Element) || node.tagName === "BUTTON" || !shown(node)) return;
    if (node instanceof HTMLElement && node.offsetWidth <= 1 && node.offsetHeight <= 1) return;
    if (node instanceof SVGSVGElement || node instanceof HTMLImageElement || node.getAttribute("role") === "img")
      return add(node.getBoundingClientRect());
    node.childNodes.forEach(walk);
  };
  walk(el);
  return box;
}

/**
 * The box the ring goes around (window coordinates), its padding and corner radius. The page marks the targets with
 * data-guide. Step 2 on phones is the whole hero block, full width; from 1024 px the label and the number.
 * Step 3 on phones is the gauge and its "80% real" words (not Share); from 1024 px the gauge tile.
 */
function measureTarget(target: GuideTarget, desktop: boolean): { box: Box; pad: number; radius: number } | null {
  if (target === "on-screen") {
    const el = firstShown('[data-guide="on-screen"]');
    const box = el && inkBox(el);
    return box ? { box, pad: 8, radius: 10 } : null;
  }
  if (target === "sold-now") {
    const row = firstShown('[data-guide="sold-now"]');
    const block = row?.parentElement;
    const hero = block?.querySelector('[data-testid="hero-value"]');
    if (!row || !block || !hero) return null;
    if (desktop) {
      const box = union(inkBox(row), inkBox(hero));
      return box ? { box, pad: 8, radius: 14 } : null;
    }
    const outer = block.getBoundingClientRect();
    return {
      box: {
        left: outer.left,
        right: outer.right,
        top: row.getBoundingClientRect().top,
        bottom: hero.getBoundingClientRect().bottom,
      },
      pad: 6,
      radius: 14,
    };
  }
  const el = firstShown('[data-guide="real"]');
  if (!el) return null;
  if (desktop) return { box: el.getBoundingClientRect(), pad: 8, radius: 20 };
  const box = inkBox(el);
  return box ? { box, pad: 8, radius: 16 } : null;
}

const STEPS_TARGETS: GuideTarget[] = ["on-screen", "sold-now", "real"];

/** How long the page stays at rest (the tide reveal done, every target drawn) before the guide opens. */
const REST_BEFORE_OPEN_MS = 300;

/** Every target is on the page, drawn in full (not hidden or still fading in) and has a box to ring. */
function targetsDrawn(desktop: boolean): boolean {
  return STEPS_TARGETS.every((t) => {
    const el = firstShown(`[data-guide="${t}"]`);
    if (!el) return false;
    if (getComputedStyle(el).visibility === "hidden") return false;
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement)
      if (Number(getComputedStyle(n).opacity) < 0.99) return false;
    const m = measureTarget(t, desktop);
    return !!m && m.box.right - m.box.left > 0 && m.box.bottom - m.box.top > 0;
  });
}

/** The ring and the card for a step, with the page as it is now. `viewTop` is where the window is (or is going). */
function computeLayout(
  target: GuideTarget,
  desktop: boolean,
  size: { w: number; h: number },
  viewTop: number | null,
): Layout | null {
  const t = measureTarget(target, desktop);
  if (!t) return null;
  const sx = window.scrollX;
  const sy = window.scrollY;
  const toDoc = (b: Box): Box => ({ left: b.left + sx, top: b.top + sy, right: b.right + sx, bottom: b.bottom + sy });
  const ring = grow(toDoc(t.box), t.pad);
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const tabs = firstShown('nav[aria-label="Tabs"]');
  const floor = tabs ? tabs.getBoundingClientRect().top : height;
  const credits = [...document.querySelectorAll('[data-testid="attribution"]')]
    .filter(shown)
    .map((el) => toDoc(el.getBoundingClientRect()));
  const sides: Side[] = desktop && target === "real" ? ["right", "below", "above"] : ["below", "above"];
  const placeAt = (top: number) =>
    placeCard(ring, size, { left: sx, right: sx + width, top, bottom: top + floor }, sides, credits);
  const scrollTo = scrollGoal(ring, height, floor, document.documentElement.scrollHeight - height, placeAt);
  return { ring, radius: t.radius, place: placeAt(viewTop ?? sy), width: size.w, scrollTo };
}

/** The page's theme (the card takes the other one). */
function usePageTheme(): "light" | "dark" {
  return useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
      return () => mo.disconnect();
    },
    () => (document.documentElement.dataset.theme === "light" ? "light" : "dark"),
    () => "dark",
  );
}

/** Focus back where it was before the guide opened, or on the page title. Never scrolls. */
function restoreFocus(el: Element | null) {
  if (el instanceof HTMLElement && el !== document.body && el.isConnected) {
    el.focus({ preventScroll: true });
    if (document.activeElement === el) return;
  }
  const title = document.querySelector<HTMLElement>("#main h1");
  if (!title) return;
  if (!title.hasAttribute("tabindex")) title.tabIndex = -1;
  title.focus({ preventScroll: true });
}

/**
 * `quietFocus`: the guide opened by itself, so focus on its main button is the page's doing, not the visitor's. The
 * button has focus (Enter and screen readers work) but shows no focus ring until a key is pressed.
 */
export function FirstVisitGuide({
  report,
  quietFocus = false,
  onClose,
}: {
  report: WalletReport;
  quietFocus?: boolean;
  onClose: () => void;
}) {
  const steps = guideSteps(report);
  const desktop = useIsDesktop();
  const reduce = useReducedMotion();
  const light = usePageTheme() === "light";
  const [step, setStep] = useState(0);
  const [opened, setOpened] = useState(false);
  const [quiet, setQuiet] = useState(quietFocus);
  const ringRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const caretRef = useRef<SVGSVGElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const before = useRef<Element | null>(null);
  const shownStep = useRef<number | null>(null);
  const goal = useRef<{ y: number; until: number } | null>(null);
  const applied = useRef("");
  const id = useId();
  const { target, title, body } = steps[step]!;

  // Measure with the card at its width for this window, then place the ring, the card and its caret.
  const layout = (viewTop: number | null): Layout | null => {
    const wrap = wrapRef.current;
    const w = cardWidth(document.documentElement.clientWidth, desktop);
    if (wrap && wrap.style.width !== `${w}px`) wrap.style.width = `${w}px`;
    return computeLayout(target, desktop, { w, h: wrap?.offsetHeight ?? 0 }, viewTop);
  };
  const apply = (l: Layout) => {
    const { ring, place } = l;
    const key = [
      ring.left,
      ring.top,
      ring.right,
      ring.bottom,
      l.radius,
      place.side,
      place.card.left,
      place.card.top,
      place.card.bottom,
      place.caret,
    ]
      .map((n) => (typeof n === "number" ? Math.round(n * 2) / 2 : n))
      .join();
    if (key === applied.current) return;
    applied.current = key;
    const r = ringRef.current;
    if (r) {
      r.style.transform = `translate(${ring.left}px, ${ring.top}px)`;
      r.style.width = `${ring.right - ring.left}px`;
      r.style.height = `${ring.bottom - ring.top}px`;
      r.style.borderRadius = `${l.radius}px`;
    }
    const wrap = wrapRef.current;
    if (wrap) {
      wrap.style.transform = `translate(${place.card.left}px, ${place.card.top}px)`;
      wrap.style.visibility = "visible";
    }
    const caret = caretRef.current;
    if (caret) {
      const c = place.caret;
      caret.style.transform =
        place.side === "right"
          ? `translate(-12px, ${c + 4}px) rotate(-90deg)`
          : place.side === "above"
            ? `translate(${c}px, ${place.card.bottom - place.card.top}px) rotate(180deg)`
            : `translate(${c}px, -8px)`;
    }
  };

  // Wait until the report's three numbers are drawn in full (its view may still be loading) and the tide reveal has
  // settled, then open REST_BEFORE_OPEN_MS later, so the reveal plays with nothing over it. With reduced motion there
  // is no reveal to wait for: it opens once the numbers are there.
  useEffect(() => {
    if (opened) return;
    let restSince: number | null = null;
    let frame = requestAnimationFrame(function wait(now) {
      const rest = targetsDrawn(desktop) && (reduce || !document.querySelector('[data-tide="moving"]'));
      restSince = rest ? (restSince ?? now) : null;
      if (restSince !== null && (reduce || now - restSince >= REST_BEFORE_OPEN_MS)) setOpened(true);
      else frame = requestAnimationFrame(wait);
    });
    return () => cancelAnimationFrame(frame);
  }, [opened, desktop, reduce]);

  // Each step: the target to the middle of the window, the ring moves there, the new card pops in beside it, and
  // focus goes to its main button.
  useLayoutEffect(() => {
    if (!opened) return;
    const first = shownStep.current === null;
    if (first) before.current = document.activeElement;
    shownStep.current = step;
    const ring = ringRef.current;
    let settle: ReturnType<typeof setTimeout> | undefined;
    if (!first && !reduce && ring) {
      ring.style.transition = RING_MOVE;
      settle = setTimeout(() => (ring.style.transition = ""), 280);
    }
    applied.current = "";
    const now = layout(null);
    if (now) {
      const y = now.scrollTo;
      if (Math.abs(y - window.scrollY) >= 1) {
        goal.current = reduce ? null : { y, until: performance.now() + 1500 };
        window.scrollTo({ top: y, behavior: reduce ? "instant" : "smooth" });
      }
      apply(layout(y) ?? now);
    }
    primaryRef.current?.focus({ preventScroll: true });
    return () => clearTimeout(settle);
    // `layout` and `apply` read the refs and this render's step; a new step or the first opening is what runs this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, step]);

  // Follow the page every frame (scrolling, resizing, numbers that change): document coordinates, moved by transform.
  // While the window is still scrolling to a step, the card is placed for where it is going (it does not flip on the way).
  useEffect(() => {
    if (!opened) return;
    let frame = requestAnimationFrame(function follow() {
      const g = goal.current;
      if (g && (performance.now() > g.until || Math.abs(window.scrollY - g.y) < 1)) goal.current = null;
      const next = layout(goal.current?.y ?? null);
      if (next) apply(next);
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, step, desktop]);

  const finish = () => {
    restoreFocus(before.current);
    onClose();
  };
  const next = () => setStep((s) => Math.min(s + 1, steps.length - 1));
  const back = () => setStep((s) => Math.max(s - 1, 0));
  const last = step === steps.length - 1;

  useEffect(() => {
    if (!opened) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Tab") {
        const buttons = [...(cardRef.current?.querySelectorAll<HTMLElement>("button") ?? [])];
        const at = buttons.indexOf(document.activeElement as HTMLElement);
        // Focus the visitor put on the page behind (a click there) keeps the page's own Tab order.
        const onPage = at < 0 && document.activeElement && document.activeElement !== document.body;
        if (!buttons.length || onPage) return;
        e.preventDefault();
        const to = at < 0 ? buttons.indexOf(primaryRef.current!) : at + (e.shiftKey ? buttons.length - 1 : 1);
        buttons[to % buttons.length]!.focus({ preventScroll: true });
        return;
      }
      if (e.shiftKey) return;
      if (e.key === "Escape") {
        e.preventDefault();
        finish();
        return;
      }
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      if (e.target instanceof Element && e.target.closest(KEYS_TAKEN)) return;
      if (e.key === "ArrowRight" && !last) {
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft" && step > 0) {
        e.preventDefault();
        back();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // The first key pressed brings the focus ring back.
  useEffect(() => {
    if (!quiet) return;
    const onKey = () => setQuiet(false);
    document.addEventListener("keydown", onKey, { capture: true, once: true });
    return () => document.removeEventListener("keydown", onKey, { capture: true });
  }, [quiet]);

  if (!opened) return null;
  const countId = `${id}-count`;
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;
  return createPortal(
    <div className="pointer-events-none absolute left-0 top-0 z-10" data-testid="guide">
      <div
        ref={ringRef}
        aria-hidden
        data-testid="guide-ring"
        className="absolute left-0 top-0 box-border"
        style={{
          border: "2px solid var(--color-accent)",
          boxShadow: "0 0 0 6px var(--color-accent-glow)",
          animation: reduce ? undefined : "lt-fade 160ms ease-out both",
        }}
      />
      <div ref={wrapRef} className="pointer-events-auto invisible absolute left-0 top-0">
        <div
          key={step}
          ref={cardRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={`${countId} ${titleId}`}
          aria-describedby={bodyId}
          data-theme={light ? "dark" : "light"}
          data-testid="guide-card"
          data-quiet-focus={quiet || undefined}
          className={`relative flex flex-col gap-1.5 rounded-card pb-4 pl-5 pr-2 pt-3 text-fg-1 ${light ? "bg-surface-2" : "bg-bg"}`}
          style={{
            boxShadow: light ? "0 20px 48px rgba(16, 17, 20, 0.24)" : "0 20px 48px rgba(0, 0, 0, 0.6)",
            animation: reduce ? undefined : "lt-pop 260ms cubic-bezier(0.2, 0.8, 0.2, 1)",
          }}
        >
          <svg
            ref={caretRef}
            aria-hidden
            data-testid="guide-caret"
            width={16}
            height={8}
            viewBox="0 0 16 8"
            className={`absolute left-0 top-0 origin-center ${light ? "text-surface-2" : "text-bg"}`}
            fill="currentColor"
          >
            <path d="M0 8 8 0l8 8Z" />
          </svg>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span aria-hidden className="flex items-center gap-1">
                {steps.map((_, i) => (
                  <span key={i} className={`h-1.5 rounded-pill ${i === step ? "w-4 bg-accent" : "w-1.5 bg-control"}`} />
                ))}
              </span>
              <span id={countId} className="tnum text-footnote text-fg-2">
                <span className="sr-only">Guide, </span>
                {step + 1} of {steps.length}
              </span>
            </div>
            <button
              type="button"
              onClick={finish}
              aria-label="Close guide"
              className="flex size-11 shrink-0 items-center justify-center rounded-pill text-fg-2 hover:bg-surface-3"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <div className="flex flex-col gap-1 pr-3">
            <h2 id={titleId} className="text-body font-semibold text-fg-1">
              {title}
            </h2>
            <p id={bodyId} className="text-callout text-fg-2">
              {body}
            </p>
          </div>
          <div className="flex items-center justify-between pr-2 pt-2.5">
            <button
              type="button"
              onClick={last ? back : finish}
              className="-ml-3 min-h-chip rounded-pill px-3 text-callout font-regular text-fg-2 hover:bg-surface-3"
            >
              {last ? "Back" : "Skip"}
            </button>
            <button
              ref={primaryRef}
              type="button"
              onClick={last ? finish : next}
              className="inline-flex min-h-chip items-center gap-1.5 rounded-pill bg-fg-1 pl-5 pr-4 text-callout font-semibold text-on-light hover:brightness-95"
            >
              {last ? "Got it" : "Next"}
              {last ? null : <Icon name="arrow" size={16} className="lt-nudge" />}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
