/**
 * The sale sizes the sell slider steps through: one step per quoted point of the exit-door curve, in curve order.
 * Their names ("75%", "All", "$1 test sale"), the zone each one is in (inside the exit door, past it, no buyers, quote
 * failed), the exit door's step and the ticks under the rail. Nothing here draws a value between two quotes.
 */
import { CURVE_SIZES_PCT, SELLS_IN_FULL_LINE, type CurvePoint, type ExitDoor } from "@/contracts/client";
import { formatTokenAmountShort, formatUsd, formatUsdWhole } from "@/lib/format";

export type Zone = "in" | "out" | "none" | "na";

/** Whether step `i` is the last one and the whole bag. */
export const isAll = (points: CurvePoint[], i: number) => i === points.length - 1 && points[i]!.pctOfBag >= 99.5;

/**
 * Whether step `i` is the $1 test sale: the cross-check probe, the first size, when it is not one of the curve's own
 * shares of the bag.
 */
export function isTestSale(points: CurvePoint[], i: number): boolean {
  const p = points[i];
  return (
    i === 0 &&
    !!p &&
    points.length > 1 &&
    p.pctOfBag < 100 &&
    !CURVE_SIZES_PCT.some((s) => Math.abs(s - p.pctOfBag) < 1e-3)
  );
}

/** "75%", "7.5%", "0.2%". */
export function pctLabel(pctOfBag: number): string {
  const r = Math.round(pctOfBag * 10) / 10;
  return `${Number.isInteger(r) ? r : r.toFixed(1)}%`;
}

/** The whole-dollar size of the test sale: "$1". */
export const testSaleUsd = (p: CurvePoint) => formatUsdWhole(Math.max(1, Math.round(p.sizeUsd)));

/** The step's name: "All", "$1 test sale" or "75%". */
export function stepName(points: CurvePoint[], i: number): string {
  const p = points[i]!;
  if (isAll(points, i)) return "All";
  if (isTestSale(points, i)) return `${testSaleUsd(p)} test sale`;
  return pctLabel(p.pctOfBag);
}

/** The amount of a step, short: "9.8M DELIA". */
export const stepAmount = (p: CurvePoint, decimals: number, symbol: string) =>
  `${formatTokenAmountShort(p.sizeRaw, decimals)} ${symbol}`;

export function zoneOf(p: CurvePoint): Zone {
  if (p.outcome === "error" || (p.outcome === "quoted" && p.pctReceived === null)) return "na";
  if (p.outcome === "no_route") return "none";
  return p.pctReceived! >= SELLS_IN_FULL_LINE ? "in" : "out";
}

/** A share, rounded down to 0.1, so it is never overstated: "95.2%". */
export const keepsPct = (pct: number) => `${(Math.floor(pct * 10) / 10).toFixed(1)}%`;

/** The keep chip: "Keeps 95.2%", "No buyers", "Not available". */
export function keepWords(p: CurvePoint): string {
  const z = zoneOf(p);
  if (z === "na") return "Not available";
  if (z === "none") return "No buyers";
  return `Keeps ${keepsPct(p.pctReceived!)}`;
}

/**
 * The exit door's step: the last quoted step that keeps at least 95%. -1 when the door is "none" (or not known), the
 * last step when the door is the whole bag.
 */
export function doorStep(points: CurvePoint[], door: ExitDoor): number {
  if (door.kind === "none" || door.kind === "unknown") return -1;
  if (door.kind === "whole_bag") return points.length - 1;
  let at = -1;
  points.forEach((p, i) => {
    if (p.outcome === "quoted" && p.pctReceived !== null && p.pctReceived >= SELLS_IN_FULL_LINE) at = i;
  });
  return at;
}

/**
 * The ticks under the rail: the first step (flush left), the steps at 10% and 50% where they are, and All (flush
 * right). A middle tick within one step of the door's step is left out when the door's label is drawn.
 */
export function ticksOf(points: CurvePoint[], door: number): { at: number; text: string }[] {
  const last = points.length - 1;
  const doorLabel = door >= 0 && door < last;
  const first = isTestSale(points, 0) ? testSaleUsd(points[0]!) : stepName(points, 0);
  const middle = [10, 50]
    .map((pct) => points.findIndex((p) => Math.abs(p.pctOfBag - pct) < 1e-3))
    .filter((k) => k > 0 && k < last && !(doorLabel && Math.abs(k - door) <= 1))
    .map((k) => ({ at: k, text: pctLabel(points[k]!.pctOfBag) }));
  return [{ at: 0, text: first }, ...middle, { at: last, text: stepName(points, last) }];
}

/** What a screen reader says for a step: "75% (9.8M DELIA): you get back $345.74, 95.2% of the screen price". */
export function stepValueText(points: CurvePoint[], i: number, decimals: number, symbol: string): string {
  const p = points[i]!;
  const name = stepName(points, i);
  const z = zoneOf(p);
  if (z === "na") return `${name}: not available`;
  const head = `${name} (${stepAmount(p, decimals, symbol)})`;
  if (z === "none") return `${head}: no buyers at this size`;
  return `${head}: you get back ${formatUsd(p.receivedUsd!)}, ${keepsPct(p.pctReceived!)} of the screen price`;
}

/** The nearest step to a position on the rail (0 to 1); steps are spaced equally by index. */
export function nearestStep(frac: number, count: number): number {
  if (count <= 1) return 0;
  return Math.round(Math.min(1, Math.max(0, frac)) * (count - 1));
}

/** The next step for a key, or null for a key the slider does not take. */
export function stepForKey(key: string, at: number, count: number): number | null {
  const last = count - 1;
  const to =
    key === "ArrowRight" || key === "ArrowUp"
      ? at + 1
      : key === "ArrowLeft" || key === "ArrowDown"
        ? at - 1
        : key === "PageUp"
          ? at + 4
          : key === "PageDown"
            ? at - 4
            : key === "Home"
              ? 0
              : key === "End"
                ? last
                : null;
  return to === null ? null : Math.min(last, Math.max(0, to));
}
