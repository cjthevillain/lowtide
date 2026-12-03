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
 * Cross-check (engine v2). "On screen" is ALWAYS the CoinGecko price x the amount; the cross-check never changes it.
 *
 * The engine also sells a tiny probe: CROSS_CHECK_PROBE_USD of the token at the CoinGecko price, or the whole bag
 * when the bag is worth less. A sale that small barely moves the price, so it measures what the token sells for right
 * now. Then it compares unit prices:
 *  - screen_above  the CoinGecko price is more than CROSS_CHECK_LINE_PCT above the probe's price: the row is flagged
 *                  and says so in "What we see". The difference stays inside "Price slips as you sell".
 *  - quote_above   the probe's price is more than CROSS_CHECK_LINE_PCT above CoinGecko: the screen price is behind.
 *                  A sale that beats the screen price shows % real as about 100 (capped, with the price-lag flag).
 *  - agree         neither is more than CROSS_CHECK_LINE_PCT above the other.
 * "Above" is measured against the lower price: screen_above when coingecko > probe x 1.10.
 * The token page uses the probe as the first point of its curve.
 */
export const CROSS_CHECK_LINE_PCT = 10;
/** Size of the cross-check probe sale, in USD at the CoinGecko price (or the whole bag when it is worth less). */
export const CROSS_CHECK_PROBE_USD = 1;

/**
 * The cross-check verdict from two unit prices (USD per whole token), shared by the engine and the contract checks.
 * `abovePct` is how much higher the higher price is than the lower one (null when the probe got nothing at all).
 */
export function crossCheckVerdict(coingeckoUnitUsd: number, probeUnitUsd: number): { kind: 'agree' | 'screen_above' | 'quote_above'; abovePct: number | null } {
  const line = 1 + CROSS_CHECK_LINE_PCT / 100;
  if (coingeckoUnitUsd > probeUnitUsd * line) return { kind: 'screen_above', abovePct: probeUnitUsd > 0 ? (coingeckoUnitUsd / probeUnitUsd - 1) * 100 : null };
  if (probeUnitUsd > coingeckoUnitUsd * line) return { kind: 'quote_above', abovePct: (probeUnitUsd / coingeckoUnitUsd - 1) * 100 };
  return { kind: 'agree', abovePct: null };
}

/**
 * @deprecated Cross-check v1 sizes (1% of the bag, $1 to $50). The engine no longer uses them since v2: the probe is
 * CROSS_CHECK_PROBE_USD and the How page should print CROSS_CHECK_RULE_TEXT. Kept only so older imports compile.
 */
export const CROSS_CHECK_BAG_PCT = 1;
/** @deprecated See CROSS_CHECK_BAG_PCT. */
export const CROSS_CHECK_MAX_USD = 50;
/** @deprecated See CROSS_CHECK_BAG_PCT. */
export const CROSS_CHECK_MIN_USD = 1;

/** The cross-check rule in plain English, for the "How we calculate" page. Built from the constants above. */
export const CROSS_CHECK_RULE_TEXT =
  `"On screen" is always the CoinGecko price times your amount. We also ask Jupiter what a tiny sale gets right now: ` +
  `$${CROSS_CHECK_PROBE_USD}, or the whole bag if it is worth less. If the CoinGecko price is more than ` +
  `${CROSS_CHECK_LINE_PCT}% above what that tiny sale gets, we flag the token and say so. The difference stays in ` +
  `"Price slips as you sell". If the tiny sale gets more than ${CROSS_CHECK_LINE_PCT}% above the CoinGecko price, the ` +
  `screen price is behind, and a sale that beats it shows as about 100%.`;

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

/** Exit-door curve: how many quote sizes the engine samples (the sizes below plus the probe), and the allowed range. */
export const CURVE_POINTS_TARGET = 17;
export const CURVE_POINTS_MIN = 2;
export const CURVE_POINTS_MAX = 24;
/** The curve's sizes as a share of the bag (percent). The cross-check probe is added in its place by size. */
export const CURVE_SIZES_PCT = [1, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 100] as const;

/** "Check before you buy": the amounts (USD) every check quotes, plus the one the person typed. */
export const ROUND_TRIP_SIZES_USD = [50, 100, 500, 1000] as const;

/**
 * Network fee estimate per sale: the base fee for one signature (read live) plus the recent priority fee (read live,
 * micro-lamports per compute unit) times this compute budget. The budget is an assumption: a Jupiter sale usually
 * uses less than this, so the estimate leans high.
 */
export const SALE_COMPUTE_UNITS_ASSUMED = 300_000;

/**
 * The share card's percentage: % real as a whole number, rounded down (72.9 -> 72), and 100 when the quote beat the
 * screen price (shown as "≈100"). The server builds the share payload with this; a client can use it too.
 */
export function sharePctOf(pctRealValue: number, priceLag: boolean): number {
  return priceLag ? 100 : Math.max(0, Math.min(100, Math.floor(pctRealValue + 1e-9)));
}
