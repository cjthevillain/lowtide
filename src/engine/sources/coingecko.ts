/**
 * CoinGecko API (server only; the key goes in the plan's key header and nowhere else). A Pro key uses the Pro API
 * (pro-api.coingecko.com, x-cg-pro-api-key); a Demo key the Demo API (api.coingecko.com, x-cg-demo-api-key). Addresses
 * per call are the plan's (COINGECKO_PLANS in ../context; Pro first, Demo second):
 *  - simple/networks/solana/token_price: price and 24h change, 100 / 30 tokens per call (60 s)
 *  - networks/solana/tokens/multi?include=top_pools: name, symbol, logo, reserve, volume, top pools, 50 / 30 per call (5 min)
 *  - networks/solana/pools/multi: pool reserve, volume, age and pool_fee_percentage, 30 per call on both (1 h)
 *  - networks/solana/tokens/{mint}/info: holders, top-10 share, creator share (15 min)
 *  - networks/solana/tokens/{mint}/pools: the token's pools, first page (up to 20), for token info (5 min)
 *  - networks/solana/pools/{pool}/ohlcv/minute?aggregate=15&limit=96: the token page pool's 24-hour price path (5 min)
 *  - coins/list?include_platform=true and coins/markets: the lookalike reference (24 h)
 *  - networks/solana/trending_pools and new_pools (include=base_token, first page): Check's market lists (60 s)
 * Every endpoint, parameter and field used here is on the Demo plan too (CoinGecko's Demo API reference, 4 Dec 2026).
 * Every batch is cached per token, so a token read for one wallet is free for the next. When a call fails, a value up
 * to 10x its refresh target old is served instead and the source health says so.
 */
import type { z } from "zod";
import { WSOL_MINT } from "@/contracts/constants";
import { CACHE_TTL_SEC, FRESHNESS_TTL_SEC } from "@/contracts/rules";
import { TtlCache } from "../cache";
import { COINGECKO_PLANS, type Budget, type EngineContext } from "../context";
import type { PoolFacts } from "../classify";
import { callUpstream, type CallErr, type CallResult } from "../upstream";
import {
  CgCoinsList,
  CgCoinsMarkets,
  CgIncludedToken,
  CgListedPool,
  CgPool,
  CgPoolList,
  CgPoolOhlcv,
  CgPoolsMulti,
  CgSimpleTokenPrice,
  CgTokenInfo,
  CgTokensMulti,
} from "./schemas";

export type CgPrice = { priceUsd: number | null; change24hPct: number | null; at: number };
export type CgTradeWindow = { buys: number; sells: number; buyers: number; sellers: number };
/** A pool's trades per window and its base token's price change (null when CoinGecko did not send them). */
export type CgPoolActivity = {
  trades: { m5: CgTradeWindow; h1: CgTradeWindow; h6: CgTradeWindow; h24: CgTradeWindow };
  priceChangePct: { m5: number | null; h1: number | null; h6: number | null };
};
export type CgPoolMeta = PoolFacts & {
  address: string;
  name: string;
  dex: string | null;
  createdAt: string | null;
  feePct: number | null;
  /** The pool's base token mint (the token its buys and sells are of), when CoinGecko names it. */
  baseMint: string | null;
  activity: CgPoolActivity | null;
  at: number;
};
/** A token of a listed pool, as CoinGecko includes it. */
export type CgListedToken = { mint: string; name: string | null; symbol: string | null; logoUrl: string | null };
/** One pool of a market list with both of its tokens (trending_pools, new_pools); `quote` is null when not given. */
export type CgListedPoolMeta = {
  address: string;
  name: string;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
  base: CgListedToken;
  quote: CgListedToken | null;
};
export type CgMarketList = { pools: CgListedPoolMeta[]; at: number };
/**
 * Check's market lists: CoinGecko's Solana trending and newest pools, first page, with both tokens of each pool (the
 * list shows the side that is not SOL or a dollar coin, which can be the quote side: "SOL / ABR").
 */
