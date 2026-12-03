/**
 * The wallet's "Where the gap comes from" rows and "What we see" sentences, read from the report the engine sent. No
 * new facts: these only pick, add up and word what the report already holds (each row's on-screen value, sell value,
 * status, 24h change, cross-check and biggest pool). Every sentence follows the design's templates exactly; none
 * of them gives advice.
 */
import { CROSS_CHECK_PROBE_USD, GAP_LABEL, STATUS_LABEL, type Holding, type StatusPill, type WalletReport } from "@/contracts/client";
import { formatUsd, formatUsdCompact, pctRealWhole } from "@/lib/format";
import { listRows, toneOf, type Tone } from "./report";

// ---------------------------------------------------------------- shared rounding

/**
 * Whole-number shares of a total that add up to exactly 100: each share is rounded, a value above 0 never shows as
 * 0% (it gets 1), and whatever is left over (or too many) goes to the largest value. Values at or below 0 are left out
 * (share 0). Empty or all-zero input gives zeros.
 */
export function wholeShares(values: number[]): number[] {
  const total = values.reduce((a, v) => a + Math.max(0, v), 0);
  if (!(total > 0)) return values.map(() => 0);
  const shares = values.map((v) => (v > 0 ? Math.max(1, Math.round((v / total) * 100)) : 0));
  let largest = 0;
  values.forEach((v, i) => {
    if (v > values[largest]!) largest = i;
  });
  shares[largest] = shares[largest]! + (100 - shares.reduce((a, s) => a + s, 0));
  return shares;
}

/** % real of one row as shown everywhere: rounded down, "≈100" when the quote beat the screen price. */
export function pctRealText(h: Holding): string | null {
  const p = h.pctReal;
  if (p.value === null) return null;
  return p.priceLag ? "≈100%" : `${pctRealWhole(p.value)}%`;
}

// ---------------------------------------------------------------- where the gap comes from

/**
 * What a token loses if sold now: on screen minus if sold now. Below 0 when the sale beats the screen price (a gain);
 * 0 when either value is unknown (such a row is never in the gap rows).
 */
export function lossOf(h: Holding): number {
  const on = h.onScreenUsd.value;
  const sell = h.sellNowUsd.value;
  return on === null || sell === null ? 0 : on - sell;
}

/**
 * Amounts in whole cents that add up to `targetCents` exactly: each is rounded down, then the cents still missing go
 * to the amounts with the largest remainders (so every amount is within a cent of its exact value).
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

/** The status in words for the gap rows. */
export function statusWords(s: StatusPill): string {
  if (s === "no_buyers" || s === "dead") return GAP_LABEL.noBuyers;
  if (s === "price_slips") return GAP_LABEL.priceSlips;
  if (s === "sells_in_full") return "Sells in full";
  return STATUS_LABEL[s];
}

/** The bar colour of a gap row: down for no buyers or dead, warn for slips, up for sells in full. */
export function gapTone(s: StatusPill): Tone {
  if (s === "no_buyers" || s === "dead") return "down";
  return toneOf(s);
}

const TONE_RANK: Record<Tone, number> = { up: 0, neutral: 1, warn: 2, down: 3 };
const worst = (rows: Holding[]): Holding => rows.reduce((w, h) => (TONE_RANK[gapTone(h.status)] > TONE_RANK[gapTone(w.status)] ? h : w));

/** A row loses money, gains (sells above the screen price) or comes to $0.00. */
export type GapKind = "loss" | "gain" | "zero";

export type GapRow = {
  key: string;
  /** The tokens of this row: one, or several for the merged row. */
  tokens: Holding[];
  merged: boolean;
  name: string;
  reason: string;
  tone: Tone;
  /** The row's net loss to the cent (gains and losses of its tokens together); below 0 for a gain. */
  lossUsd: number;
  kind: GapKind;
  /** Whole-number share of what the losing rows lose (they add up to 100); null for a row that gains or is $0.00. */
  sharePct: number | null;
  /** The bar's fill: this row's loss against the largest losing row's (the top row fills it); 0 (no fill) otherwise. */
  fillPct: number;
};

/** At most this many tokens get a row of their own; the rest share one row ("+3 SOL, Bonk, Jupiter"). */
export const GAP_OWN_ROWS = 3;

/** Whole cents of a dollar amount, rounded as the money formatters print it. */
const centsOf = (n: number) => Math.sign(n) * Math.round(Number(Math.abs(n).toFixed(2)) * 100);

