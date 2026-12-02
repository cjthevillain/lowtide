/**
 * Number and address formatting shared by the app and the landing. Unknown values print "Not available", never 0.
 * Raw token amounts stay BigInt until the last step.
 */
import { NOT_AVAILABLE } from "@/contracts/client";

const usd2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$1,343.89". Tiny non-zero values print as "<$0.01" so they never read as zero. */
export function formatUsd(n: number): string {
  if (n > 0 && n < 0.005) return "<$0.01";
  return usd2.format(n).replace("-", "−");
}

/** The hero value split for the dimmed decimals: { whole: "$8,605", decimals: ".58" }. */
export function splitUsd(n: number): { whole: string; decimals: string } {
  const s = formatUsd(n);
  const i = s.lastIndexOf(".");
  return i < 0 || s.startsWith("<") ? { whole: s, decimals: "" } : { whole: s.slice(0, i), decimals: s.slice(i) };
}

/** "72%" (whole) or "92.8%" (one decimal). */
export function formatPct(n: number, digits = 0): string {
  return `${n.toFixed(digits)}%`;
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

/** "7xKp…3fA2". */
export function shortAddress(a: string): string {
  return a.length <= 10 ? a : `${a.slice(0, 4)}…${a.slice(-4)}`;
}