export const MARKET_LIST_PATHS = {
  trending: "/onchain/networks/solana/trending_pools?include=base_token,quote_token",
  new: "/onchain/networks/solana/new_pools?include=base_token,quote_token",
} as const;
export type MarketListKind = keyof typeof MARKET_LIST_PATHS;
export type CgToken = {
  mint: string;
  name: string | null;
  symbol: string | null;
  logoUrl: string | null;
  coinId: string | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  topPools: CgPoolMeta[];
  at: number;
};
export type CgInfo = {
  holders: number | null;
  top10Pct: number | null;
  creatorPct: number | null;
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  at: number;
};
/** One candle's close: its start time (ms) and the closing price in USD. */
export type CgCandle = { t: number; close: number };
/** A pool's candles, oldest first, and when they were read. */
export type CgCandles = { candles: CgCandle[]; at: number };
export type CoinRef = { id: string; symbol: string; name: string };
/** A big coin (top by market cap): its Solana mint, or null when CoinGecko lists none (Bitcoin, for one). */
export type BigCoin = CoinRef & { mint: string | null; rank: number };
export type CoinIndex = {
  /** Solana mint -> the CoinGecko coin listed for it. */
  bySolanaMint: Map<string, CoinRef>;
  /** Normalised symbol or name -> big coins (top by market cap, with or without a Solana mint), biggest first. */
  bigBySymbol: Map<string, BigCoin[]>;
  bigByName: Map<string, BigCoin[]>;
  at: number;
};

/** Value or a marker per key: the token is not listed, or the call failed. */
export type Lookup<V> =
  { kind: "ok"; value: V } | { kind: "not_listed"; at: number } | { kind: "error"; error: CallErr };

const PRICE_TTL = FRESHNESS_TTL_SEC.coingecko * 1000;
const TOKEN_TTL = 5 * 60_000;
const POOL_TTL = CACHE_TTL_SEC.pools * 1000;
const INFO_TTL = 15 * 60_000;
const INDEX_TTL = CACHE_TTL_SEC.coinList * 1000;
/** The market lists change by the minute; 60 s, like the prices. */
export const MARKET_LIST_TTL = 60_000;
const STALE_FACTOR = 10;
/** CoinGecko's token pool list gives this many pools on its first page; a full page means there may be more. */
export const TOKEN_POOLS_PAGE = 20;
/** How many of the largest coins count as "bigger tokens" for the lookalike check. */
export const LOOKALIKE_TOP_COINS = 500;