/**
 * The gap by token: the rows in the totals, biggest loss first (to the cent; equal amounts: bigger on screen first);
 * the top three get their own rows and the rest share one (a single leftover token keeps its own row). Each row shows its net amount, and the rows add up to the summary's
 * gap (on screen minus if sold now) to the cent. `gapUsd` is that gap; `anyLoss` is false when no row loses money.
 */
export function gapRows(report: WalletReport): { rows: GapRow[]; gapUsd: number; anyLoss: boolean } {
  const held = report.holdings
    .filter((h) => h.inTotals && h.onScreenUsd.value !== null && h.sellNowUsd.value !== null)
    .map((h, i) => ({ h, i, loss: centsOf(lossOf(h)) }))
    .sort((a, b) => b.loss - a.loss || (b.h.onScreenUsd.value ?? 0) - (a.h.onScreenUsd.value ?? 0) || a.i - b.i)
    .map((x) => x.h);
  const exact = held.reduce((a, h) => a + lossOf(h), 0);
  // The summary card prints the report's gap; the rows add up to that figure (it is the same sum, give or take float noise).
  const summary = report.totals.gap.totalUsd.value;
  const target = centsOf(summary !== null && Math.abs(summary - exact) < 0.01 ? summary : exact);
  const own = held.length <= GAP_OWN_ROWS + 1 ? held : held.slice(0, GAP_OWN_ROWS);
  const rest = held.slice(own.length);
  const groups: Holding[][] = [...own.map((h) => [h]), ...(rest.length ? [rest] : [])];
  const cents = centsAddingUpTo(
    groups.map((g) => g.reduce((a, h) => a + lossOf(h), 0)),
    target,
  );
  const lost = cents.map((c) => Math.max(0, c));
  const shares = wholeShares(lost);
  const top = Math.max(0, ...lost);
  const rows = groups.map((g, i): GapRow => {
    const merged = g.length > 1;
    const w = worst(g);
    const allSame = g.every((h) => statusWords(h.status) === statusWords(g[0]!.status));
    const reason = !merged
      ? statusWords(g[0]!.status)
      : g.every((h) => h.status === "sells_in_full")
        ? "Sell in full, small slips"
        : allSame
          ? statusWords(g[0]!.status)
          : statusWords(w.status);
    return {
      key: merged ? "rest" : g[0]!.token.mint,
      tokens: g,
      merged,
      name: g.map((h) => h.token.name).join(", "),
      reason,
      tone: gapTone(w.status),
      lossUsd: cents[i]! / 100,
      kind: cents[i]! > 0 ? "loss" : cents[i]! < 0 ? "gain" : "zero",
      sharePct: cents[i]! > 0 ? shares[i]! : null,
      fillPct: cents[i]! > 0 && top > 0 ? (cents[i]! / top) * 100 : 0,
    };
  });
  return { rows, gapUsd: target / 100, anyLoss: top > 0 };
}

// ---------------------------------------------------------------- what we see

export type SeeTone = "down" | "warn" | "up" | "neutral";
export type Sentence = { key: "biggest_gap" | "change_24h" | "cross_check"; tone: SeeTone; text: string };

/** "less than a cent", "$12.40", "$40.4K". */
function poolMoney(v: number): string {
  if (v < 0.01) return "less than a cent";
  return v >= 1000 ? formatUsdCompact(v) : formatUsd(v);
}

/** "A and B", "A". */
const andNames = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

/**
 * The 24h move of the tokens' on-screen value, from each row's 24h change (same amounts assumed). Only rows in the
 * totals with a known change count; when the rows left out hold more than 10% of the on-screen value, there is no
 * figure.
 */
export function change24h(report: WalletReport): { pct: number; parts: { h: Holding; move: number }[] } | null {
  const parts: { h: Holding; move: number; before: number }[] = [];
  let screen = 0;
  let missing = 0;
  for (const h of report.holdings) {
    const now = h.onScreenUsd.value;
    if (!h.inTotals || now === null) continue;
    screen += now;
    const c = h.change24hPct.value;
    if (c === null || !(1 + c / 100 > 0)) {
      missing += now;
      continue;
    }
    const before = now / (1 + c / 100);
    parts.push({ h, move: now - before, before });
  }
  if (!parts.length || (screen > 0 && missing / screen > 0.1)) return null;
  const before = parts.reduce((a, p) => a + p.before, 0);
  if (!(before > 0)) return null;
  const move = parts.reduce((a, p) => a + p.move, 0);
  return { pct: (move / before) * 100, parts: parts.map(({ h, move: m }) => ({ h, move: m })) };
}

