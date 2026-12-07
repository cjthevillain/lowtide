/**
 * Money that adds up on screen: every figure rounded once, as formatUsd prints it, and parts that add up to their total
 * to the cent. The wallet's screens and the engine's share card (its gap rows) read the same numbers from here.
 */

const cents2 = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});

/** Whole cents of a dollar amount, rounded exactly as formatUsd prints it (to the nearest cent, a half away from 0). */
export function toCents(n: number): number {
  return Math.round(Number(cents2.format(n)) * 100) || 0;
}

/**
 * Amounts in whole cents that add up to `targetCents` exactly (largest remainder): each is rounded down, then the cents
 * still missing go to the amounts with the largest remainders, so every amount is within a cent of its exact value.
 */
export function centsAddingUpTo(values: number[], targetCents: number): number[] {
  const scaled = values.map((v) => v * 100);
  const cents = scaled.map((v) => Math.floor(v + 1e-9));
  if (!values.length) return cents;
  const order = scaled.map((v, i) => ({ i, rem: v - cents[i]! })).sort((a, b) => b.rem - a.rem || a.i - b.i);
  let missing = targetCents - cents.reduce((a, c) => a + c, 0);
  // Up: largest remainders first; down (only if the target is below the sum): smallest remainders first.
  for (let k = 0; missing !== 0; k++, missing -= Math.sign(missing)) {
    const i = missing > 0 ? order[k % order.length]!.i : order[order.length - 1 - (k % order.length)]!.i;
    cents[i] = cents[i]! + Math.sign(missing);
  }
  return cents;
}

/** A figure as shown, from its whole cents; one that is not 0 but comes to 0 cents keeps printing "<$0.01". */
const shownFrom = (exact: number, cents: number) =>
  cents !== 0 || exact === 0 ? cents / 100 : Math.sign(exact) * 0.001;

/**
 * "On screen − If sold now" as shown: the difference of the two figures as they print (each rounded once), so the
 * three always add up on screen. Within a cent of the exact difference. Null when either is unknown.
 */
export function shownGap(onScreen: number | null, ifSoldNow: number | null): number | null {
  if (onScreen === null || ifSoldNow === null) return null;
  return shownFrom(onScreen - ifSoldNow, toCents(onScreen) - toCents(ifSoldNow));
}

type Usd = { value: number | null };
export type MoneyShown = {
  onScreen: number | null;
  ifSoldNow: number | null;
  gap: number | null;
  priceSlips: number | null;
  noBuyers: number | null;
};

/**
 * A wallet's money as every screen shows it (the wallet summary and its gap rows, the landing's hero, app window and
 * receipt), so the figures on screen always add up to the cent. One rule, here only:
 *  - On screen and If sold now are each rounded once, as formatUsd prints them anyway: they never move;
 *  - the gap is On screen − If sold now as shown (shownGap);
 *  - Price slips and No buyers share that gap by largest remainder (centsAddingUpTo).
 * Every figure is within a cent of its exact value; unknown stays null ("Not available").
 */
export function moneyShown(t: {
  onScreenUsd: Usd;
  ifSoldNowUsd: Usd;
  gap: { totalUsd: Usd; priceSlipsUsd: Usd; noBuyersUsd: Usd };
}): MoneyShown {
  const on = t.onScreenUsd.value;
  const sold = t.ifSoldNowUsd.value;
  const gap = t.gap.totalUsd.value;
  const slips = t.gap.priceSlipsUsd.value;
  const none = t.gap.noBuyersUsd.value;
  const once = (v: number | null) => (v === null ? null : shownFrom(v, toCents(v)));
  const gapShown = gap === null ? null : (shownGap(on, sold) ?? once(gap));
  // The parts share the gap only when they are its parts (they always are in a report; anything else rounds once each).
  if (gap === null || gapShown === null || slips === null || none === null || Math.abs(slips + none - gap) >= 0.005) {
    return { onScreen: once(on), ifSoldNow: once(sold), gap: gapShown, priceSlips: once(slips), noBuyers: once(none) };
  }
  const [s, n] = centsAddingUpTo([slips, none], toCents(gapShown));
  return {
    onScreen: once(on),
    ifSoldNow: once(sold),
    gap: gapShown,
    priceSlips: shownFrom(slips, s!),
    noBuyers: shownFrom(none, n!),
  };
}