const httpsLogo = (u: string | null | undefined) => (u && u.startsWith("https://") && !/missing/.test(u) ? u : null);
export const normaliseWord = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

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
    return COINGECKO_PLANS[this.ctx.config.coingeckoPlan];
  }

  private get<S extends z.ZodType>(
    path: string,
    schema: S,
    opts: { deadline?: number; notFoundOk?: boolean; timeoutMs?: number; budget?: Budget | null } = {},
  ): Promise<CallResult<z.infer<S> | null>> {
    const { ctx, plan } = this;
    if (!ctx.config.coingeckoKey && !ctx.offline) {
      ctx.health.coingecko.record(false, 0);
      return Promise.resolve({
        ok: false,
        error: "http_error",
        message: "No CoinGecko key is set on this server.",
        at: ctx.now(),
        status: null,
        retryAfterMs: null,
      });
    }
    return callUpstream(ctx, {
      source: "coingecko",
      url: plan.base + path,
      init: { headers: { accept: "application/json", [plan.header]: ctx.config.coingeckoKey ?? "" } },
      // A budget (the watcher's share) goes first, then the shared limit, at the budget's lower priority.
      limiters: opts.budget ? [opts.budget.coingecko, ctx.limiters.coingecko] : [ctx.limiters.coingecko],
      priority: opts.budget?.priority,
      deadline: opts.deadline,
      timeoutMs: opts.timeoutMs ?? 12_000,
      accept: (status, body) => {
        ctx.health.coingecko.keyAnswered(status, body);
        if (status === 404 && opts.notFoundOk) return { ok: true, value: null };
        if (status !== 200) return { ok: false, error: "http_error", message: `CoinGecko answered ${status}.` };
        const p = schema.safeParse(body);
        return p.success
          ? { ok: true, value: p.data }
          : { ok: false, error: "bad_response", message: "CoinGecko sent an answer in an unexpected shape." };
      },
    });
  }

  /**
   * Shared batching: per-key cache, misses fetched in batches of `size` (each batch coalesced), keys the answer does
   * not mention cached as not listed. On failure, values up to STALE_FACTOR x TTL old are served and marked.
   */
  private async batched<V>(
    cache: TtlCache<V | null>,
    ttl: number,
    keys: string[],
    size: number,
    fetchBatch: (batch: string[]) => Promise<CallResult<Map<string, V>>>,
  ): Promise<Map<string, Lookup<V>>> {
    const out = new Map<string, Lookup<V>>();
    const missing: string[] = [];
    for (const k of new Set(keys)) {
      const hit = cache.fresh(k);
      if (hit) out.set(k, hit.value === null ? { kind: "not_listed", at: hit.at } : { kind: "ok", value: hit.value });
      else missing.push(k);
    }
    const batches: string[][] = [];
    for (let i = 0; i < missing.length; i += size) batches.push(missing.slice(i, i + size));
    await Promise.all(
      batches.map(async (batch) => {
        let err: CallErr | null = null;
        try {
          await cache.coalesce(`batch:${batch.join(",")}`, async () => {
            const r = await fetchBatch(batch);
            if (!r.ok) throw r;
            for (const k of batch) cache.set(k, r.value.get(k) ?? null, r.at);
            return null;
          });
        } catch (e) {
          err = e as CallErr;
        }
        for (const k of batch) {
          const e = err ? cache.lastGood(k, ttl * STALE_FACTOR) : (cache.fresh(k) ?? cache.lastGood(k, ttl));
          if (e) {
            if (err) this.ctx.health.coingecko.servedCached(e.at);
            out.set(k, e.value === null ? { kind: "not_listed", at: e.at } : { kind: "ok", value: e.value });
          } else
            out.set(k, {
              kind: "error",
              error: err ?? {
                ok: false,
                error: "bad_response",
                message: "CoinGecko left this token out.",
                at: this.ctx.now(),
                status: null,
                retryAfterMs: null,
              },
            });
        }
      }),
    );
    return out;
  }

  /** Price and 24h change per mint (simple token price, the plan's batch: 100 on Pro, 30 on Demo). */
  tokenPrices(mints: string[], deadline?: number, budget?: Budget | null): Promise<Map<string, Lookup<CgPrice>>> {
    return this.batched(this.prices, PRICE_TTL, mints, this.plan.batch.tokenPrice, async (batch) => {
      const r = await this.get(
        `/onchain/simple/networks/solana/token_price/${batch.join(",")}?include_24hr_price_change=true`,
        CgSimpleTokenPrice,
        { deadline, budget },
      );
      if (!r.ok) return r;
      const a = r.value!.data.attributes;
      const m = new Map<string, CgPrice>();
      for (const mint of batch) {
        const raw = a.token_prices[mint];
        if (raw === undefined) continue;
        const price = raw === null ? null : Number(raw);
        const ch = a.h24_price_change_percentage?.[mint];
        m.set(mint, {
          priceUsd: price !== null && Number.isFinite(price) && price > 0 ? price : null,
          change24hPct: ch === null || ch === undefined || !Number.isFinite(Number(ch)) ? null : Number(ch),
          at: r.at,
        });
      }
      return { ...r, value: m };
    });
  }

  /** Name, symbol, logo, reserve, volume and top pools per mint (tokens/multi, 50 per call on Pro, 30 on Demo). */
  tokenData(mints: string[], deadline?: number, budget?: Budget | null): Promise<Map<string, Lookup<CgToken>>> {
    return this.batched(this.tokens, TOKEN_TTL, mints, this.plan.batch.tokensMulti, async (batch) => {
      const r = await this.get(
        `/onchain/networks/solana/tokens/multi/${batch.join(",")}?include=top_pools`,
        CgTokensMulti,
        { deadline, budget },
      );
      if (!r.ok) return r;
      return { ...r, value: tokensMultiOf(r.value!, r.at) };
    });
  }

  /** Pools by address (pools/multi, 30 per call on both plans): reserve, volume, age and the listed pool fee. */
  poolData(addresses: string[], deadline?: number): Promise<Map<string, Lookup<CgPoolMeta>>> {
    return this.batched(this.pools, POOL_TTL, addresses, this.plan.batch.poolsMulti, async (batch) => {
      const r = await this.get(`/onchain/networks/solana/pools/multi/${batch.join(",")}`, CgPoolsMulti, { deadline });
      if (!r.ok) return r;
      const m = new Map<string, CgPoolMeta>();
      for (const p of r.value!.data) m.set(p.attributes.address, poolMeta(p, r.at));
      return { ...r, value: m };
    });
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
      async () => {
        const r = await this.get(`/onchain/networks/solana/tokens/${mint}/info`, CgTokenInfo, {
          deadline,
          notFoundOk: true,
        });
        return r.ok ? { ...r, value: r.value ? infoOf(r.value, r.at) : null } : r;
      },
      this.stale(INFO_TTL),
    );
  }

  /**
   * The token's pools as CoinGecko lists them (tokens/{mint}/pools, first page: up to TOKEN_POOLS_PAGE, CoinGecko's
   * order). Null when CoinGecko does not list the token. Note: tokens/multi with top_pools names only one pool.
   */
  tokenPools(mint: string, deadline?: number, budget?: Budget | null): Promise<CallResult<CgPoolMeta[] | null>> {
    return this.poolLists.cachedCall(
      mint,
      async () => {
        const r = await this.get(`/onchain/networks/solana/tokens/${mint}/pools?page=1`, CgPoolsMulti, {
          deadline,
          notFoundOk: true,
          budget,
        });
        if (!r.ok) return r;
        return { ...r, value: r.value ? r.value.data.slice(0, TOKEN_POOLS_PAGE).map((p) => poolMeta(p, r.at)) : null };
      },
      this.stale(TOKEN_TTL),
    );
  }

  /**
   * A pool's 15-minute candles for the last 24 hours (pools/{pool}/ohlcv/minute, 96 at most), oldest first, in USD of
   * the pool's base token. Null when CoinGecko does not know the pool. Cached per pool for 5 minutes and coalesced.
   */
  poolCandles(pool: string, deadline?: number): Promise<CallResult<CgCandles | null>> {
    return this.candles.cachedCall(
      pool,
      async () => {
        const path = `/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=15&limit=96`;
        const r = await this.get(path, CgPoolOhlcv, { deadline, notFoundOk: true });
        return r.ok ? { ...r, value: r.value ? { candles: candlesOf(r.value), at: r.at } : null } : r;
      },
      this.stale(TOKEN_TTL),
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
      async () => {
        const r = await this.get(MARKET_LIST_PATHS[kind], CgPoolList, { deadline });
        return r.ok ? { ...r, value: { pools: r.value ? listedPoolsOf(r.value) : [], at: r.at } } : r;
      },
      this.stale(MARKET_LIST_TTL),
    );
  }

  /**
   * The lookalike reference: which coin each Solana mint belongs to (coins/list with platforms), and the biggest
   * coins by market cap (coins/markets, top LOOKALIKE_TOP_COINS), with their Solana mint or none. Cached for a day;
   * when it cannot be read, the last one up to a week old is used (the coin list changes slowly).
   */
  coinIndex(deadline?: number, budget?: Budget | null): Promise<CallResult<CoinIndex>> {
    return this.index.cachedCall(
      "i",
      async () => {
        const pages = Math.ceil(LOOKALIKE_TOP_COINS / 250);
        const [list, ...markets] = await Promise.all([
          this.get("/coins/list?include_platform=true", CgCoinsList, { deadline, timeoutMs: 30_000, budget }),
          ...Array.from({ length: pages }, (_, i) =>
            this.get(
              `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${i + 1}`,
              CgCoinsMarkets,
              { deadline, budget },
            ),
          ),
        ]);
        if (!list.ok) return list;
        const byCap: z.infer<typeof CgCoinsMarkets>[] = [];
        for (const m of markets) {
          if (!m.ok) return m;
          byCap.push(m.value ?? []);
        }
        return { ...list, value: coinIndexOf(list.value ?? [], byCap, list.at) };
      },
      { maxAgeMs: INDEX_TTL * 7 },
    );
  }

  /** A failed call serves a value up to STALE_FACTOR x its refresh target old, and the source health says so. */
  private stale(ttl: number) {
    return { maxAgeMs: ttl * STALE_FACTOR, served: (at: number) => this.ctx.health.coingecko.servedCached(at) };
  }
}