function changeSentence(report: WalletReport): Sentence | null {
  const c = change24h(report);
  if (!c) return null;
  const x = Math.abs(c.pct);
  if (x < 0.1 || Number(x.toFixed(1)) === 0) {
    return { key: "change_24h", tone: "neutral", text: "At screen prices, the tokens you hold are about where they were 24 hours ago." };
  }
  const down = c.pct < 0;
  let text = `At screen prices, the tokens you hold are ${down ? "down" : "up"} ${x.toFixed(1)}% from 24 hours ago.`;
  // The one or two tokens that move it most (in the same direction), when together they make up at least half of it.
  const same = c.parts.filter((p) => (down ? p.move < 0 : p.move > 0)).sort((a, b) => Math.abs(b.move) - Math.abs(a.move));
  const sameTotal = same.reduce((a, p) => a + Math.abs(p.move), 0);
  const named = same.slice(0, 2);
  if (named.length && sameTotal > 0) {
    const y = Math.floor((named.reduce((a, p) => a + Math.abs(p.move), 0) / sameTotal) * 100 + 1e-9);
    if (y >= 50) text += ` ${andNames(named.map((p) => p.h.token.name))} ${named.length > 1 ? "make" : "makes"} up ${y}% of that ${down ? "drop" : "rise"}.`;
  }
  return { key: "change_24h", tone: down ? "warn" : "up", text };
}

/**
 * Up to three sentences: the token with the biggest gap, the 24h change on screen, and the $1 test sale of the
 * other tokens. A sentence whose facts are missing is left out.
 */
export function whatWeSee(report: WalletReport): Sentence[] {
  const out: Sentence[] = [];
  const { rows } = gapRows(report);
  const first = rows[0] && !rows[0].merged && rows[0].sharePct !== null ? rows[0] : null;
  const top = first?.tokens[0] ?? null;
  if (first && top) {
    if (top.status === "no_buyers" || top.status === "dead") {
      const pool = top.biggestPoolReserveUsd?.value ?? null;
      out.push({
        key: "biggest_gap",
        tone: "down",
        text: `No sell route came back for ${top.token.name}.${pool !== null ? ` Its biggest pool holds ${poolMoney(pool)}.` : ""}`,
      });
    } else {
      const pct = pctRealText(top);
      if (pct) out.push({ key: "biggest_gap", tone: "warn", text: `${top.token.name} is ${first.sharePct}% of the gap. Selling all of it gets ${pct} of the screen price.` });
    }
  }
  const change = changeSentence(report);
  if (change) out.push(change);
  // The $1 test sale (the cross-check probe) of every other token in the totals.
  const others = listRows(report).filter((h) => h.inTotals && h !== top && (h.crossCheck.kind === "agree" || h.crossCheck.kind === "screen_above" || h.crossCheck.kind === "quote_above"));
  if (others.length) {
    const off = others
      .map((h) => ({ h, diff: "diffPct" in h.crossCheck ? h.crossCheck.diffPct : 0 }))
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    const most = off[0]!;
    const n = Math.max(1, Math.ceil(Math.abs(most.diff) - 1e-9));
    const probe = `$${CROSS_CHECK_PROBE_USD}`;
    out.push(
      Math.abs(most.diff) > 5
        ? { key: "cross_check", tone: "warn", text: `A ${probe} test sale of ${most.h.token.name} lands ${n}% ${most.diff < 0 ? "under" : "above"} CoinGecko’s price.` }
        : {
            key: "cross_check",
            tone: "neutral",
            text: `A ${probe} test sale of each other token lands within ${n}% of CoinGecko’s price. Their gap comes from selling the whole amount.`,
          },
    );
  }
  return out;
}

// ---------------------------------------------------------------- holdings head

export type CountPill = { status: "sells_in_full" | "price_slips" | "no_buyers" | "dead" | "lookalike"; n: number; text: string };

/** The count pills next to "Holdings": only statuses with at least one row. */
export function countPills(report: WalletReport): CountPill[] {
  const rows = listRows(report);
  const n = (s: StatusPill) => rows.filter((h) => h.status === s).length;
  const pills: CountPill[] = [
    { status: "sells_in_full", n: n("sells_in_full"), text: `${n("sells_in_full")} sell in full` },
    { status: "price_slips", n: n("price_slips"), text: `${n("price_slips")} price slips` },
    { status: "no_buyers", n: n("no_buyers"), text: `${n("no_buyers")} no buyers` },
    { status: "dead", n: n("dead"), text: `${n("dead")} dead` },
    { status: "lookalike", n: n("lookalike"), text: `${n("lookalike")} ${n("lookalike") === 1 ? "lookalike" : "lookalikes"}` },
  ];
  return pills.filter((p) => p.n > 0);
}
