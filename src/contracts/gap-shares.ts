/**
 * The numbers behind "Where the gap comes from": which tokens get a row, each row's loss to the cent and its whole
 * share of the gap. The wallet's gap card words these rows (the app's insights), and the engine reads the
 * top row for the share card's biggest leak, so the card and the app always show the same share.
 */
import type { Holding, WalletReport } from "./wallet-report";
import { pctRealWhole } from "./format";
import { rowCents, toCents } from "./money-shown";

/**
 * Whole-number shares of a total that add up to exactly 100, by largest remainder: each share is rounded down, and the
 * points left go to the largest remainders. A value above 0 never shows as 0% (it gets 1); the points that floor
 * costs come from the other rows, the most rounded-up first, so the largest row (the one sentences quote) keeps its
 * true rounding whenever another row can spare a point. Values at or below 0 are left out (share 0). Empty or all-zero
 * input gives zeros.
 */
export function wholeShares(values: number[]): number[] {
  const total = values.reduce((a, v) => a + Math.max(0, v), 0);
  if (!(total > 0)) return values.map(() => 0);
  const exact = values.map((v) => (v > 0 ? (v / total) * 100 : 0));
  const shares = exact.map((e) => Math.floor(e + 1e-9));
  let largest = 0;
  values.forEach((v, i) => {
    if (v > values[largest]!) largest = i;
  });
  const byRemainder = exact
    .map((e, i) => i)
    .sort((a, b) => exact[b]! - shares[b]! - (exact[a]! - shares[a]!) || values[b]! - values[a]! || a - b);
  for (let left = 100 - shares.reduce((a, s) => a + s, 0), k = 0; left > 0; left--, k++)
    shares[byRemainder[k % byRemainder.length]!]!++;
  values.forEach((v, i) => {
    if (v > 0 && shares[i] === 0) shares[i] = 1;
  });
  for (let over = shares.reduce((a, s) => a + s, 0) - 100; over > 0; over--) {
    const spare = shares
      .map((s, i) => i)
      .filter((i) => i !== largest && shares[i]! >= 2)
      .sort((a, b) => shares[b]! - exact[b]! - (shares[a]! - exact[a]!) || a - b);
    shares[spare[0] ?? largest]!--;
  }
  return shares;
}

/**
 * The screen value in three whole percents that add up to 100: kept is % real as shown (rounded down), and price slips
 * and no buyers share the rest by largest remainder (a tie goes to price slips). Wherever the three appear together
 * (the summary bar, the How page's legend) they agree with the % real beside them.
 */
export function pctParts(
  pctReal: number,
  slips: number,
  noBuyers: number,
): { kept: number; slips: number; noBuyers: number } {
  const kept = pctRealWhole(pctReal);
  const rest = 100 - kept;
  const lost = Math.max(0, slips) + Math.max(0, noBuyers);
  if (!(lost > 0)) return { kept, slips: 0, noBuyers: 0 };
  const exact = [(Math.max(0, slips) / lost) * rest, (Math.max(0, noBuyers) / lost) * rest];
  const parts = exact.map((e) => Math.floor(e + 1e-9));
  const order = [0, 1].sort((a, b) => exact[b]! - parts[b]! - (exact[a]! - parts[a]!) || a - b);
  for (let left = rest - parts[0]! - parts[1]!, k = 0; left > 0; left--, k++) parts[order[k % 2]!]!++;
  return { kept, slips: parts[0]!, noBuyers: parts[1]! };
}

/**
 * What a token loses if sold now, as the engine worked it out (`lostUsd`: on screen minus if sold now). Below 0 when
 * the sale beats the screen price (a gain); 0 when it is unknown (such a row is never in the gap rows).
 */
export function lossOf(h: Holding): number {
  return h.lostUsd.value ?? 0;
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
 * A token's loss in whole cents as its own row prints it: On screen − If sold now, each rounded once (rowCents), so the
 * gap row, the Holdings row and the token page agree to the cent. A row without both figures falls back to its own
 * loss, rounded once.
 */
export function lossCentsOf(h: Holding): number {
  return rowCents(h)?.gap ?? toCents(lossOf(h));
}

/**
 * The gap by token: the rows in the totals, biggest loss first (to the cent; equal amounts: bigger on screen first);
 * the top three get their own rows and the rest share one (a single leftover token keeps its own row). Each row is
 * its tokens' losses as their own rows print them, added up, so the rows add up to the summary's gap (moneyShown with
 * the rows: On screen − If sold now, each the sum of the rows' printed figures) to the cent.
 */
export function gapGroups(report: WalletReport): GapGroups {
  const held = report.holdings
    .filter((h) => h.inTotals && h.lostUsd.value !== null)
    .map((h, i) => ({ h, i, loss: lossCentsOf(h) }))
    .sort((a, b) => b.loss - a.loss || (b.h.onScreenUsd.value ?? 0) - (a.h.onScreenUsd.value ?? 0) || a.i - b.i)
    .map((x) => x.h);
  const own = held.length <= GAP_OWN_ROWS + 1 ? held : held.slice(0, GAP_OWN_ROWS);
  const rest = held.slice(own.length);
  const groups: Holding[][] = [...own.map((h) => [h]), ...(rest.length ? [rest] : [])];
  const cents = groups.map((g) => g.reduce((a, h) => a + lossCentsOf(h), 0));
  const targetCents = cents.reduce((a, c) => a + c, 0);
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
