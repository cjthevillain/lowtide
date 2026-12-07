/**
 * The CoinGecko client the engine holds: one cache per endpoint with its refresh target, and the read-through rules
 * (batched per token, or one cached, coalesced call per key) around the endpoint modules beside it.
 */
import { CACHE_TTL_SEC, FRESHNESS_TTL_SEC, PRICE_CACHE_SEC } from "@/contracts/rules";
import { TtlCache } from "../../cache";
import type { Budget, EngineContext } from "../../context";
import type { CallErr, CallResult } from "../../upstream";
import { batched, staleFallback, type Lookup } from "./caching";
import { fetchPoolCandles, type CgCandles } from "./candles";
import { fetchCoinIndex, type CoinIndex } from "./coin-index";
import { planOf } from "./http";
import { fetchMarketList, MARKET_LIST_PATHS, type CgMarketList, type MarketListKind } from "./market-lists";
import { fetchPoolsMulti, fetchTokenPools, type CgPoolMeta } from "./pools";
import { fetchTokenPrices, type CgPrice } from "./prices";
import { fetchTokenInfo, fetchTokensMulti, type CgInfo, type CgToken } from "./tokens";

/** Prices are reused for half their refresh target (see PRICE_CACHE_SEC) ... */
const PRICE_TTL = PRICE_CACHE_SEC * 1000;
/** ...but a failed call still falls back on a price up to 10x the target old, not 10x the shorter reuse. */
const PRICE_TARGET = FRESHNESS_TTL_SEC.coingecko * 1000;
const TOKEN_TTL = 5 * 60_000;
const POOL_TTL = CACHE_TTL_SEC.pools * 1000;
const INFO_TTL = 15 * 60_000;
const INDEX_TTL = CACHE_TTL_SEC.coinList * 1000;
/** The market lists change by the minute; kept for the price refresh target, 60 s. */
const MARKET_LIST_TTL = 60_000;

export class CoinGecko {
  private readonly prices: TtlCache<CgPrice | null>;
  private readonly tokens: TtlCache<CgToken | null>;
  private readonly pools: TtlCache<CgPoolMeta | null>;
  private readonly infos: TtlCache<CgInfo | null, CallErr>;
  private readonly poolLists: TtlCache<CgPoolMeta[] | null, CallErr>;
  private readonly index: TtlCache<CoinIndex, CallErr>;
  private readonly lists: TtlCache<CgMarketList, CallErr>;
  private readonly candles: TtlCache<CgCandles | null, CallErr>;

  constructor(private readonly ctx: EngineContext) {
    this.prices = new TtlCache(PRICE_TTL, ctx.now, 20_000);
    this.tokens = new TtlCache(TOKEN_TTL, ctx.now, 20_000);
    this.pools = new TtlCache(POOL_TTL, ctx.now, 20_000);
    this.infos = new TtlCache(INFO_TTL, ctx.now, 2_000);
    this.poolLists = new TtlCache(TOKEN_TTL, ctx.now, 2_000);
    this.index = new TtlCache(INDEX_TTL, ctx.now, 1);
    this.lists = new TtlCache(MARKET_LIST_TTL, ctx.now, 2);
    this.candles = new TtlCache(TOKEN_TTL, ctx.now, 2_000);
  }

  /** The key's plan: root URL, key header, addresses per call (the limiter in ctx.limiters follows it too). */
  get plan() {
    return planOf(this.ctx);
  }

  /** Price and 24h change per mint (simple token price, the plan's batch: 100 on Pro, 30 on Demo). */
  tokenPrices(mints: string[], deadline?: number, budget?: Budget | null): Promise<Map<string, Lookup<CgPrice>>> {
    return batched(this.ctx, this.prices, PRICE_TARGET, mints, this.plan.batch.tokenPrice, (batch) =>
      fetchTokenPrices(this.ctx, batch, deadline, budget),
    );
  }

  /** Name, symbol, logo, reserve, volume and top pools per mint (tokens/multi, 50 per call on Pro, 30 on Demo). */
  tokenData(mints: string[], deadline?: number, budget?: Budget | null): Promise<Map<string, Lookup<CgToken>>> {
    return batched(this.ctx, this.tokens, TOKEN_TTL, mints, this.plan.batch.tokensMulti, (batch) =>
      fetchTokensMulti(this.ctx, batch, deadline, budget),
    );
  }

