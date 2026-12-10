/**
 * The wallet's "Where the gap comes from" rows and "What we see" sentences, read from the report the engine sent. No
 * new facts: these only pick, group, round for display and word what the report already holds (each row's loss and
 * status, the engine's insights, the cross-check and the biggest pool). Every sentence follows the design's templates
 * exactly; none of them gives advice.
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
  type Insight,
  type Reason,
  type StatusPill,
  type WalletReport,
  wholeShares,
} from "@/contracts/client";
import { formatUsd, formatUsdCompact, pctRealLabel } from "@/lib/format";
import { listRows, type Tone } from "./report";

// ---------------------------------------------------------------- shared rounding

// The rounding and the rows' numbers live in contracts/gap-shares.ts: the engine reads the same top row for the share card.
export { GAP_OWN_ROWS, lossOf, wholeShares };

/** % real of one row as shown everywhere: rounded down, "≈100" when the quote beat the screen price. */
export function pctRealText(h: Holding): string | null {
  const p = h.pctReal;
  return p.value === null ? null : `${pctRealLabel(p.value, p.priceLag)}%`;
}

// ---------------------------------------------------------------- where the gap comes from

/** The status in words for the gap rows: the row's own status, as Holdings says it (Dead stays Dead). */
export function statusWords(s: StatusPill): string {
  if (s === "no_buyers") return GAP_LABEL.noBuyers;
  if (s === "price_slips") return GAP_LABEL.priceSlips;
  if (s === "sells_in_full") return "Sells in full";
  return STATUS_LABEL[s];
}

/**
 * The bar colour of a gap row, by the kind of loss as the hero splits it: down where nothing sells (no buyers, dead),
 * warn where a quote came back and the loss is slippage (price slips, sells in full, a lookalike). The pill keeps the
 * status's own colour.
 */
