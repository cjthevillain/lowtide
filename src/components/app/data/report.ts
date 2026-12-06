/**
 * Read-only helpers over the contract payloads: which rows go where, how fresh the numbers are, how the bar is split.
 * No new numbers are made here; the engine did the maths. These only pick, sort and compare what it sent.
 */
import {
  DUST_LINE_USD,
  FRESHNESS_TTL_SEC,
  NOT_AVAILABLE,
  STATUS_TONE,
  type Freshness,
  type Holding,
  type StatusPill,
  type Totals,
  type WalletReport,
} from "@/contracts/client";
import { aboutUsd, formatSol, formatUsd } from "@/lib/format";

export type Tone = "up" | "warn" | "down" | "neutral";
export const toneOf = (s: StatusPill): Tone => STATUS_TONE[s];

/** Text colour class per tone. */
export const TONE_TEXT: Record<Tone, string> = {
  up: "text-up",
  warn: "text-warn",
  down: "text-down",
  neutral: "text-fg-2",
};
/** Fill colour class per tone (meters, dots). */
export const TONE_FILL: Record<Tone, string> = { up: "bg-up", warn: "bg-warn", down: "bg-down", neutral: "bg-fg-3" };

/**
 * A row whose sell quote is still on its way (a partial report: status Checking, or Lookalike). It stays out of the
 * totals until its quote arrives on a later poll. Such rows show a placeholder, never a number.
 */
export function isQuotePending(h: Holding): boolean {
  return h.quote.kind === "not_quoted" && h.quote.reason === "pending";
}

/** A value the engine is still working out (a partial report), as opposed to one it could not read. */
export const isPendingValue = (v: { value: unknown; reason?: string }) => v.value === null && v.reason === "pending";

/**
 * The holdings list: rows in the totals (engine order, biggest gap first), then the rows still waiting for their
 * quote (they join the totals when it arrives).
 */
export function listRows(report: WalletReport): Holding[] {
  return report.holdings.filter((h) => h.inTotals || isQuotePending(h));
}

/** Rows left out of the totals for good in this snapshot (failed quote, dust, frozen, no price), each with a reason. */
export function outRows(report: WalletReport): Holding[] {
  return report.holdings.filter((h) => !h.inTotals && !isQuotePending(h));
}

/** Words for why a row is not in the totals. */
export function notInTotalsWords(h: Holding): string {
  if (h.quote.kind === "not_quoted" && h.quote.reason === "dust")
    return `Worth under ${formatUsd(DUST_LINE_USD)} on screen, so we did not ask for a quote.`;
  if (h.quote.kind === "not_quoted" && h.quote.reason === "frozen") return NOT_IN_TOTALS_WORDS.frozen;
  return h.notInTotalsReason ? NOT_IN_TOTALS_WORDS[h.notInTotalsReason] : NOT_AVAILABLE;
}

const NOT_IN_TOTALS_WORDS: Record<NonNullable<Holding["notInTotalsReason"]>, string> = {
  no_price: "No price for this token, so it is not in the total.",
  quote_failed: "We could not get a sell quote just now. This is not the same as no buyers.",
  frozen: "This token account is frozen, so it cannot be sold.",
  not_quoted: "We did not ask for a sell quote, so it is not in the total.",
};

/**
 * The network fee estimate for one sale: the engine's own per-sale figure (`networkFeePerSaleLamports`). A report from
 * before that field gives the fee for all sales together (the per-sale estimate times the rows with a route), so then
 * this undoes that one multiplication. Null when unknown or when nothing has a route.
 */
export function networkFeePerSale(report: WalletReport): number | null {
  const perSale = report.totals.fees.networkFeePerSaleLamports;
  if (perSale) return perSale.value;
  const all = report.totals.fees.networkFeeLamports.value;
  const sales = report.holdings.filter((h) => h.inTotals && h.quote.kind === "quoted").length;
  return all === null || sales === 0 ? null : Math.round(all / sales);
}

/**
 * The same fee in USD, at SOL's CoinGecko price: the engine's per-sale figure, or (a report from before it) the fee for
 * all sales over the rows with a route. Null when SOL's price is not known (the screen keeps the SOL amount then).
 */
export function networkFeePerSaleUsd(report: WalletReport): number | null {
  const perSale = report.totals.fees.networkFeePerSaleUsd;
  if (perSale) return perSale.value;
  const all = report.totals.fees.networkFeeUsd.value;
  const sales = report.holdings.filter((h) => h.inTotals && h.quote.kind === "quoted").length;
  return all === null || sales === 0 ? null : all / sales;
}

/**
 * "under $0.01" or "about $0.03" for one sale's network fee; "about 0.000005 SOL" when SOL's price is not known; null
 * when the fee is not known at all.
 */
export function networkFeeWords(lamports: number | null, usd: number | null): string | null {
  if (lamports === null) return null;
  return aboutUsd(usd) ?? `about ${formatSol(lamports)}`;
}

/** Shares of the on-screen total for the three-part bar: kept, price slips, no buyers. Negative parts show as 0. */
export function barShares(t: Totals): { kept: number; slips: number; noBuyers: number } | null {
  const screen = t.onScreenUsd.value;
  const kept = t.ifSoldNowUsd.value;
  if (screen === null || kept === null || !(screen > 0)) return null;
  const slips = Math.max(0, t.gap.priceSlipsUsd.value ?? 0);
  const noBuyers = Math.max(0, t.gap.noBuyersUsd.value ?? 0);
  const keptShown = Math.min(kept, screen);
  const sum = keptShown + slips + noBuyers || 1;
  return { kept: keptShown / sum, slips: slips / sum, noBuyers: noBuyers / sum };
}

// ---------------------------------------------------------------- freshness

export type FreshState = "live" | "recent" | "stale" | "unknown";

/** The freshness of one source now: within the refresh target is live, within five times is recent, then stale. */
export function freshnessAt(f: Freshness, now: number): FreshState {
  if (!f.fetchedAt) return "unknown";
  const age = (now - Date.parse(f.fetchedAt)) / 1000;
  const ttl = f.targetTtlSec || FRESHNESS_TTL_SEC[f.source];
  if (age <= ttl) return "live";
  if (age <= ttl * 5) return "recent";
  return "stale";
}

const RANK: Record<FreshState, number> = { live: 0, recent: 1, stale: 2, unknown: -1 };

/** The worst freshness across the sources that were read for this payload. */
export function worstFreshness(fresh: Record<string, Freshness>, now: number): FreshState {
  let worst: FreshState = "unknown";
  for (const f of Object.values(fresh)) {
    const s = freshnessAt(f, now);
    if (RANK[s] > RANK[worst]) worst = s;
  }
  return worst;
}

/** Sort for the desktop table. */
export type SortKey = "pctReal" | "sellNow" | "onScreen";
export function sortRows(rows: Holding[], key: SortKey, dir: "asc" | "desc"): Holding[] {
  const val = (h: Holding): number | null =>
    key === "pctReal" ? h.pctReal.value : key === "sellNow" ? h.sellNowUsd.value : h.onScreenUsd.value;
  const sign = dir === "asc" ? 1 : -1;
  return rows
    .map((h, i) => ({ h, i, v: val(h) }))
    .sort((a, b) => {
      // Unknown values go last in either direction; ties keep the engine order.
      if (a.v === null || b.v === null) return a.v === null && b.v === null ? a.i - b.i : a.v === null ? 1 : -1;
      return a.v === b.v ? a.i - b.i : (a.v - b.v) * sign;
    })
    .map((x) => x.h);
}