function infoOf(body: z.infer<typeof CgTokenInfo>, at: number): CgInfo {
  const a = body.data.attributes;
  const yesNo = (s: string | null | undefined) => (s === "yes" ? true : s === "no" ? false : null);
  return {
    holders: a.holders?.count ?? null,
    top10Pct: a.holders?.distribution_percentage?.top_10 ?? null,
    creatorPct: a.developer_holding_percentage,
    mintAuthority: yesNo(a.mint_authority),
    freezeAuthority: yesNo(a.freeze_authority),
    at,
  };
}

/** Each candle's start and close, oldest first, each start once; a candle with no usable time or close is left out. */
export function candlesOf(body: z.infer<typeof CgPoolOhlcv>): CgCandle[] {
  const out: CgCandle[] = [];
  for (const row of body.data.attributes.ohlcv_list) {
    const t = Number(row[0]) * 1000;
    const close = Number(row[4]);
    if (row[0] !== null && row[4] !== null && Number.isFinite(t) && Number.isFinite(close) && close > 0)
      out.push({ t, close });
  }
  out.sort((a, b) => a.t - b.t);
  return out.filter((c, i) => i === 0 || c.t !== out[i - 1]!.t);
}

/** The coin index from the coin list and the market-cap pages (in page order: rank 1 is the biggest). */
function coinIndexOf(
  list: z.infer<typeof CgCoinsList>,
  byCap: z.infer<typeof CgCoinsMarkets>[],
  at: number,
): CoinIndex {
  const rankOf = new Map<string, number>();
  byCap.forEach((page, p) => page.forEach((c, i) => rankOf.has(c.id) || rankOf.set(c.id, p * 250 + i + 1)));
  const bySolanaMint = new Map<string, CoinRef>();
  const bigBySymbol = new Map<string, BigCoin[]>();
  const bigByName = new Map<string, BigCoin[]>();
  const add = (map: Map<string, BigCoin[]>, k: string, v: BigCoin) => {
    if (!k) return;
    const arr = map.get(k) ?? [];
    arr.push(v);
    arr.sort((a, b) => a.rank - b.rank);
    map.set(k, arr);
  };
  for (const c of list) {
    // Native SOL has no platform entry; on Solana it trades as the wrapped SOL mint.
    const mint = c.platforms?.solana?.trim() || (c.id === "solana" ? WSOL_MINT : "") || null;
    const ref = { id: c.id, symbol: c.symbol, name: c.name };
    if (mint) bySolanaMint.set(mint, ref);
    const rank = rankOf.get(c.id);
    if (rank !== undefined) {
      add(bigBySymbol, normaliseWord(c.symbol), { ...ref, mint, rank });
      add(bigByName, normaliseWord(c.name), { ...ref, mint, rank });
    }
  }
  return { bySolanaMint, bigBySymbol, bigByName, at };
}

