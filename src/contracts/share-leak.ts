/**
 * The biggest leak on a share card: "TED is 90% of the missing 25%." and its status pill. Percentages and at most
 * one public token symbol: no amounts, no address, no balances.
 *
 * The engine decides whether a report has one (leakFactsOf), the link carries it signed (the server checks the
 * signature), and the card, the share page and the Blink word it from here. Browser-safe: no zod, no crypto.
 */
import { pctRealWhole } from "./format";
import type { StatusPill } from "./wallet-report";

/** The top gap row must be at least this share of the gap. */
export const SHARE_LEAK_MIN_GAP_PCT = 40;
/** The shown % real must be at most this: a 98% wallet has no leak worth naming. */
export const SHARE_LEAK_MAX_PCT_REAL = 95;
/** A symbol the card fonts can draw, and nothing that reads as a link or markup: 1 to 12 plain characters. */
export const SHARE_SYMBOL_PATTERN = /^[A-Za-z0-9 .$_-]{1,12}$/;
/** The link's signature: the first 16 hex characters of an HMAC-SHA256. */
export const SHARE_SIG_PATTERN = /^[0-9a-f]{16}$/;

/** The statuses a leak may name. Never "Sells in full" (no leak) or "Lookalike" (its symbol would mislead). */
export const LEAK_STATUSES = ["dead", "no_buyers", "price_slips"] as const;
export type LeakStatus = (typeof LEAK_STATUSES)[number];

/** Each status as one letter in the link. */
export const LEAK_STATUS_CODE: Record<LeakStatus, string> = { dead: "d", no_buyers: "n", price_slips: "s" };

/** The leak's facts: the symbol (null: "One token"), its share of the gap, its status and its own % real. */
export type LeakFacts = {
  symbol: string | null;
  gapSharePct: number;
  status: LeakStatus;
  tokenPctReal: number;
};
/** The leak as a link carries it: the facts and their signature. */
export type SignedLeak = LeakFacts & { sig: string };

/** The symbol as the card shows it: trimmed, when it passes SHARE_SYMBOL_PATTERN; else null ("One token"). */
export function shareSymbol(raw: string | null | undefined): string | null {
  const s = raw?.trim() ?? "";
  return SHARE_SYMBOL_PATTERN.test(s) ? s : null;
}

const isLeakStatus = (s: string): s is LeakStatus => (LEAK_STATUSES as readonly string[]).includes(s);
const whole = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;

/** The top row of "Where the gap comes from", as the leak rule reads it. */
export type LeakCandidate = {
  merged: boolean;
  /** Its whole share of the gap; null for a row that gains or comes to $0.00. */
  sharePct: number | null;
  status: StatusPill;
  symbol: string | null;
  /** The token's % real, unrounded; null when unknown. */
  tokenPctReal: number | null;
};

/**
 * The leak rule. A report has a leak when % real is known with no price lag and shows 95 or less, and the top gap row
 * is one token (not merged) that is 40% or more of the gap and is dead, has no buyers, or slips. `pctReal` is the
 * share payload's whole % real (rounded down).
 */
export function leakFactsOf(o: { pctReal: number; priceLag: boolean; top: LeakCandidate | null }): LeakFacts | null {
  const t = o.top;
  if (o.priceLag || o.pctReal > SHARE_LEAK_MAX_PCT_REAL || !t || t.merged) return null;
  if (t.sharePct === null || t.sharePct < SHARE_LEAK_MIN_GAP_PCT || !isLeakStatus(t.status)) return null;
  if (t.tokenPctReal === null || !Number.isFinite(t.tokenPctReal)) return null;
  return {
    symbol: shareSymbol(t.symbol),
    gapSharePct: t.sharePct,
    status: t.status,
    tokenPctReal: pctRealWhole(t.tokenPctReal),
  };
}

