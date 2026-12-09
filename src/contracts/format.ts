/**
 * The words and numbers the server writes into sentences and the UI shows: dollars, shares, token amounts and UTC
 * times. No zod and no browser APIs, so the engine, the server and the browser (through "@/contracts/client") share one
 * copy. Every minus sign is U+2212; raw token amounts stay BigInt until the last step.
 */

/** The minus sign used everywhere numbers are shown (U+2212, not a hyphen). */
export const MINUS = "−";

// signDisplay "negative": a value that rounds to zero prints as "$0.00", never "−$0.00".
const usd2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "negative",
});
const usd0 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
  signDisplay: "negative",
});
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const minus = (s: string) => s.replace("-", MINUS);

/** "$1,343.89". Tiny non-zero values print as "<$0.01" so they never read as zero. */
export function formatUsd(n: number): string {
  if (n > 0 && n < 0.005) return "<$0.01";
  return minus(usd2.format(n));
}

/** "$945": whole dollars, for exit doors and axis labels. */
export function formatUsdWhole(n: number): string {
  if (n > 0 && n < 0.5) return "<$1";
  return minus(usd0.format(n));
}

const usdSig = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumSignificantDigits: 2 });

/**
 * Money in a pool inside a sentence: "under $0.01" below a cent (the tiles say "Under $0.01"), else as usdWords, so
 * one pool never reads three ways.
 */
export function poolUsdWords(v: number): string {
  return v > 0 && v < 0.01 ? "under $0.01" : usdWords(v);
}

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

/**
 * A percentage as a whole number, rounded DOWN so it never reads more than it is (94.7 -> 94, 99.96 -> 99), and never
 * under 0. The 1e-9 nudge keeps a sum like 94.99999999999 that means 95 at 95.
 */
export function wholePctDown(n: number): number {
  return Math.max(0, Math.floor(n + 1e-9));
}

/**
 * % real as a whole number: rounded down, so a token just under the 95% line never reads as 95%, and at most 100,
 * where % real is capped.
 */
export function pctRealWhole(n: number): number {
  return Math.min(100, wholePctDown(n));
}

/**
 * % real as every screen, title, share card and Blink writes it, before its "%": "72", or "≈100" when the quote beat
 * the screen price (`about`, the report's priceLag; % real is then 100). Unknown stays null, so each place can say
 * so in its own words.
 */
export function pctRealLabel(pct: number, about?: boolean): string;
export function pctRealLabel(pct: number | null, about?: boolean): string | null;
export function pctRealLabel(pct: number | null, about = false): string | null {
  return pct === null ? null : `${about ? "≈" : ""}${pctRealWhole(pct)}`;
}

/**
 * How much of the money comes back on Check, to a tenth and rounded DOWN (99.86 -> "99.8%"), so it never reads more
 * than came back. The result table and the "What we see" sentence both use it.
 */
export function formatComesBackPct(n: number): string {
  return `${(Math.max(0, Math.floor(n * 10 + 1e-9)) / 10).toFixed(1)}%`;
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
  if (m < 90) return `${m}\u00a0min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h}\u00a0h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** Hours as words for a tile: "16 hours", "1 hour", "3 days". */
export function formatHours(h: number): string {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} ${Math.round(h) === 1 ? "hour" : "hours"}`;
  return `${Math.round(h / 24)} days`;
}
