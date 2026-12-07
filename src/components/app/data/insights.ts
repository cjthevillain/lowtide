/**
 * The wallet's "Where the gap comes from" rows and "What we see" sentences, read from the report the engine sent. No
 * new facts: these only pick, add up and word what the report already holds (each row's on-screen value, sell value,
 * status, 24h change, cross-check and biggest pool). Every sentence follows the design's templates exactly; none
 * of them gives advice.
 */
import {
  CROSS_CHECK_PROBE_USD,
  GAP_LABEL,
  GAP_OWN_ROWS,
  gapGroups,
  type Holding,
  IDLE_NOBODY_BELOW_USD,
  idlePoolWords,
  lossOf,
  NOT_TRADABLE_WORDS,
  poolMoneyForSale,
  STATUS_LABEL,
  type StatusPill,
  type WalletReport,
  wholeShares,
} from "@/contracts/client";
import { formatUsd, formatUsdCompact, pctRealWhole } from "@/lib/format";
import { listRows, toneOf, type Tone } from "./report";

// ---------------------------------------------------------------- shared rounding

// The rounding and the rows' numbers live in contracts/gap-shares.ts: the engine reads the same top row for the share card.
export { GAP_OWN_ROWS, lossOf, wholeShares };

/** % real of one row as shown everywhere: rounded down, "≈100" when the quote beat the screen price. */
export function pctRealText(h: Holding): string | null {
  const p = h.pctReal;
  if (p.value === null) return null;
  return p.priceLag ? "≈100%" : `${pctRealWhole(p.value)}%`;
}

// ---------------------------------------------------------------- where the gap comes from

/** The status in words for the gap rows: the row's own status, as Holdings says it (Dead stays Dead). */
export function statusWords(s: StatusPill): string {
  if (s === "no_buyers") return GAP_LABEL.noBuyers;
  if (s === "price_slips") return GAP_LABEL.priceSlips;
  if (s === "sells_in_full") return "Sells in full";
  return STATUS_LABEL[s];
}

/** The bar colour of a gap row: down for no buyers or dead, warn for slips, up for sells in full. */
export function gapTone(s: StatusPill): Tone {
  if (s === "no_buyers" || s === "dead") return "down";
  return toneOf(s);
}

/** The sale kinds the merged row counts, in its words. Not tradable is No buyers already (its status). */
const GROUP_KIND: Partial<Record<StatusPill, string>> = {
  sells_in_full: "sell in full",
  price_slips: "price slips",
  no_buyers: "no buyers",
  dead: "dead",
};
/** The kinds where nothing sells: the merged row always counts these, unless one of them is the majority. */
const NO_SALE: StatusPill[] = ["no_buyers", "dead"];

/**
 * The second line and the bar colour of the merged row, from its mix of statuses, never from its worst one:
 *  - all the same status: that status's words ("Sell in full, small slips" when every token sells in full);
 *  - mixed: "Mostly {majority}", or "Mixed" when no status has the most on its own, then each other kind where nothing
 *    sells with its count: "Mostly sell in full · 1 no buyers · 1 dead";
 *  - the bar takes the majority's tone (none for "Mixed": neutral).
 */
