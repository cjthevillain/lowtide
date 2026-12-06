/**
 * The first-visit guide's words and the rules for where its card goes. No DOM here, so the rules are unit tested
 * (place.test.ts); FirstVisitGuide measures the page and asks these. Every box is in document coordinates.
 *
 *  - The card sits 12 px under its ring (the % real gauge on desktop: 12 px to its right), 344 wide from 1024 px and
 *    the window's width less 16 each side below that. It stays 16 px inside the window and above the tab bar.
 *  - It flips above when it would not fit under, and moves off any placement that would cover the CoinGecko credit.
 *  - The caret (16 x 8, the card's colour) sits in the gap and points at the ring: 28 px in from the card's left edge,
 *    or 44 px down its left edge beside the gauge, moved along the edge when the ring is elsewhere.
 */
import type { WalletReport } from "@/contracts/client";
import { pctRealWhole } from "@/lib/format";

export type GuideTarget = "on-screen" | "sold-now" | "real";
export type GuideStep = { target: GuideTarget; title: string; body: string };

/** The three steps. {N} is % real as the page shows it; at 100 or more (shown as about 100%) the body says so. */
export function guideSteps(report: WalletReport): GuideStep[] {
  const p = report.totals.pctReal;
  const n = p.value === null ? null : pctRealWhole(p.value);
  const about = p.value !== null && (p.priceLag || (n ?? 0) >= 100);
  return [
    {
      target: "on-screen",
      title: "On screen",
      body: "What most wallet apps show: each amount × its CoinGecko price, added up.",
    },
    {
      target: "sold-now",
      title: "If sold now",
      body: "What live Jupiter sell quotes would pay for each whole bag, after the price slips and swap fees.",
    },
    {
      target: "real",
      title: "% real",
      body: about
        ? "If sold now ÷ On screen. About 100% real means a full sale would pay about what the screen shows."
        : `If sold now ÷ On screen. ${n}% real means about $${n} of every $100 on screen would come back in a full sale.`,
    },
  ];
}

export type Box = { left: number; top: number; right: number; bottom: number };
export type Side = "below" | "above" | "right";
export type Placement = { side: Side; card: Box; caret: number; fits: boolean };

export const GAP = 12;
export const EDGE = 16;
export const CARET_W = 16;
export const CARET_H = 8;
const CARET_IN = 28;
const CARET_SIDE_TOP = 44;
/** The card's corner radius: the caret keeps clear of it. */
const CORNER = 20;

export const cardWidth = (windowWidth: number, desktop: boolean) => (desktop ? 344 : windowWidth - 2 * EDGE);

export const grow = (b: Box, by: number): Box => ({
  left: b.left - by,
  top: b.top - by,
  right: b.right + by,
  bottom: b.bottom + by,
});
export const union = (a: Box | null, b: Box | null): Box | null =>
  !a
    ? b
    : !b
      ? a
      : {
          left: Math.min(a.left, b.left),
          top: Math.min(a.top, b.top),
          right: Math.max(a.right, b.right),
          bottom: Math.max(a.bottom, b.bottom),
        };
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * Where the card goes. `view` is the part of the window a card may use (its bottom is the tab bar's top on phones),
 * `sides` the placements in order of preference, `avoid` what it must never cover (the credit). The first side that
 * fits inside the view and covers nothing wins; when none fits, the first that covers nothing.
 */
export function placeCard(
  ring: Box,
  size: { w: number; h: number },
  view: Box,
  sides: Side[],
  avoid: Box[],
): Placement {
  const at = (side: Side): Box => {
    if (side === "right")
      return { left: ring.right + GAP, top: ring.top, right: ring.right + GAP + size.w, bottom: ring.top + size.h };
    const left = clamp(ring.left, view.left + EDGE, view.right - EDGE - size.w);
    const top = side === "below" ? ring.bottom + GAP : ring.top - GAP - size.h;
    return { left, top, right: left + size.w, bottom: top + size.h };
  };
  const across = (c: Box) => c.left >= view.left + EDGE - 0.5 && c.right <= view.right - EDGE + 0.5;
  const inside = (c: Box) => across(c) && c.top >= view.top + EDGE - 0.5 && c.bottom <= view.bottom - EDGE + 0.5;
  const clear = (c: Box) => !avoid.some((a) => overlaps(a, c));
  const fit = sides.find((s) => inside(at(s)) && clear(at(s)));
  const side = fit ?? sides.find((s) => clear(at(s)) && across(at(s))) ?? sides.find((s) => s !== "right") ?? "below";
  const card = at(side);
  return { side, card, caret: caretAt(side, ring, card), fits: fit !== undefined };
}

/** The caret's offset along the card's edge (from its left, or its top beside the gauge), pointing into the ring. */
function caretAt(side: Side, ring: Box, card: Box): number {
  const along =
    side === "right"
      ? [ring.top - card.top, ring.bottom - card.top, card.bottom - card.top]
      : [ring.left - card.left, ring.right - card.left, card.right - card.left];
  const [from, to, length] = along as [number, number, number];
  const lo = from + 16;
  const hi = to - 16 - CARET_W;
  const want = side === "right" ? CARET_SIDE_TOP : CARET_IN;
  const at = lo <= hi ? clamp(want, lo, hi) : (from + to) / 2 - CARET_W / 2;
  return clamp(at, CORNER, length - CORNER - CARET_W);
}

/**
 * Where the window scrolls before a step (its top): the ring in the middle of the window. Where the card then fits
 * nowhere (a short window), the ring and the card together, in the middle of the room between the top and the floor
 * (the tab bar on phones), or from the ring's top when they are taller than that room.
 */
export function scrollGoal(
  ring: Box,
  windowHeight: number,
  floor: number,
  maxScroll: number,
  placeAt: (top: number) => Placement,
): number {
  const fix = (y: number) => Math.round(clamp(y, 0, Math.max(0, maxScroll)));
  const centred = fix((ring.top + ring.bottom) / 2 - windowHeight / 2);
  const p = placeAt(centred);
  if (p.fits) return centred;
  const top = Math.min(ring.top, p.card.top);
  const height = Math.max(ring.bottom, p.card.bottom) - top;
  const room = floor - 2 * EDGE;
  return fix(height <= room ? top - EDGE - (room - height) / 2 : ring.top - EDGE);
}
