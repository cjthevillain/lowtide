/**
 * Number and address formatting shared by the app and the landing. Unknown values print "Not available", never 0.
 * Raw token amounts stay BigInt until the last step. Every minus sign is U+2212.
 */
import { NOT_AVAILABLE } from "@/contracts/client";

/** The minus sign used everywhere numbers are shown (U+2212, not a hyphen). */
export const MINUS = "−";

const usd2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const usd0 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const minus = (s: string) => s.replace("-", MINUS);

/** "$1,343.89". Tiny non-zero values print as "<$0.01" so they never read as zero. */
export function formatUsd(n: number): string {
  if (n > 0 && n < 0.005) return "<$0.01";
  return minus(usd2.format(n));
}

/**
 * A small sum in dollars, for fees and rent back: "under $0.01" below one cent, else "about $0.03" (two decimals).
 * Null for an unknown or negative value (the caller keeps its SOL words then).
 */
export function aboutUsd(n: number | null): string | null {
  if (n === null || !Number.isFinite(n) || n < 0) return null;
  return n < 0.01 ? "under $0.01" : `about ${usd2.format(n)}`;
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

/** "$945": whole dollars, for exit doors and axis labels. */
export function formatUsdWhole(n: number): string {
  if (n > 0 && n < 0.5) return "<$1";
  return minus(usd0.format(n));
}

const usdSig = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 2 });

/**
 * A dollar amount inside a sentence: "$24,816", "$12.50", "$0.0000008". The engine's "What we see" lines, the Watch
 * alerts and the landing's example alert all write amounts this way.
 */
export function usdWords(v: number): string {
  if (!Number.isFinite(v)) return "an unknown amount";
  const a = Math.abs(v);
  const s = a >= 1000 ? usd0.format(a) : a >= 1 ? usd2.format(a) : a === 0 ? "$0" : usdSig.format(a);
  return v < 0 ? `${MINUS}${s}` : s;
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

/** "72%" (whole) or "92.8%" (one decimal). */
export function formatPct(n: number, digits = 0): string {
  return `${minus(n.toFixed(digits))}%`;
}

/**
 * A share of the screen price as a whole number, rounded DOWN so a token just under the 95% line never reads as 95%
 * (94.7 -> "94%"). The gauge and the share card use the same rule.
 */
export function pctRealWhole(n: number): number {
  return Math.max(0, Math.floor(n + 1e-9));
}

/**
 * How much of the money comes back on Check, to a tenth and rounded DOWN (99.86 -> "99.8%"), so it never reads more
 * than came back. The result table and the "What we see" sentence both use it.
 */
export function formatComesBackPct(n: number): string {
  return `${(Math.max(0, Math.floor(n * 10 + 1e-9)) / 10).toFixed(1)}%`;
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

/** A raw u64 amount with decimals, grouped: ("5706974123456", 6) -> "5,706,974.12" (max 2 decimals, trimmed). */
export function formatRawAmount(raw: string, decimals: number, maxFraction = 2): string {
  const v = BigInt(raw);
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  const frac = v % base;
  const wholeStr = whole.toLocaleString("en-US");
  if (decimals === 0 || maxFraction === 0) return wholeStr;
  const fracStr = frac.toString().padStart(decimals, "0").slice(0, maxFraction).replace(/0+$/, "");
  return fracStr ? `${wholeStr}.${fracStr}` : wholeStr;
}

/** A raw amount as a JS number for display maths only (never for sums that need to be exact). */
function approxAmount(raw: string, decimals: number): number {
  return Number(BigInt(raw)) / 10 ** decimals;
}

/**
 * A balance for tables: whole numbers from 1,000 up ("5,706,974"), two decimals from 1 ("2.8"), and four significant
 * digits below 1 ("0.1532"). Exact digits come from BigInt.
 */
export function formatTokenAmount(raw: string, decimals: number): string {
  const n = approxAmount(raw, decimals);
  if (n >= 1000) return formatRawAmount(raw, decimals, 0);
  if (n >= 1) return formatRawAmount(raw, decimals, 2);
  if (n === 0) return "0";
  const digits = Math.min(decimals, Math.max(2, -Math.floor(Math.log10(n)) + 3));
  return formatRawAmount(raw, decimals, digits);
}

/** A balance for phone rows: "138M", "3.0M", "28K", "2.8", "0.15". */
export function formatTokenAmountShort(raw: string, decimals: number): string {
  const n = approxAmount(raw, decimals);
  if (n < 1000) return formatTokenAmount(raw, decimals);
  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "K"],
  ];
  for (const [size, unit] of units) {
    if (n >= size) {
      const v = n / size;
      return `${v < 9.95 ? v.toFixed(1) : int.format(Math.round(v))}${unit}`;
    }
  }
  return int.format(n);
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

// ---------------------------------------------------------------- time (always UTC, always written out)

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "14:02". */
export function formatClockUtc(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "2 Dec". */
export function formatDayMonthUtc(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "2 Dec 2026". */
export function formatDateUtc(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "2 Dec 2026, 14:02 UTC". */
export function formatUtc(iso: string): string {
  return `${formatDateUtc(iso)}, ${formatClockUtc(iso)} UTC`;
}

/** "2 Dec 2026, 14:01 to 14:04 UTC" (one day) or a full range across days. */
export function formatUtcRange(from: string, to: string): string {
  if (formatDateUtc(from) === formatDateUtc(to)) {
    const a = formatClockUtc(from);
    const b = formatClockUtc(to);
    return a === b ? formatUtc(from) : `${formatDateUtc(from)}, ${a} to ${b} UTC`;
  }
  return `${formatUtc(from)} to ${formatUtc(to)}`;
}

/** "12s ago", "3 min ago", "2 h ago", "3 days ago". */
export function formatAgo(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 90) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** Hours as words for a tile: "16 hours", "1 hour", "3 days". */
export function formatHours(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} ${Math.round(h) === 1 ? "hour" : "hours"}`;
  return `${Math.round(h / 24)} days`;
}