/** True when the leak fits every rule for a card at `pct` (and not "≈100"). The link check uses it before the HMAC. */
export function leakFits(pct: number, about: boolean, l: LeakFacts): boolean {
  return (
    !about &&
    whole(pct, 0, SHARE_LEAK_MAX_PCT_REAL) &&
    whole(l.gapSharePct, SHARE_LEAK_MIN_GAP_PCT, 100) &&
    whole(l.tokenPctReal, 0, 100) &&
    isLeakStatus(l.status) &&
    (l.symbol === null || SHARE_SYMBOL_PATTERN.test(l.symbol))
  );
}

/** What the signature covers: "{pct}|{example}|{about}|{t}|{g}|{k}|{r}", with "" for a nameless symbol. */
export function leakSigningText(f: { pct: number; example: boolean; about: boolean }, l: LeakFacts): string {
  const bit = (b: boolean) => (b ? "1" : "0");
  return [
    f.pct,
    bit(f.example),
    bit(f.about),
    l.symbol ?? "",
    l.gapSharePct,
    LEAK_STATUS_CODE[l.status],
    l.tokenPctReal,
  ].join("|");
}

/** The leak's words: who ("TED", or null for "One token"), the rest, and the whole sentence. */
export function leakWords(l: LeakFacts, pct: number): { who: string | null; rest: string; sentence: string } {
  const rest = `is ${l.gapSharePct}% of the missing ${100 - pct}%.`;
  return { who: l.symbol, rest, sentence: `${l.symbol ?? "One token"} ${rest}` };
}

/** The app's own pill for the leak: "0% · Dead", "0% · No buyers", "12% · Price slips". */
export function leakPill(l: LeakFacts): { text: string; tone: "down" | "warn" } {
  const word = { dead: "Dead", no_buyers: "No buyers", price_slips: "Price slips" }[l.status];
  return { text: `${l.tokenPctReal}% · ${word}`, tone: l.status === "price_slips" ? "warn" : "down" };
}

/** One query value as text. A router may have read a value as JSON ("1000" as a number): it reads back as text. */
const one = (v: unknown): string | null => {
  const s =
    typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" || v === null ? String(v) : undefined;
  if (s === undefined || s.length > 40) return null;
  // A value written back JSON-quoted ("%22TED%22") reads as the value itself.
  return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s;
};
const int = (s: string | null) => (s !== null && /^(?:100|[1-9]?[0-9])$/.test(s) ? Number(s) : null);

/**
 * A leak from a share link's query (t, g, k, r, s), checked for form and for every rule at `pct`; the signature is
 * the server's to check. Anything missing, out of range or malformed gives null: the plain card.
 */
export function parseShareLeak(
  f: { pct: number; example: boolean; about: boolean },
  q: Record<string, unknown>,
): SignedLeak | null {
  const sig = one(q.s);
  if (sig === null || !SHARE_SIG_PATTERN.test(sig)) return null;
  const t = q.t === undefined ? "" : one(q.t);
  const g = int(one(q.g));
  const r = int(one(q.r));
  const k = one(q.k);
  const status = LEAK_STATUSES.find((s) => LEAK_STATUS_CODE[s] === k);
  if (t === null || g === null || r === null || !status) return null;
  if (t !== "" && t !== t.trim()) return null;
  const leak: LeakFacts = { symbol: t === "" ? null : t, gapSharePct: g, status, tokenPctReal: r };
  return leakFits(f.pct, f.about, leak) ? { ...leak, sig } : null;
}

/** The leak's part of a link: "t=TED&g=90&k=d&r=0&s=…" (no t when nameless). */
export function leakQuery(l: SignedLeak): string {
  return [
    l.symbol === null ? null : `t=${encodeURIComponent(l.symbol)}`,
    `g=${l.gapSharePct}`,
    `k=${LEAK_STATUS_CODE[l.status]}`,
    `r=${l.tokenPctReal}`,
    `s=${l.sig}`,
  ]
    .filter(Boolean)
    .join("&");
}