export function groupWords(tokens: Holding[]): { reason: string; tone: Tone } {
  const first = tokens[0]!.status;
  if (tokens.every((h) => h.status === "sells_in_full"))
    return { reason: "Sell in full, small slips", tone: gapTone("sells_in_full") };
  if (tokens.every((h) => statusWords(h.status) === statusWords(first)))
    return { reason: statusWords(first), tone: gapTone(first) };
  const counts = new Map<StatusPill, number>();
  for (const h of tokens) if (GROUP_KIND[h.status]) counts.set(h.status, (counts.get(h.status) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  const leaders = [...counts].filter(([, n]) => n === most).map(([status]) => status);
  const majority = leaders.length === 1 ? leaders[0]! : null;
  const others = NO_SALE.filter((status) => status !== majority && counts.get(status))
    .map((status) => ` · ${counts.get(status)} ${GROUP_KIND[status]}`)
    .join("");
  return {
    reason: `${majority ? `Mostly ${GROUP_KIND[majority]}` : "Mixed"}${others}`,
    tone: majority ? gapTone(majority) : "neutral",
  };
}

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

/**
 * The gap by token: the rows in the totals, biggest loss first (to the cent; equal amounts: bigger on screen first);
 * the top three get their own rows and the rest share one (a single leftover token keeps its own row), worded by its
 * mix (groupWords). Each row shows its net amount, and the rows add up to the summary's
 * gap (on screen minus if sold now) to the cent. `gapUsd` is that gap; `anyLoss` is false when no row loses money.
 */
export function gapRows(report: WalletReport): { rows: GapRow[]; gapUsd: number; anyLoss: boolean } {
  const { groups, cents, shares, targetCents, topCents } = gapGroups(report);
  const rows = groups.map((g, i): GapRow => {
    const merged = g.length > 1;
    const { reason, tone } = merged
      ? groupWords(g)
      : { reason: statusWords(g[0]!.status), tone: gapTone(g[0]!.status) };
    return {
      key: merged ? "rest" : g[0]!.token.mint,
      tokens: g,
      merged,
      name: g.map((h) => h.token.name).join(", "),
      reason,
      tone,
      lossUsd: cents[i]! / 100,
      kind: cents[i]! > 0 ? "loss" : cents[i]! < 0 ? "gain" : "zero",
      sharePct: shares[i]!,
      fillPct: cents[i]! > 0 && topCents > 0 ? (cents[i]! / topCents) * 100 : 0,
    };
  });
  return { rows, gapUsd: targetCents / 100, anyLoss: topCents > 0 };
}

// ---------------------------------------------------------------- what we see

export type SeeTone = "down" | "warn" | "up" | "neutral";
export type Sentence = { key: "biggest_gap" | "change_24h" | "cross_check"; tone: SeeTone; text: string };

/** "less than a cent", "$12.40", "$40.4K". */
function poolMoney(v: number): string {
  if (v < 0.01) return "less than a cent";
  return v >= 1000 ? formatUsdCompact(v) : formatUsd(v);
}

/** The same figure for a tile or a pool row: "$22.93", "$40.4K", "Under $0.01". */
export function poolFigure(v: number): string {
  return v >= 0.01 && v < 1000 ? formatUsd(v) : formatUsdCompact(v);
}

/** What a sale could reach in the row's biggest pool (poolMoneyForSale: never more than the token's liquidity). */
export function poolForSale(h: Holding): number | null {
  return poolMoneyForSale(h.biggestPoolReserveUsd?.value ?? null, h.liquidityUsd?.value ?? null);
}

/**
 * Why a token with no route sells for nothing, in one or two sentences (the wallet's "What we see" line, the token
 * page's status card):
 *  - Jupiter does not trade it: "Jupiter marks {name} as not tradable, so no sell quote came back.";
 *  - otherwise: "No sell route came back for {name}.";
 *  - then its biggest pool when it did not trade in 24 hours: "Its biggest pool holds $22.93, and nobody traded there
 *    in the last 24 hours." (or "only $0.42 traded there"), or else, for a route that found nothing: "Its biggest pool
 *    still holds $X." (a Dead token's: "holds").
 * The pool figure is poolForSale, the same number on every screen.
 */
export function noRouteWords(h: Holding): string {
  const name = h.token.name;
  const notTradable = h.quote.kind === "no_route" && h.quote.noRouteReason === "not_tradable";
  const pool = poolForSale(h);
  const first = notTradable ? NOT_TRADABLE_WORDS.sale(name) : `No sell route came back for ${name}.`;
  let second: string | null = null;
  if (pool !== null && h.biggestPoolIdle) {
    const volume = h.biggestPoolVolume24hUsd?.value ?? null;
    second = idlePoolWords(
      "biggest",
      poolMoney(pool),
      volume !== null && volume >= IDLE_NOBODY_BELOW_USD ? formatUsd(volume) : null,
    );
  } else if (pool !== null && !notTradable) {
    second = `Its biggest pool ${h.status === "dead" ? "holds" : "still holds"} ${poolMoney(pool)}.`;
  }
  return second ? `${first} ${second}` : first;
}

/** "A and B", "A". */
const andNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");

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
    return {
      key: "change_24h",
      tone: "neutral",
      text: "At screen prices, the tokens you hold are about where they were 24 hours ago.",
    };
  }
  const down = c.pct < 0;
  let text = `At screen prices, the tokens you hold are ${down ? "down" : "up"} ${x.toFixed(1)}% from 24 hours ago.`;
  // The one or two tokens that move it most (in the same direction), when together they make up at least half of it.
  const same = c.parts
    .filter((p) => (down ? p.move < 0 : p.move > 0))
    .sort((a, b) => Math.abs(b.move) - Math.abs(a.move));
  const sameTotal = same.reduce((a, p) => a + Math.abs(p.move), 0);
  const named = same.slice(0, 2);
  if (named.length && sameTotal > 0) {
    const y = Math.floor((named.reduce((a, p) => a + Math.abs(p.move), 0) / sameTotal) * 100 + 1e-9);
    if (y >= 50)
      text += ` ${andNames(named.map((p) => p.h.token.name))} ${named.length > 1 ? "make" : "makes"} up ${y}% of that ${down ? "drop" : "rise"}.`;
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
      out.push({ key: "biggest_gap", tone: "down", text: noRouteWords(top) });
    } else {
      const pct = pctRealText(top);
      if (pct)
        out.push({
          key: "biggest_gap",
          tone: "warn",
          text: `${top.token.name} is ${first.sharePct}% of the gap. Selling all of it gets ${pct} of the screen price.`,
        });
    }
  }
  const change = changeSentence(report);
  if (change) out.push(change);
  // The $1 test sale (the cross-check probe) of every other token in the totals.
  const others = listRows(report).filter(
    (h) =>
      h.inTotals &&
      h !== top &&
      (h.crossCheck.kind === "agree" || h.crossCheck.kind === "screen_above" || h.crossCheck.kind === "quote_above"),
  );
  if (others.length) {
    const off = others
      .map((h) => ({ h, diff: "diffPct" in h.crossCheck ? h.crossCheck.diffPct : 0 }))
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    const most = off[0]!;
    const n = Math.max(1, Math.ceil(Math.abs(most.diff) - 1e-9));
    const probe = `$${CROSS_CHECK_PROBE_USD}`;
    out.push(
      Math.abs(most.diff) > 5
        ? {
            key: "cross_check",
            tone: "warn",
            text: `A ${probe} test sale of ${most.h.token.name} lands ${n}% ${most.diff < 0 ? "under" : "above"} CoinGecko’s price.`,
          }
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

export type CountPill = {
  status: "sells_in_full" | "price_slips" | "no_buyers" | "dead" | "lookalike";
  n: number;
  text: string;
};

/** The count pills next to "Holdings": only statuses with at least one row. */
export function countPills(report: WalletReport): CountPill[] {
  const rows = listRows(report);
  const n = (s: StatusPill) => rows.filter((h) => h.status === s).length;
  const pills: CountPill[] = [
    { status: "sells_in_full", n: n("sells_in_full"), text: `${n("sells_in_full")} sell in full` },
    { status: "price_slips", n: n("price_slips"), text: `${n("price_slips")} price slips` },
    { status: "no_buyers", n: n("no_buyers"), text: `${n("no_buyers")} no buyers` },
    { status: "dead", n: n("dead"), text: `${n("dead")} dead` },
    {
      status: "lookalike",
      n: n("lookalike"),
      text: `${n("lookalike")} ${n("lookalike") === 1 ? "lookalike" : "lookalikes"}`,
    },
  ];
  return pills.filter((p) => p.n > 0);
}
