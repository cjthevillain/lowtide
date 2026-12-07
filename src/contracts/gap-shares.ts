/**
 * The numbers behind "Where the gap comes from": which tokens get a row, each row's loss to the cent and its whole
 * share of the gap. The wallet's gap card words these rows (the app's insights), and the engine reads the
 * top row for the share card's biggest leak, so the card and the app always show the same share.
 */
import type { Holding, WalletReport } from "./wallet-report";
import { centsAddingUpTo, moneyShown, toCents } from "./money-shown";

/**
 * Whole-number shares of a total that add up to exactly 100: each share is rounded, a value above 0 never shows as
 * 0% (it gets 1), and whatever is left over (or too many) goes to the largest value. Values at or below 0 are left out
 * (share 0). Empty or all-zero input gives zeros.
 */
export function wholeShares(values: number[]): number[] {
  const total = values.reduce((a, v) => a + Math.max(0, v), 0);
  if (!(total > 0)) return values.map(() => 0);
  const shares = values.map((v) => (v > 0 ? Math.max(1, Math.round((v / total) * 100)) : 0));
  let largest = 0;
  values.forEach((v, i) => {
    if (v > values[largest]!) largest = i;
  });
  shares[largest] = shares[largest]! + (100 - shares.reduce((a, s) => a + s, 0));
  return shares;
}

/**
 * What a token loses if sold now: on screen minus if sold now. Below 0 when the sale beats the screen price (a gain);
 * 0 when either value is unknown (such a row is never in the gap rows).
 */
export function lossOf(h: Holding): number {
  const on = h.onScreenUsd.value;
  const sell = h.sellNowUsd.value;
  return on === null || sell === null ? 0 : on - sell;
}

/** At most this many tokens get a row of their own; the rest share one row ("+3 SOL, Bonk, Jupiter"). */
export const GAP_OWN_ROWS = 3;

export type GapGroups = {
  /** The tokens of each row, biggest loss first: one token, or several for the last (merged) row. */
  groups: Holding[][];
  /** Each row's net loss in cents (below 0 for a gain); they add up to `targetCents`. */
  cents: number[];
  /** Each row's whole share of what the losing rows lose (they add up to 100); null for a row that gains or is $0.00. */
  shares: (number | null)[];
  /** The gap the summary shows, in cents. */
  targetCents: number;
  /** The largest losing row's loss in cents (0 when no row loses money). */
  topCents: number;
};

/**
 * The gap by token: the rows in the totals, biggest loss first (to the cent; equal amounts: bigger on screen first);
 * the top three get their own rows and the rest share one (a single leftover token keeps its own row). The rows add
 * up to the summary's gap (on screen minus if sold now) to the cent.
 */
export function gapGroups(report: WalletReport): GapGroups {
  const held = report.holdings
    .filter((h) => h.inTotals && h.onScreenUsd.value !== null && h.sellNowUsd.value !== null)
    .map((h, i) => ({ h, i, loss: toCents(lossOf(h)) }))
    .sort((a, b) => b.loss - a.loss || (b.h.onScreenUsd.value ?? 0) - (a.h.onScreenUsd.value ?? 0) || a.i - b.i)
    .map((x) => x.h);
  const exact = held.reduce((a, h) => a + lossOf(h), 0);
  // The rows add up to the gap the summary shows (moneyShown: on screen minus if sold now, as both print). The report's
  // gap is these rows' own sum, give or take float noise; were it not, the rows add up to their own sum.
  const summary = report.totals.gap.totalUsd.value;
  const shown = moneyShown(report.totals).gap;
  const targetCents =
    summary !== null && shown !== null && Math.abs(summary - exact) < 0.01 ? toCents(shown) : toCents(exact);
  const own = held.length <= GAP_OWN_ROWS + 1 ? held : held.slice(0, GAP_OWN_ROWS);
  const rest = held.slice(own.length);
  const groups: Holding[][] = [...own.map((h) => [h]), ...(rest.length ? [rest] : [])];
  const cents = centsAddingUpTo(
    groups.map((g) => g.reduce((a, h) => a + lossOf(h), 0)),
    targetCents,
  );
  const lost = cents.map((c) => Math.max(0, c));
  const whole = wholeShares(lost);
  return {
    groups,
    cents,
    shares: cents.map((c, i) => (c > 0 ? whole[i]! : null)),
    targetCents,
    topCents: Math.max(0, ...lost),
  };
}
