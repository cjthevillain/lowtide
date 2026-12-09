/**
 * A wallet row's "What we see" lines, in plain words. holding.ts works out the row's numbers and its sale; this file
 * only words them. Lines every row can have come first, then the cross-check's line for a row whose quotes are back,
 * then the lines of the row's own state. A row carries at most REASONS_MAX lines.
 */
import { PRICE_LAG_NOTE, type CrossCheck, type Holding, type Reason } from "@/contracts";
import { DEAD_VOLUME_24H_USD, DUST_LINE_USD } from "@/contracts/rules";
import { poolMoneyOf } from "./classify";
import type { LookalikeHit } from "./lookalike";
import type { Row } from "./rows";
import { iso } from "./sourced";
import { poolUsdWords, usdWords } from "@/contracts/format";
import { cleanLabel, higherWords, moreWords, pctWords, saleSizeWords } from "./words";

/** The most lines one wallet row carries (the contract's limit). */
export const REASONS_MAX = 8;

/** Where a row's sale stands, with what its lines need to say. */
export type SaleView =
  | { kind: "not_quoted" }
  | { kind: "failed"; crossCheck: CrossCheck; at: number }
  | {
      kind: "no_route";
      crossCheck: CrossCheck;
      at: number;
      /** Whether CoinGecko names any pool for the token. */
      hasPool: boolean;
      dead: boolean;
      /** What the biggest pool holds for a sale (poolMoneyForSale). */
      poolMoney: number | null;
      /** A smaller sale (the probe) that does find a route. */
      smallSale: { usd: number; pctOfBag: number; at: number } | null;
    }
  | { kind: "routed"; crossCheck: CrossCheck; at: number; priceLag: boolean };

const line = (code: string, tone: Reason["tone"], text: string, source: Reason["source"], at: number): Reason => ({
  code,
  tone,
  text,
  source,
  at: iso(at),
});

/** Every line for a row, in order, at most REASONS_MAX. */
export function reasonsOf(r: Row, sale: SaleView): Reason[] {
  const own =
    sale.kind === "not_quoted" ? notQuotedLines(r) : [...crossCheckLines(sale.crossCheck), ...saleLines(r, sale)];
  return [...rowLines(r), ...own].slice(0, REASONS_MAX);
}

/** Lines any row can have: a lookalike, a screen value above all its pools, a transfer fee, a frozen part. */
function rowLines(r: Row): Reason[] {
  const lines: Reason[] = [];
  if (r.lookalike) lines.push(line("lookalike", "bad", lookalikeWords(r.lookalike), "coingecko", r.price.at));
  // A screen value no sale could ever reach: more than every pool of the token holds (it stays "On screen").
  const poolMoney = poolMoneyOf(r);
  if (r.onScreenCg !== null && r.onScreenCg >= DUST_LINE_USD && poolMoney && r.onScreenCg > poolMoney.usd) {
    const text = `Your screen value is more than all this token’s pools have to sell into (${poolUsdWords(poolMoney.usd)}).`;
    lines.push(line("screen_above_pools", "warn", text, "coingecko", poolMoney.at));
  }
  if (r.transfer && r.transfer.bps > 0) {
    const text = `This token takes a ${pctWords(r.transfer.bps / 100)} fee on every sale. Sell quotes already include it.`;
    lines.push(line("transfer_fee", "warn", text, "solana_rpc", r.factsAt));
  }
  if (r.frozenPartRaw > 0n) {
    const text = "Part of this balance sits in a frozen account and is not counted.";
    lines.push(line("frozen_part", "neutral", text, "solana_rpc", r.amountAt));
  }
  return lines;
}

/** Why a row was not quoted: frozen, under the dust line, or no price. */
function notQuotedLines(r: Row): Reason[] {
  if (r.plan === "frozen") {
    const text = "This account is frozen by the token issuer, so it cannot be sold.";
    return [line("frozen", "neutral", text, "solana_rpc", r.amountAt)];
  }
  if (r.plan === "dust") {
    const text = `Worth under ${usdWords(DUST_LINE_USD)} on screen, so we did not ask for a quote.`;
    return [line("dust", "neutral", text, "coingecko", r.price.at)];
  }
  if (r.plan === "unpriced")
    return [line("not_listed", "neutral", "CoinGecko has no price for this token.", "coingecko", r.price.at)];
  return [];
}

