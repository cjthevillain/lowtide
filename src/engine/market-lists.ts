/**
 * MarketLists for Check's starting screen: CoinGecko's Solana trending and new pools turned into rows (the rules in
 * src/contracts/market-lists.ts). Pure: the engine reads the lists (cached 60 s), the coin list and the mints, this
 * file only picks and shapes.
 */
import {
  ATTRIBUTION,
  MARKET_LIST_ROWS,
  MARKET_LIST_SKIP_MINTS,
  MARKET_LIST_SKIP_SYMBOLS,
  SolanaAddress,
  marketListSkips,
  type MarketList,
  type MarketListKind,
  type MarketListRow,
  type MarketLists,
  type SourceHealth,
  type Unknown,
  type Usd,
} from "@/contracts";
import { findLookalike } from "./lookalike";
import { errorReason, iso } from "./sourced";
import type { CgListedPoolMeta, CgListedToken, CgMarketList, CoinIndex } from "./sources/coingecko";
import type { CallResult } from "./upstream";
import { cleanLabel } from "./words";

const usd = (v: number | null, at: number): Usd =>
  v !== null && Number.isFinite(v) && v >= 0
    ? { value: v, source: "coingecko", at: iso(at) }
    : { value: null, reason: "not_listed", source: "coingecko" };

/** True for SOL (wrapped SOL), USDC and USDT, by mint or by symbol: the sides a list never shows. */
const isBaseCoin = (t: CgListedToken): boolean =>
  MARKET_LIST_SKIP_MINTS.has(t.mint) || MARKET_LIST_SKIP_SYMBOLS.has((t.symbol ?? "").trim().toLowerCase());

/**
 * The token a pool row lists: the side that is not SOL, USDC or USDT (the base token when both qualify). Null when
 * both sides are SOL, USDC or USDT (a SOL–USDC pool), or the other side is not given.
 */
export function listedSide(p: CgListedPoolMeta): CgListedToken | null {
  if (!isBaseCoin(p.base)) return p.base;
  return p.quote && !isBaseCoin(p.quote) ? p.quote : null;
}

/** Facts for the Transfer fee pill: the fee in force for a mint in basis points (0 = none), null when unknown. */
export type TransferFeeOf = (mint: string) => number | null;

/**
 * The rows of one list: CoinGecko's order, the side of each pool that is not SOL, USDC or USDT, number-like names
 * left out, one row per token, six.
 */
export function marketRowsOf(
  pools: CgListedPoolMeta[],
  at: number,
  index: CoinIndex | null = null,
  transferFee: TransferFeeOf = () => null,
): MarketListRow[] {
  const rows: MarketListRow[] = [];
  const seen = new Set<string>();
  for (const p of pools) {
    if (rows.length >= MARKET_LIST_ROWS) break;
    const t = listedSide(p);
    if (!t) continue;
    const symbol = cleanLabel(t.symbol, 40) ?? cleanLabel(t.name, 40);
    const name = cleanLabel(t.name) ?? symbol;
    if (!symbol || !name || seen.has(t.mint)) continue;
    if (!SolanaAddress.safeParse(t.mint).success || !SolanaAddress.safeParse(p.address).success) continue;
    if (marketListSkips({ mint: t.mint, symbol, name })) continue;
    seen.add(t.mint);
    const created =
      p.createdAt && Number.isFinite(Date.parse(p.createdAt)) ? new Date(p.createdAt).toISOString() : null;
    const fee = transferFee(t.mint);
    rows.push({
      token: { mint: t.mint, symbol, name, logoUrl: t.logoUrl },
      pool: {
        address: p.address,
        name: cleanLabel(p.name) ?? `${symbol} pool`,
        reserveUsd: usd(p.reserveUsd, at),
        createdAt: created,
      },
      volume24hUsd: usd(p.volume24hUsd, at),
      lookalike: index ? findLookalike(index, t.mint, symbol, name) !== null : null,
      transferFeeBps: fee !== null && Number.isInteger(fee) && fee >= 0 && fee <= 10_000 ? fee : null,
    });
  }
  return rows;
}

/**
 * Trading now: CoinGecko’s six trending tokens, highest 24h volume first, as the column it heads says. A volume
 * CoinGecko did not give goes last; ties keep CoinGecko’s order.
 */
export function byVolume(rows: MarketListRow[]): MarketListRow[] {
  const v = (r: MarketListRow) => r.volume24hUsd.value ?? -1;
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => v(b.r) - v(a.r) || a.i - b.i)
    .map((x) => x.r);
}

function listOf(
  kind: MarketListKind,
  r: CallResult<CgMarketList>,
  index: CoinIndex | null,
  transferFee: TransferFeeOf,
): MarketList | Unknown {
  if (!r.ok)
    return {
      value: null,
      reason: errorReason(r.error),
      source: "coingecko",
      note: "CoinGecko’s list could not be read just now.",
    };
  const rows = marketRowsOf(r.value.pools, r.value.at, index, transferFee);
  return {
    kind,
    source: "coingecko",
    at: iso(r.value.at),
    rows: kind === "trending" ? byVolume(rows) : rows,
  };
}

/**
 * Both lists. `index` is CoinGecko's coin list for the Lookalike check (null when it could not be read);
 * `transferFee` gives each listed mint's Token-2022 transfer fee from the mint reads (null when unknown).
 */
export function marketListsOf(
  trending: CallResult<CgMarketList>,
  fresh: CallResult<CgMarketList>,
  sourceHealth: SourceHealth[],
  now: number,
  index: CoinIndex | null = null,
  transferFee: TransferFeeOf = () => null,
): MarketLists {
  return {
    kind: "market_lists",
    schemaVersion: 1,
    at: iso(now),
    trending: listOf("trending", trending, index, transferFee),
    new: listOf("new", fresh, index, transferFee),
    sourceHealth,
    attribution: { ...ATTRIBUTION },
  };
}
