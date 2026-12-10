/**
 * CoinGecko API (server only; the key goes in the plan's key header and nowhere else). A Pro key uses the Pro API
 * (pro-api.coingecko.com, x-cg-pro-api-key); a Demo key the Demo API (api.coingecko.com, x-cg-demo-api-key). Addresses
 * per call are the plan's (COINGECKO_PLANS in ../../context; Pro first, Demo second). The endpoints, by file:
 *  - prices.ts: simple/networks/solana/token_price, price and 24h change, 100 / 30 tokens per call (30 s, half the
 *    60 s refresh target; see PRICE_CACHE_SEC)
 *  - tokens.ts: networks/solana/tokens/multi?include=top_pools, name, symbol, logo, reserve, volume, top pools,
 *    50 / 30 per call (5 min); networks/solana/tokens/{mint}/info, holders, top-10 share, creator share (15 min)
 *  - pools.ts: networks/solana/pools/multi, pool reserve, volume, age and pool_fee_percentage, 30 per call on both
 *    (1 h); networks/solana/tokens/{mint}/pools, the token's pools, first page (up to 20), for token info (5 min)
 *  - candles.ts: networks/solana/pools/{pool}/ohlcv/minute?aggregate=15&limit=96, the token page pool's 24-hour
 *    price path (5 min)
 *  - coin-index.ts: coins/list?include_platform=true and coins/markets, the lookalike reference (24 h)
 *  - market-lists.ts: networks/solana/trending_pools and new_pools (include=base_token,quote_token, first page),
 *    Check's market lists (60 s)
 * Every endpoint, parameter and field used here is on the Demo plan too (CoinGecko's Demo API reference, 4 Dec 2026).
 * The request itself is in http.ts, the caching rules in caching.ts, and client.ts ties them together. This file is
 * the one way in for the rest of the engine.
 */
export { CoinGecko } from "./client";
export type { Lookup } from "./caching";
export type { CgPrice } from "./prices";
export type { CgPoolActivity, CgPoolMeta, CgTradeWindow } from "./pools";
export { tokensMultiOf, type CgInfo, type CgToken } from "./tokens";
export { candlesOf, type CgCandle, type CgCandles } from "./candles";
export { normaliseWord, type BigCoin, type CoinIndex, type CoinRef } from "./coin-index";
export {
  listedPoolsOf,
  MARKET_LIST_PATHS,
  type CgListedPoolMeta,
  type CgListedToken,
  type CgMarketList,
  type MarketListKind,
} from "./market-lists";