/** The flag: the screen price is far above what even the small sale gets. */
function crossCheckLines(c: CrossCheck): Reason[] {
  if (c.kind !== "screen_above") return [];
  const probe = saleSizeWords(c.probeUsd);
  const text =
    c.abovePct === null
      ? `A ${probe} sale gets nothing right now, far below the screen price.`
      : `The screen price is ${higherWords(c.abovePct)} what even a ${probe} sale gets right now.`;
  return [line("screen_above_sale", "warn", text, "jupiter", Date.parse(c.at))];
}

function saleLines(r: Row, sale: Exclude<SaleView, { kind: "not_quoted" }>): Reason[] {
  if (sale.kind === "failed") {
    const text = "The sell quote did not come back just now. This is not the same as no buyers.";
    return [line("quote_failed", "neutral", text, "jupiter", sale.at)];
  }
  if (sale.kind === "no_route") return noRouteLines(r, sale);
  // A sale that beats the screen price says so first; else a screen price behind the probe's.
  if (sale.priceLag) return [line("price_lag", "neutral", PRICE_LAG_NOTE, "jupiter", sale.at)];
  const c = sale.crossCheck;
  if (c.kind !== "quote_above") return [];
  const text = `A ${saleSizeWords(c.probeUsd)} sale gets ${moreWords(c.abovePct)} the screen price right now, so the screen price is behind.`;
  return [line("screen_behind", "neutral", text, "jupiter", Date.parse(c.at))];
}

/** No route for the whole bag: no pool at all, an empty pool (Dead), or a pool that still holds money. */
function noRouteLines(r: Row, sale: Extract<SaleView, { kind: "no_route" }>): Reason[] {
  const lines: Reason[] = [];
  if (!sale.hasPool)
    lines.push(line("no_pool", "bad", "CoinGecko lists no pool for this token.", "coingecko", r.price.at));
  else if (sale.dead) {
    const text = `Its biggest pool has ${poolUsdWords(sale.poolMoney ?? 0)} to sell into, and under ${usdWords(DEAD_VOLUME_24H_USD)} traded there in 24 hours.`;
    lines.push(line("pool_empty", "bad", text, "coingecko", r.price.at));
  } else {
    // TOKEN_NOT_TRADABLE is a no-route answer too; quote.noRouteReason keeps it apart.
    lines.push(line("no_route", "bad", "No buyer came back for a sale of this size right now.", "jupiter", sale.at));
    if (sale.poolMoney !== null) {
      const text = `Its biggest pool still has ${poolUsdWords(sale.poolMoney)} to sell into.`;
      lines.push(line("pool_size", "neutral", text, "coingecko", r.price.at));
    }
  }
  const small = sale.smallSale;
  if (small) {
    const text = `A smaller sale, ${pctWords(small.pctOfBag)} of the bag, does find a buyer: it pays ${usdWords(small.usd)}.`;
    lines.push(line("small_sale_routes", "neutral", text, "jupiter", small.at));
  }
  return lines;
}

/** The bigger coin a lookalike copies, as the contract carries it. */
export function lookalikeRefOf(l: LookalikeHit): NonNullable<Holding["lookalikeOf"]> {
  return {
    mint: l.mint,
    symbol: cleanLabel(l.symbol.toUpperCase(), 40) ?? "Unknown",
    name: cleanLabel(l.name) ?? "Unknown",
    coingeckoId: l.id,
  };
}

/** "What we see" for a lookalike. */
export function lookalikeWords(l: LookalikeHit): string {
  const who = `${cleanLabel(l.name, 60) ?? "a bigger coin"} (${cleanLabel(l.symbol.toUpperCase(), 20) ?? "?"})`;
  return l.mint
    ? `Same ${l.matchedOn} as ${who}, a bigger token with a different address.`
    : `Same ${l.matchedOn} as ${who}, a bigger coin that CoinGecko lists with no Solana address.`;
}
