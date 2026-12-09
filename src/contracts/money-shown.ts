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

/** The parts of a row that money-shown reads (a wallet report's holding). */
export type ShownRow = {
  inTotals: boolean;
  onScreenUsd: Usd;
  sellNowUsd: Usd;
  quote: { kind: string };
};

/**
 * One row's money in whole cents, as the Holdings table, the token panel and page print it: On screen and If sold now
 * each rounded once, and the row's gap their difference. Null when the row is not in the totals or a figure is unknown.
 */
export function rowCents(h: ShownRow): { onScreen: number; ifSoldNow: number; gap: number } | null {
  if (!h.inTotals || h.onScreenUsd.value === null || h.sellNowUsd.value === null) return null;
  const onScreen = toCents(h.onScreenUsd.value);
  const ifSoldNow = toCents(h.sellNowUsd.value);
  return { onScreen, ifSoldNow, gap: onScreen - ifSoldNow };
}

/**
 * A wallet's money as every screen shows it (the wallet summary and its gap rows, the landing's hero, app window and
 * receipt), so the figures on screen always add up to the cent. One rule, here only: each token's figures are rounded
 * first, as its own row prints them (rowCents), then added up:
 *  - On screen and If sold now are the sums of the rows' printed figures;
 *  - the gap is On screen − If sold now as shown, and each token's part of it is its row's own difference;
 *  - Price slips is the gap of the rows that sold, No buyers the On screen of the rows with no route.
 * So a token reads the same number of cents on every screen. Without the rows (or with rows that do not make up the
 * totals) each figure is rounded once and the parts share the gap by largest remainder. Unknown stays null.
 */
export function moneyShown(
  t: {
    onScreenUsd: Usd;
    ifSoldNowUsd: Usd;
    gap: { totalUsd: Usd; priceSlipsUsd: Usd; noBuyersUsd: Usd };
  },
  rows?: readonly ShownRow[],
): MoneyShown {
  const on = t.onScreenUsd.value;
  const sold = t.ifSoldNowUsd.value;
  const gap = t.gap.totalUsd.value;
  const slips = t.gap.priceSlipsUsd.value;
  const none = t.gap.noBuyersUsd.value;
  const once = (v: number | null) => (v === null ? null : shownFrom(v, toCents(v)));
  const counted = rows?.filter((h) => h.inTotals) ?? [];
  const perRow = counted.map(rowCents);
  if (on !== null && sold !== null && counted.length && perRow.every((c) => c !== null)) {
    const sum = (pick: (c: NonNullable<ReturnType<typeof rowCents>>, i: number) => number) =>
      perRow.reduce((a, c, i) => a + pick(c!, i), 0);
    const onC = sum((c) => c.onScreen);
    const soldC = sum((c) => c.ifSoldNow);
    const kind = (i: number) => counted[i]!.quote.kind;
    // Exact sums for the "<$0.01" rule: a part that is not 0 but rounds to 0 cents still says so.
    const exactOf = (pick: (h: ShownRow) => number, only?: string) =>
      counted.reduce((a, h) => a + (only && h.quote.kind !== only ? 0 : pick(h)), 0);
    const slipsC = sum((c, i) => (kind(i) === "quoted" ? c.gap : 0));
    const noneC = sum((c, i) => (kind(i) === "no_route" ? c.onScreen : 0));
    return {
      onScreen: shownFrom(on, onC),
      ifSoldNow: shownFrom(sold, soldC),
      gap: gap === null ? null : shownFrom(on - sold, onC - soldC),
      priceSlips:
        slips === null
          ? null
          : shownFrom(
              exactOf((h) => h.onScreenUsd.value! - h.sellNowUsd.value!, "quoted"),
              slipsC,
            ),
      noBuyers:
        none === null
          ? null
          : shownFrom(
              exactOf((h) => h.onScreenUsd.value!, "no_route"),
              noneC,
            ),
    };
  }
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
