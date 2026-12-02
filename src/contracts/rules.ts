/** Rule constants shared by the contracts, the engine and the "How we calculate" page. */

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

/** Refresh targets per source, in seconds (the caching plan in docs/ARCHITECTURE.md). Freshness is judged by these. */
export const FRESHNESS_TTL_SEC = { coingecko: 60, jupiter: 20, solana_rpc: 30 } as const;

/** Exit-door curve: how many quote sizes the engine samples (about 16), and the allowed range. */
export const CURVE_POINTS_TARGET = 16;
export const CURVE_POINTS_MIN = 2;
export const CURVE_POINTS_MAX = 24;