/** "solana_<mint>" (CoinGecko's token id) to the mint; null for anything else. */
export function mintOfTokenId(id: string | null | undefined): string | null {
  const m = id ? /^solana_([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(id) : null;
  return m ? m[1]! : null;
}

function poolMeta(p: z.infer<typeof CgPool>, at: number): CgPoolMeta {
  const a = p.attributes;
  const tx = a.transactions;
  const pc = a.price_change_percentage;
  return {
    address: a.address,
    name: a.name,
    dex: p.relationships?.dex?.data?.id ?? null,
    reserveUsd: a.reserve_in_usd,
    volume24hUsd: a.volume_usd?.h24 ?? null,
    createdAt: a.pool_created_at ?? null,
    feePct:
      a.pool_fee_percentage !== null && a.pool_fee_percentage >= 0 && a.pool_fee_percentage < 100
        ? a.pool_fee_percentage
        : null,
    baseMint: mintOfTokenId(p.relationships?.base_token?.data?.id),
    activity: tx
      ? {
          trades: { m5: tx.m5, h1: tx.h1, h6: tx.h6, h24: tx.h24 },
          priceChangePct: { m5: pc?.m5 ?? null, h1: pc?.h1 ?? null, h6: pc?.h6 ?? null },
        }
      : null,
    at,
  };
}

/** A tokens/multi answer (with its top pools) as tokens by mint; `at` is when it was read. */
export function tokensMultiOf(body: z.infer<typeof CgTokensMulti>, at: number): Map<string, CgToken> {
  const pools = new Map<string, CgPoolMeta>();
  for (const inc of body.included ?? []) {
    const p = CgPool.safeParse(inc);
    if (p.success) pools.set(p.data.id, poolMeta(p.data, at));
  }
  const m = new Map<string, CgToken>();
  for (const d of body.data) {
    const a = d.attributes;
    m.set(a.address, {
      mint: a.address,
      name: a.name?.trim() || null,
      symbol: a.symbol?.trim() || null,
      logoUrl: httpsLogo(a.image_url),
      coinId: a.coingecko_coin_id ?? null,
      totalReserveUsd: a.total_reserve_in_usd,
      volume24hUsd: a.volume_usd?.h24 ?? null,
      topPools: (d.relationships?.top_pools?.data ?? [])
        .map((x) => pools.get(x.id))
        .filter((x): x is CgPoolMeta => !!x),
      at,
    });
  }
  return m;
}

/** The pools of a market list in CoinGecko's order, each with its two tokens; a pool in an odd shape is left out. */
export function listedPoolsOf(body: z.infer<typeof CgPoolList>): CgListedPoolMeta[] {
  const tokens = new Map<string, z.infer<typeof CgIncludedToken>["attributes"]>();
  for (const inc of body.included ?? []) {
    const t = CgIncludedToken.safeParse(inc);
    if (t.success) tokens.set(t.data.id, t.data.attributes);
  }
  const out: CgListedPoolMeta[] = [];
  for (const raw of body.data) {
    const p = CgListedPool.safeParse(raw);
    if (!p.success) continue;
    const a = p.data.attributes;
    const tokenOf = (id: string | undefined): CgListedToken | null => {
      if (!id) return null;
      const t = tokens.get(id);
      const mint = t?.address ?? mintOfTokenId(id);
      return mint
        ? { mint, name: t?.name?.trim() || null, symbol: t?.symbol?.trim() || null, logoUrl: httpsLogo(t?.image_url) }
        : null;
    };
    const base = tokenOf(p.data.relationships.base_token.data.id);
    if (!base) continue;
    out.push({
      address: a.address,
      name: a.name,
      reserveUsd: a.reserve_in_usd,
      volume24hUsd: a.volume_usd?.h24 ?? null,
      createdAt: a.pool_created_at ?? null,
      base,
      quote: tokenOf(p.data.relationships.quote_token?.data.id),
    });
  }
  return out;
}
