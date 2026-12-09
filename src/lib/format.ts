/**
 * Screen formatting for the app and the landing: money that adds up on screen, compact tiles, prices and signs.
 * Unknown values print "Not available", never 0. The words the server writes too (dollars in sentences, token amounts,
 * UTC times) and the money that adds up on screen live in contracts and are re-exported here, so UI code imports every
 * format from one place.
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
  pctRealLabel,
  pctRealWhole,
  wholePctDown,
  usdWords,
  toCents,
  centsAddingUpTo,
  shownGap,
  moneyShown,
  rowCents,
  type MoneyShown,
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

const plain = new Map<string, Intl.NumberFormat>();

/**
 * A plain number, grouped, with up to `maxDigits` decimals (and at least `minDigits`) and a U+2212 minus, none on a
 * value that rounds to zero: 300000 -> "300,000", 0.5 -> "0.5", -1.25 -> "−1.25". Counts, shares in sentences and the
 * amount being typed.
 */
export function formatNumber(n: number, maxDigits = 0, minDigits = 0): string {
  const key = `${minDigits}-${maxDigits}`;
  let f = plain.get(key);
  if (!f) {
    f = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: minDigits,
      maximumFractionDigits: maxDigits,
      signDisplay: "negative",
    });
    plain.set(key, f);
  }
  return f.format(n).replace("-", MINUS);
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
