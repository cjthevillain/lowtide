/**
 * Screen formatting for the app and the landing: money that adds up on screen, compact tiles, prices and signs.
 * Unknown values print "Not available", never 0. The words the server writes too (dollars in sentences, token amounts,
 * UTC times) live in "@/contracts/format" and are re-exported here, so UI code imports every format from one place.
 */
import { MINUS, NOT_AVAILABLE, formatRawAmount, formatUsd, formatUsdWhole } from "@/contracts/client";

export {
  MINUS,
  formatAgo,
  formatClockUtc,
  formatComesBackPct,
  formatDateUtc,
  formatDayMonthUtc,
  formatHours,
  formatRawAmount,
  formatTokenAmount,
  formatTokenAmountShort,
  formatUsd,
  formatUsdWhole,
  formatUtc,
  formatUtcRange,
  pctRealWhole,
  usdWords,
} from "@/contracts/client";

/**
 * A small sum in dollars, for fees and rent back: "under $0.01" below one cent, else "about $0.03" (two decimals).
 * Null for an unknown or negative value (the caller keeps its SOL words then).
 */
export function aboutUsd(n: number | null): string | null {
  if (n === null || !Number.isFinite(n) || n < 0) return null;
  return n < 0.01 ? "under $0.01" : `about ${formatUsd(n)}`;
}

/** First letter up, for a phrase that starts a line or a table cell ("Under $0.01"). */
export const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- money that adds up on screen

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

/** The hero value split for the dimmed decimals: { whole: "$8,605", decimals: ".58" }. */
export function splitUsd(n: number): { whole: string; decimals: string } {
  const s = formatUsd(n);
  const i = s.lastIndexOf(".");
  return i < 0 || s.startsWith("<") ? { whole: s, decimals: "" } : { whole: s.slice(0, i), decimals: s.slice(i) };
}

/** A signed USD amount: "+$1.20", "−$3,409.27", "$0.00". */
export function formatSignedUsd(n: number): string {
  if (n === 0) return formatUsd(0);
  return n > 0 ? `+${formatUsd(n)}` : `${MINUS}${formatUsd(-n)}`;
}

/** A loss shown as a negative amount: a gap of 3,409.27 prints "−$3,409.27"; a negative gap (quote beat the screen) "+$x". */
export function formatLoss(gap: number): string {
  return formatSignedUsd(-gap);
}

/** Tile values: "$36.5K", "$1.02M", "$812", "$0.39", "Under $0.01". */
export function formatUsdCompact(n: number): string {
  if (n < 0) return `${MINUS}${formatUsdCompact(-n)}`;
  if (n > 0 && n < 0.01) return "Under $0.01";
  if (n < 1) return formatUsd(n);
  if (n < 1000) return formatUsdWhole(n);
  return `$${compact(n)}`;
}

/** 3 significant digits with K, M, B: 36500 -> "36.5K", 1020000 -> "1.02M". */
function compact(n: number): string {
  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [size, unit] of units) {
    if (n >= size * 0.9995) {
      const v = n / size;
      const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
      return `${trimZeros(v.toFixed(digits))}${unit}`;
    }
  }
  return trimZeros(n.toFixed(2));
}

const trimZeros = (s: string) => (s.includes(".") ? s.replace(/\.?0+$/, "") : s);

/** A unit price: "$72.14" from 1 up, otherwise 4 significant digits ("$0.0002542"). */
export function formatPrice(n: number): string {
  if (n === 0) return "$0.00";
  if (n >= 1) return formatUsd(n);
  if (n < 1e-12) return "<$0.000000000001";
  const digits = Math.min(20, Math.max(2, -Math.floor(Math.log10(n)) + 3));
  let s = trimZeros(Number(n.toPrecision(4)).toFixed(digits));
  const dec = s.split(".")[1]?.length ?? 0;
  if (dec < 2) s = Number(s).toFixed(2);
  return `$${s}`;
}

/** "72%" (whole) or "92.8%" (one decimal). A value that rounds to zero prints as "0%", never "−0%". */
export function formatPct(n: number, digits = 0): string {
  const s = n.toFixed(digits);
  return `${/^-0(\.0+)?$/.test(s) ? s.slice(1) : s.replace("-", MINUS)}%`;
}

/** A 24h change: "+611.8%", "−3.7%". */
export function formatPctChange(n: number): string {
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (s === "0.0") return "0.0%";
  return `${n > 0 ? "+" : MINUS}${s}%`;
}

/** A measured value or "Not available". */
export function formatMeasured(m: { value: number | null }, fmt: (n: number) => string): string {
  return m.value === null ? NOT_AVAILABLE : fmt(m.value);
}

/** Lamports (decimal string or number) as SOL: "0.0045 SOL". Up to 9 decimals, trimmed, at least `minDigits`. */
export function formatSol(lamports: string | number, maxDigits = 9): string {
  const raw = typeof lamports === "number" ? BigInt(Math.round(lamports)) : BigInt(lamports);
  return `${formatRawAmount(raw.toString(), 9, maxDigits)} SOL`;
}

/** The least a sale returns at the quote's slippage (Jupiter's own rule for ExactIn): out x (10000 − bps) / 10000. */
export function minOutRaw(outAmountRaw: string, slippageBps: number): string {
  return ((BigInt(outAmountRaw) * BigInt(10_000 - slippageBps)) / 10_000n).toString();
}

/** "7xKp…3fA2". */
export function shortAddress(a: string): string {
  return a.length <= 10 ? a : `${a.slice(0, 4)}…${a.slice(-4)}`;
}
