/**
 * Rule constants shared by the contracts, the engine and the "How we calculate" page. Browser-safe (no zod): the How
 * page prints these numbers, so the page and the engine can never disagree.
 */

/** A full sale must keep at least this share of the screen price to count as "Sells in full" (the 95% line). */
export const SELLS_IN_FULL_LINE = 95;

/** Sums are compared with this tolerance: 1 micro-dollar absolute plus 1e-9 relative (float rounding only). */
export function nearlyEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 + 1e-9 * Math.max(Math.abs(a), Math.abs(b));
}

/**
 * Cross-check: the CoinGecko unit price and the unit price of a small Jupiter sell quote "disagree" when they differ
 * by more than this many percent. Then the engine uses the lower of the two and the UI says so.
 */
export const CROSS_CHECK_LINE_PCT = 10;

/**
 * Size of the cross-check sale: this share of the bag, capped at CROSS_CHECK_MAX_USD of on-screen value so a big bag
 * in a thin pool does not move the price it is checking. The token page reuses it as the first point of its curve.
 */
export const CROSS_CHECK_BAG_PCT = 1;
export const CROSS_CHECK_MAX_USD = 50;
/** Rows worth less than this on screen skip the cross-check (it could not move the totals). */
export const CROSS_CHECK_MIN_USD = 1;

/**
 * Dust line. A row worth less than this on screen (USD, at the CoinGecko price) is not quoted: its quote is
 * `not_quoted: dust`, its status is Not checked and it stays out of the totals. Jupiter often finds no route for
 * amounts this small, which would wrongly read as "No buyers".
 */
export const DUST_LINE_USD = 0.01;

/**
 * Dead vs No buyers, for a row whose full sale found no route:
 *  - Dead when CoinGecko lists no pool for the token, or when its best pool (the largest reserve) holds under
 *    DEAD_RESERVE_USD AND traded under DEAD_VOLUME_24H_USD in the last 24 hours.
 *  - No buyers otherwise: a pool still holds real money, but no route came back right now.
 */
export const DEAD_RESERVE_USD = 100;
export const DEAD_VOLUME_24H_USD = 1;

/** Slippage sent with every quote. It sets the minimum the swap would accept; it does not change the quoted amount. */
export const QUOTE_SLIPPAGE_BPS = 50;

/** Refresh targets per source, in seconds (the caching plan in docs/ARCHITECTURE.md). Freshness is judged by these. */
export const FRESHNESS_TTL_SEC = { coingecko: 60, jupiter: 20, solana_rpc: 30 } as const;

/** Exit-door curve: how many quote sizes the engine samples (about 16), and the allowed range. */
export const CURVE_POINTS_TARGET = 16;
export const CURVE_POINTS_MIN = 2;
export const CURVE_POINTS_MAX = 24;
/** The curve's sizes after the cross-check point, as a share of the bag (percent). */
export const CURVE_SIZES_PCT = [2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 100] as const;

/** "Check before you buy": the amounts (USD) every check quotes, plus the one the person typed. */
export const ROUND_TRIP_SIZES_USD = [50, 100, 500, 1000] as const;

/**
 * Network fee estimate per sale: the base fee for one signature (read live) plus the recent priority fee (read live,
 * micro-lamports per compute unit) times this compute budget. The budget is an assumption: a Jupiter sale usually
 * uses less than this, so the estimate leans high.
 */
export const SALE_COMPUTE_UNITS_ASSUMED = 300_000;
