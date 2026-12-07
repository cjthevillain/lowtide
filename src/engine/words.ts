/** Small number formats for the plain-English "What we see" lines the engine writes. */
import { formatHours, usdWords } from "@/contracts/format";

/** A sale size: whole dollars read as "$1" or "$50" (not "$1.00"); anything else as usdWords. */
export function saleSizeWords(v: number): string {
  const whole = Math.round(v);
  return whole >= 1 && Math.abs(v - whole) < 0.005 ? `$${whole.toLocaleString("en-US")}` : usdWords(v);
}

/** 2.69% · 23% · 0.5% · 99.8% (never rounds up to 100% when it is under 100) */
export function pctWords(v: number): string {
  const a = Math.abs(v);
  if (a >= 99 && a < 100) return `${Math.floor(a * 10) / 10}%`;
  return `${Number(a.toFixed(a >= 10 ? 0 : 2))}%`;
}

/**
 * A 24-hour price change as the token picker shows it, to one decimal and without its sign: 0.08 -> "0.1%",
 * 15.06 -> "15.1%", 1234.5 -> "1,234.5%". Null when it rounds to 0.0%, which reads as no change.
 */
export function changeWords(v: number): string | null {
  const s = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return s === "0.0" ? null : `${s}%`;
}

/**
 * % real in words: always a whole number rounded DOWN, like every % real on screen (91.6 -> "91%"), so a sentence
 * and its pill never disagree. Capped at 100.
 */
export function pctRealWords(v: number): string {
  return `${Math.max(0, Math.floor(Math.min(v, 100) + 1e-9))}%`;
}

/**
 * How much higher one price is than another, from "% above": "43% higher than" under ten times, else
 * "17,538 times" (a percentage that large is hard to read).
 */
export function higherWords(abovePct: number): string {
  const ratio = 1 + abovePct / 100;
  return ratio >= 10 ? `${Math.round(ratio).toLocaleString("en-US")} times` : `${pctWords(abovePct)} higher than`;
}

/** As higherWords, for "more than": "20% more than" or "12 times". */
export function moreWords(abovePct: number): string {
  const ratio = 1 + abovePct / 100;
  return ratio >= 10 ? `${Math.round(ratio).toLocaleString("en-US")} times` : `${pctWords(abovePct)} more than`;
}

/**
 * 16 hours ago · 3 days ago. The same rounding as the Pool age tile (formatHours), so a sentence and its tile read the
 * same when they are given the same hours (the token page gives both poolAgeHours).
 */
export function ageWords(hours: number): string {
  return `${formatHours(hours)} ago`;
}

/**
 * A pool's age in hours, unrounded: the one value the Pool age tile, its flag and its sentence all use. Only
 * formatHours rounds it, once, so 39.46 hours reads "39 hours" in both places (rounding to the tenth first gave 40).
 */
export function poolAgeHours(createdAt: string | null | undefined, now: number): number | null {
  if (!createdAt) return null;
  const hours = (now - Date.parse(createdAt)) / 3_600_000;
  return Number.isFinite(hours) && hours >= 0 ? hours : null;
}

// Control characters (C0 and DEL) in a token's name or symbol become spaces.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]+/g;

/** One-line, trimmed, at most `max` characters: for token names and symbols that reach the UI. */
export function cleanLabel(s: string | null | undefined, max = 80): string | null {
  if (!s) return null;
  const t = s.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
}