  /** Pools by address (pools/multi, 30 per call on both plans): reserve, volume, age and the listed pool fee. */
  poolData(addresses: string[], deadline?: number): Promise<Map<string, Lookup<CgPoolMeta>>> {
    return batched(this.ctx, this.pools, POOL_TTL, addresses, this.plan.batch.poolsMulti, (batch) =>
      fetchPoolsMulti(this.ctx, batch, deadline),
    );
  }

  private pendingPools = new Set<string>();
  private pendingFlush: Promise<Map<string, Lookup<CgPoolMeta>>> | null = null;

  /**
   * Like poolData, but gathers the addresses asked for within a few milliseconds into one call: every row of a
   * wallet asks for its route's pools as its quote lands, and they share one or two CoinGecko calls.
   */
  poolDataSoon(addresses: string[], deadline?: number): Promise<Map<string, Lookup<CgPoolMeta>>> {
    for (const a of addresses) this.pendingPools.add(a);
    if (!this.pendingFlush) {
      this.pendingFlush = new Promise((resolve) => {
        this.ctx.clock.setTimer(() => {
          const keys = [...this.pendingPools];
          this.pendingPools.clear();
          this.pendingFlush = null;
          resolve(this.poolData(keys, deadline));
        }, 30);
      });
    }
    return this.pendingFlush;
  }

  /** Holders, top-10 share and creator share (tokens/{mint}/info). Null when CoinGecko does not list the token. */
  tokenInfo(mint: string, deadline?: number): Promise<CallResult<CgInfo | null>> {
    return this.infos.cachedCall(
      mint,
      () => fetchTokenInfo(this.ctx, mint, deadline),
      staleFallback(this.ctx, INFO_TTL),
    );
  }

  /** The token's pools as CoinGecko lists them (first page, its order). Null when CoinGecko does not list the token. */
  tokenPools(mint: string, deadline?: number, budget?: Budget | null): Promise<CallResult<CgPoolMeta[] | null>> {
    return this.poolLists.cachedCall(
      mint,
      () => fetchTokenPools(this.ctx, mint, deadline, budget),
      staleFallback(this.ctx, TOKEN_TTL),
    );
  }

  /**
   * A pool's 15-minute candles for the last 24 hours (pools/{pool}/ohlcv/minute, 96 at most), oldest first, in USD of
   * the pool's base token. Null when CoinGecko does not know the pool. Cached per pool for 5 minutes and coalesced.
   */
  poolCandles(pool: string, deadline?: number): Promise<CallResult<CgCandles | null>> {
    return this.candles.cachedCall(
      pool,
      () => fetchPoolCandles(this.ctx, pool, deadline),
      staleFallback(this.ctx, TOKEN_TTL),
    );
  }

  /** Whether both market lists are cached (asking for them costs no call). */
  hasMarketLists(): boolean {
    return (Object.keys(MARKET_LIST_PATHS) as MarketListKind[]).every((k) => this.lists.fresh(k) !== null);
  }

  /**
   * A market list (trending or new pools on Solana, first page, CoinGecko's order) with each pool's base token. Cached
   * 60 s and coalesced, so every visitor of Check in a minute shares one call; a failed call serves the last list up
   * to 10x that old.
   */
  marketList(kind: MarketListKind, deadline?: number): Promise<CallResult<CgMarketList>> {
    return this.lists.cachedCall(
      kind,
      () => fetchMarketList(this.ctx, kind, deadline),
      staleFallback(this.ctx, MARKET_LIST_TTL),
    );
  }

  /**
   * The lookalike reference (coins/list with platforms, and the biggest coins by market cap). Cached for a day; when
   * it cannot be read, the last one up to a week old is used (the coin list changes slowly).
   */
  coinIndex(deadline?: number, budget?: Budget | null): Promise<CallResult<CoinIndex>> {
    return this.index.cachedCall("i", () => fetchCoinIndex(this.ctx, deadline, budget), { maxAgeMs: INDEX_TTL * 7 });
  }
}