export function gapTone(s: StatusPill): Tone {
  return s === "no_buyers" || s === "dead" ? "down" : "warn";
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
 *  - all the same status: that status's words. When every token sells in full, the words follow the group's net
 *    (`lossCents`, loss positive): "Sell in full, small slips" for a net loss, "Sell in full, above screen price" for
 *    a net gain, and "Sell in full" when it nets under a cent either way ($0.00);
 *  - mixed: "Mostly {majority}", or "Mixed" when no status has the most on its own, then each other kind where nothing
 *    sells with its count: "Mostly sell in full · 1 no buyers · 1 dead";
 * The merged row's bar is neutral whatever its mix (gapRows): it holds several kinds of loss.
 */
export function groupWords(tokens: Holding[], lossCents: number): { reason: string } {
  const first = tokens[0]!.status;
  if (tokens.every((h) => h.status === "sells_in_full")) return { reason: sellsInFullWords(lossCents) };
  if (tokens.every((h) => statusWords(h.status) === statusWords(first))) return { reason: statusWords(first) };
  const counts = new Map<StatusPill, number>();
  for (const h of tokens) if (GROUP_KIND[h.status]) counts.set(h.status, (counts.get(h.status) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  const leaders = [...counts].filter(([, n]) => n === most).map(([status]) => status);
  const majority = leaders.length === 1 ? leaders[0]! : null;
  const others = NO_SALE.filter((status) => status !== majority && counts.get(status))
    .map((status) => ` · ${counts.get(status)} ${GROUP_KIND[status]}`)
    .join("");
  return { reason: `${majority ? `Mostly ${GROUP_KIND[majority]}` : "Mixed"}${others}` };
}

/** A group where every token sells in full, by its net in cents: a loss slips, a gain sells above, $0.00 sells in full. */
function sellsInFullWords(lossCents: number): string {
  if (lossCents >= 1) return "Sell in full, small slips";
  if (lossCents <= -1) return "Sell in full, above screen price";
  return "Sell in full";
}

/**
 * A token's name without a trailing " (X)" that only repeats its own symbol (ignoring case): "Marinade staked SOL
 * (mSOL)" is "Marinade staked SOL". Any other name stays as it is.
 */
export function plainName(h: Holding): string {
  const m = /^(.*\S) \(([^()]+)\)$/.exec(h.token.name);
  return m && m[2]!.toLowerCase() === h.token.symbol.toLowerCase() ? m[1]! : h.token.name;
}

/**
 * The gap row's title, in its 200 px column. One token: its name (plainName). A merged row of 2 or 3: their symbols in
 * row order ("mSOL, USDC"), as the share card names a token; joined names don't fit (279 px for two) and cut mid-word
 * into what reads like one odd token. 4 or more: "Other tokens", and its "+N" badge carries the count. Screen readers
 * hear the names (gapRowSpoken).
 */
export const OTHER_TOKENS = "Other tokens";
export const OTHER_TOKENS_FROM = 4;
export function gapRowName(tokens: Holding[]): string {
  if (tokens.length >= OTHER_TOKENS_FROM) return OTHER_TOKENS;
  if (tokens.length === 1) return plainName(tokens[0]!);
  return tokens.map((h) => h.token.symbol).join(", ");
}

/** What screen readers hear for a merged row of 2 or 3 tokens shown by symbol: their names ("USD Coin, Solana"). */
export function gapRowSpoken(tokens: Holding[]): string | null {
  return tokens.length > 1 && tokens.length < OTHER_TOKENS_FROM ? tokens.map((h) => h.token.name).join(", ") : null;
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
    const reason = merged ? groupWords(g, cents[i]!).reason : statusWords(g[0]!.status);
    const tone: Tone = merged ? "neutral" : gapTone(g[0]!.status);
    return {
      key: merged ? "rest" : g[0]!.token.mint,
      tokens: g,
      merged,
      name: gapRowName(g),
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
export type Sentence = {
  key: "biggest_gap" | "change_24h" | "lookalike" | "cross_check";
  tone: SeeTone;
  text: string;
};

/** The dot of an engine line: good is up, bad is down. */
const SEE_TONE: Record<Reason["tone"], SeeTone> = { good: "up", warn: "warn", bad: "down", neutral: "neutral" };

/** How many sentences the card holds: one cell each from 1280 px. */
export const SEE_MAX = 3;

/** "under $0.01", "$12.40", "$40.4K". */
function poolMoney(v: number): string {
  if (v < 0.01) return "under $0.01";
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
 *  - otherwise: "No buyer came back for {name}.";
 *  - then its biggest pool when it did not trade in 24 hours: "Its biggest pool has $22.93 to sell into, but nobody
 *    traded there in the last 24 hours." (or "only $0.42 traded there"), or else, when no buyer came back: "Its
 *    biggest pool still has $X to sell into." (a Dead token's: "has").
 * The pool figure is poolForSale, the same number on every screen.
 */
export function noRouteWords(h: Holding): string {
  const name = h.token.name;
  const notTradable = h.quote.kind === "no_route" && h.quote.noRouteReason === "not_tradable";
  const pool = poolForSale(h);
  const first = notTradable ? NOT_TRADABLE_WORDS.sale(name) : `No buyer came back for ${name}.`;
  let second: string | null = null;
  if (pool !== null && h.biggestPoolIdle) {
    const volume = h.biggestPoolVolume24hUsd?.value ?? null;
    second = idlePoolWords(
      "biggest",
      poolMoney(pool),
      volume !== null && volume >= IDLE_NOBODY_BELOW_USD ? formatUsd(volume) : null,
    );
  } else if (pool !== null && !notTradable) {
    second = `Its biggest pool ${h.status === "dead" ? "has" : "still has"} ${poolMoney(pool)} to sell into.`;
  }
  return second ? `${first} ${second}` : first;
}

/** "A and B", "A". */
const andNames = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? "");

/** The engine's 24h move on screen, when it could work one out. */
export function change24h(report: WalletReport): Extract<Insight, { kind: "change_24h" }> | null {
  return report.insights.find((i) => i.kind === "change_24h") ?? null;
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
  // The one or two tokens that move it most (in the same direction), when the engine names them.
  const names = (c.movers?.mints ?? []).map((m) => report.holdings.find((h) => h.token.mint === m)?.token.name);
  if (c.movers && names.length && names.every((n) => n !== undefined))
    text += ` ${andNames(names as string[])} ${names.length > 1 ? "make" : "makes"} up ${c.movers.sharePct}% of that ${down ? "drop" : "rise"}.`;
  return { key: "change_24h", tone: down ? "warn" : "up", text };
}

/**
 * A token you hold that copies a bigger coin's name or symbol: the engine's own line for it, word for word ("Same
 * symbol as Pepe (PEPE), a bigger coin..."). With more than one, the biggest on screen; the count pill has the rest.
 */
function lookalikeSentence(report: WalletReport): Sentence | null {
  const found = listRows(report)
    .map((h) => ({ h, line: h.reasons.find((x) => x.code === "lookalike") }))
    .filter((x): x is { h: Holding; line: Reason } => x.line !== undefined)
    .sort((a, b) => (b.h.onScreenUsd.value ?? 0) - (a.h.onScreenUsd.value ?? 0))[0];
  return found ? { key: "lookalike", tone: SEE_TONE[found.line.tone], text: found.line.text } : null;
}

/**
 * Up to three sentences, in this order: the token with the biggest gap, the 24h change on screen, a lookalike you
 * hold, and the $1 test sale of the other tokens. A lookalike outranks the test sale: it is the one thing in a wallet
 * worth naming, and otherwise it shows only as a pill on its row. A sentence whose facts are missing is left out.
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
  const lookalike = lookalikeSentence(report);
  if (lookalike) out.push(lookalike);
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
  return out.slice(0, SEE_MAX);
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
