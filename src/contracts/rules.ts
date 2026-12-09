/**
 * Rule constants shared by the contracts, the engine and the "How we calculate" page. Browser-safe (no zod): the How
 * page prints these numbers, so the page and the engine can never disagree.
 */
import { USDC_MINT, USDT_MINT, WSOL_MINT } from "./constants";
import { pctRealWhole } from "./format";
import type { RoundTripCheck } from "./round-trip";

/**
 * A new request within this long of a wallet snapshot gets the same snapshot back (same id, same numbers). The app
 * offers Refresh only after it, so a press always brings fresh quotes.
 */
export const REPORT_TTL_MS = 30_000;

/** A full sale must keep at least this share of the screen price to count as "Sells in full" (the 95% line). */
export const SELLS_IN_FULL_LINE = 95;

/**
 * % real before the cap: what a sale pays as a share of the screen value, x 100. Over 100 means the quote beat a
 * lagging screen price. Null when there is nothing on screen to compare with.
 */
export function pctRealRaw(sellUsd: number, screenUsd: number): number | null {
  return screenUsd > 0 ? (sellUsd / screenUsd) * 100 : null;
}

/**
 * The money a sale could reach in a token's pool: the pool's reserve, never more than the token's liquidity
 * (CoinGecko's total for the token, the Liquidity on Check). The pool's reserve counts both of its tokens at the last
 * price; a pool holding a token nobody buys can claim far more than anyone could get out of it. Null when neither is
 * known. The engine's lines, the wallet, the token page's Pool size tile and Check all use this one rule.
 */
export function poolMoneyForSale(poolReserveUsd: number | null, liquidityUsd: number | null): number | null {
  const ok = (v: number | null): v is number => v !== null && Number.isFinite(v) && v >= 0;
  if (ok(poolReserveUsd) && ok(liquidityUsd)) return Math.min(poolReserveUsd, liquidityUsd);
  return ok(poolReserveUsd) ? poolReserveUsd : ok(liquidityUsd) ? liquidityUsd : null;
}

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
 * Tiny bags: a bag worth less than this on screen is never flagged. Its whole sale IS the
 * probe, so there is no separate small sale to compare with: the cross-check is `not_checked` (`not_applicable`) and
 * the gap simply counts in "Price slips as you sell".
 */
export const CROSS_CHECK_MIN_BAG_USD = CROSS_CHECK_PROBE_USD;

/**
 * The cross-check verdict from two unit prices (USD per whole token), shared by the engine and the contract checks.
 * `abovePct` is how much higher the higher price is than the lower one (null when the probe got nothing at all).
 */
export function crossCheckVerdict(
  coingeckoUnitUsd: number,
  probeUnitUsd: number,
): { kind: "agree" | "screen_above" | "quote_above"; abovePct: number | null } {
  const line = 1 + CROSS_CHECK_LINE_PCT / 100;
  if (coingeckoUnitUsd > probeUnitUsd * line)
    return { kind: "screen_above", abovePct: probeUnitUsd > 0 ? (coingeckoUnitUsd / probeUnitUsd - 1) * 100 : null };
  if (probeUnitUsd > coingeckoUnitUsd * line)
    return { kind: "quote_above", abovePct: (probeUnitUsd / coingeckoUnitUsd - 1) * 100 };
  return { kind: "agree", abovePct: null };
}

/**
 * The cross-check rule in plain English, for the "How we calculate" page, as a lead, two cases and a note. Built from
 * the constants above; each case head names the case.
 */
export const CROSS_CHECK_RULE_PARTS = {
  lead:
    `"On screen" is always the CoinGecko price times your amount. We also ask Jupiter what a tiny sale gets right now: ` +
    `$${CROSS_CHECK_PROBE_USD}, or the whole bag if it is worth less.`,
  screenAbove: {
    head: `CoinGecko more than ${CROSS_CHECK_LINE_PCT}% above the tiny sale`,
    body: `We flag the token and say so. The difference stays in "Price slips as you sell".`,
  },
  quoteAbove: {
    head: `The tiny sale more than ${CROSS_CHECK_LINE_PCT}% above CoinGecko`,
    body: "The screen price is behind, and a sale that beats it shows as about 100%.",
  },
  note:
    `A bag worth less than $${CROSS_CHECK_MIN_BAG_USD} on screen is not flagged: its whole sale is the tiny sale, and its ` +
    `gap counts in "Price slips as you sell".`,
} as const;

/**
 * Dust line. A row worth less than this on screen (USD, at the CoinGecko price) is not quoted: its quote is
 * `not_quoted: dust`, its status is Not checked and it stays out of the totals. Jupiter often finds no route for
 * amounts this small, which would wrongly read as "No buyers".
 */
export const DUST_LINE_USD = 0.01;

/**
 * "What we see" says the 24h move on screen only when the rows with no known 24h change hold at most this share of
 * the on-screen value; past it, the move would describe too little of the wallet.
 */
export const CHANGE_24H_MISSING_MAX_SHARE = 0.1;

/** The movers of the 24h move are named only when together they make up at least this share of it (in percent). */
export const CHANGE_24H_MOVERS_MIN_PCT = 50;

/** Naming movers stops once the named ones make up this share of the 24h move (in percent). */
export const CHANGE_24H_MOVERS_ENOUGH_PCT = 90;

/** A token that adds less than this share of the 24h move (in percent) is never named as a mover. */
export const CHANGE_24H_MOVER_MIN_ADD_PCT = 5;

/**
 * Dead vs No buyers, for a row whose full sale found no route:
 *  - Dead when CoinGecko lists no pool for the token, or when its best pool (the largest reserve) holds under
 *    DEAD_RESERVE_USD AND traded under DEAD_VOLUME_24H_USD in the last 24 hours.
 *  - No buyers otherwise: a pool still holds real money, but no route came back right now.
 */
export const DEAD_RESERVE_USD = 100;
export const DEAD_VOLUME_24H_USD = 1;

/**
 * Flags on the token page and in "What we see": a pool younger than NEW_POOL_HOURS, the top 10 wallets holding
 * TOP10_FLAG_PCT or more of the supply, and the creator holding CREATOR_FLAG_PCT or more. The engine words its lines
 * with these, and the token page's tiles show their captions with the same checks, so the two never disagree.
 */
export const NEW_POOL_HOURS = 48;
export const TOP10_FLAG_PCT = 50;
export const CREATOR_FLAG_PCT = 10;
export const poolIsNew = (hours: number) => hours < NEW_POOL_HOURS;
export const top10IsHigh = (pct: number) => pct >= TOP10_FLAG_PCT;
export const creatorIsHigh = (pct: number) => pct >= CREATOR_FLAG_PCT;

/** Check's verdict: a price that moved this much (up or down, in percent) in 24 hours stands out. */
export const PRICE_MOVE_FLAG_PCT = 50;
export const priceMoveIsBig = (pct: number) => Math.abs(pct) >= PRICE_MOVE_FLAG_PCT;

/** How many checks Check's verdict runs, and the rule behind each, in one sentence. */
export const TOKEN_CHECK_COUNT = 7;
export const TOKEN_CHECK_RULES_TEXT =
  `A check stands out when the pool is under ${NEW_POOL_HOURS} hours old, the price moved ${PRICE_MOVE_FLAG_PCT}% or more ` +
  `in 24 hours, the top 10 wallets hold ${TOP10_FLAG_PCT}% or more, the creator holds ${CREATOR_FLAG_PCT}% or more, ` +
  "the name copies a bigger coin, the token takes its own fee each time it moves, or someone can still make more of it or freeze wallets.";

/**
 * The 24-hour price path on the token page: the dashed full-sale line shows only when the whole-bag sale's price per
 * token is more than this share (in percent) away from the screen price.
 */
export const PRICE_PATH_SALE_MIN_GAP_PCT = 1;
/** Fewer candles than this in the last 24 hours, and the price path is left out. */
export const PRICE_PATH_MIN_CANDLES = 4;

/** Slippage sent with every quote. It sets the minimum the swap would accept; it does not change the quoted amount. */
export const QUOTE_SLIPPAGE_BPS = 50;

/**
 * Refresh targets per source, in seconds (the caching plan in docs/ARCHITECTURE.md). Freshness is judged by these.
 * Jupiter's is 40 s, not less: a snapshot is shown for REPORT_TTL_MS (30 s) before Refresh is offered, so a shorter
 * target would be missed on every page while there is nothing newer to get, and Live would be a word, not a fact.
 */
export const FRESHNESS_TTL_SEC = { coingecko: 60, jupiter: 40, solana_rpc: 30 } as const;

/**
 * How long a CoinGecko price is reused, in seconds: half its refresh target. A price goes into a wallet snapshot, and
 * a snapshot is what every screen shows for REPORT_TTL_MS before Refresh is offered. Reusing a price for the whole
 * target would put a 50-second-old price on a page that has just loaded, and it would read Recent a few seconds
 * later with nothing newer to get. Half the target plus the snapshot's time adds up to the target, so a price stays
 * Live until a refresh could bring a newer one.
 */
export const PRICE_CACHE_SEC = FRESHNESS_TTL_SEC.coingecko / 2;

/**
 * How long a Jupiter quote is reused, in seconds: what is left of its refresh target after the 30 s a snapshot is
 * shown, so 10 s. A quote can already be this old when it goes into a snapshot, and the two together stay inside the
 * target, so a page that has just loaded reads Live until a refresh could bring a newer quote. Reused for longer, a
 * quote would pass its target on a page nobody can refresh yet; reused for less, a second Check of the same token
 * seconds later would ask Jupiter again for the same answer.
 */
export const QUOTE_CACHE_SEC = FRESHNESS_TTL_SEC.jupiter - REPORT_TTL_MS / 1000;

/** How long the slower CoinGecko facts are kept, in seconds: pool facts and the coin list (the lookalike reference). */
export const CACHE_TTL_SEC = { pools: 3_600, coinList: 86_400 } as const;

/** Exit-door curve: how many quote sizes the engine samples (the sizes below plus the probe), and the allowed range. */
export const CURVE_POINTS_TARGET = 17;
export const CURVE_POINTS_MIN = 2;
export const CURVE_POINTS_MAX = 24;
/** The curve's sizes as a share of the bag (percent). The cross-check probe is added in its place by size. */
export const CURVE_SIZES_PCT = [1, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 100] as const;

/** "Check before you buy": the amounts (USD) every check quotes, plus the one the person typed. */
export const ROUND_TRIP_SIZES_USD = [50, 100, 500, 1000] as const;

/**
 * A round trip's line in "What we see": SELLS_IN_FULL_LINE% or more back reads good, under ROUND_TRIP_BAD_LINE% bad,
 * and a warning in between.
 */
export const ROUND_TRIP_BAD_LINE = 80;
export const roundTripTone = (comesBackPct: number): "good" | "warn" | "bad" =>
  comesBackPct >= SELLS_IN_FULL_LINE ? "good" : comesBackPct >= ROUND_TRIP_BAD_LINE ? "warn" : "bad";

/** The round trip buys with USDC, so USDC's own has nothing to quote: every row is `not_quoted: same_as_base`. */
export const roundTripNothingToCheck = (c: Pick<RoundTripCheck, "rows">): boolean =>
  c.rows.every((r) => r.buy.kind === "not_quoted" && r.buy.reason === "same_as_base");

/**
 * Network fee estimate per sale: the base fee for one signature (read live) plus the recent priority fee (read live,
 * micro-lamports per compute unit) times this compute budget. The budget is an assumption: a Jupiter sale usually
 * uses less than this, so the estimate leans high.
 */
export const SALE_COMPUTE_UNITS_ASSUMED = 300_000;

/**
 * The share card's percentage, the number a share link carries: % real as a whole number (72.9 -> 72), and 100 when
 * the quote beat the screen price (the link's about mark then makes it "≈100"). The server builds the share payload
 * with this; a client can use it too.
 */
export function sharePctOf(pctRealValue: number, priceLag: boolean): number {
  return priceLag ? 100 : pctRealWhole(pctRealValue);
}

// ---------------------------------------------------------------- Watch (alerts by web push)

/** A watch keeps its newest alerts, at most this many (WatchState.alerts, newest first). */
export const WATCH_ALERTS_MAX = 20;
/**
 * A watch id: 22 to 64 URL-safe characters (the server makes 24). The contract's WatchId uses it, and so does the
 * browser when it reads the ids this device keeps (no zod there).
 */
export const WATCH_ID_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;
/** How often the server checks each watched wallet, by default. The server's WatchConfig says what it uses. */
export const WATCH_CHECK_EVERY_MINUTES = 5;
/** "Pool drops by half": the money in a token's pools (CoinGecko's total reserve) falls by at least this much... */
export const WATCH_POOL_DROP_PCT = 50;
/** ...within this many minutes. */
export const WATCH_POOL_WINDOW_MINUTES = 60;
/**
 * Pools holding less than this count as almost empty (the Dead rule's line): a drop that ends under it is
 * `pool_emptied`, and pools already under it are not watched for drops.
 */
export const WATCH_POOL_EMPTY_USD = DEAD_RESERVE_USD;
/** Token alerts are only for bags worth at least this on screen (when last seen with a price). */
export const WATCH_MIN_BAG_USD = 1;
/**
 * A full sale that starts or stops finding a route must stay that way for this many checks in a row to alert; so must
 * a token gone from the wallet, or a wallet under WATCH_MIN_BAG_USD (complete checks only).
 */
export const WATCH_CONFIRM_CHECKS = 2;
/**
 * "This wallet is now empty" (wallet_emptied): the wallet held at least this much on screen at the check before, and
 * now holds under WATCH_MIN_BAG_USD in all.
 */
export const WATCH_EMPTIED_FROM_USD = 10;
/** The same alert (kind and token, or kind and wallet) is not sent again within this long. */
export const WATCH_COOL_DOWN_MINUTES = 360;
/** A % real alert needs a complete check in which rows we could not quote hold under this share of the screen value. */
export const WATCH_PCT_MAX_UNCHECKED_PCT = 5;
/** Test pushes: at most one per watch in this many seconds. */
export const WATCH_TEST_EVERY_SEC = 60;
/** The test push's body (spec). */
export const WATCH_TEST_TEXT = "Test alert: alerts from Lowtide will look like this.";
/** Every push is titled this (spec). */
export const WATCH_PUSH_TITLE = "Lowtide";

/** The alert rules in plain English, for the Watch screen and the "How we calculate" page. Built from the constants. */
export const WATCH_RULE_TEXT = {
  noBuyers:
    `When selling your whole bag of a token stops finding a route (no buyers right now), and when it finds one again. ` +
    `It must hold for ${WATCH_CONFIRM_CHECKS} checks in a row.`,
  poolDropsByHalf:
    `When the money in a token’s pools falls by ${WATCH_POOL_DROP_PCT}% or more within ${WATCH_POOL_WINDOW_MINUTES} minutes ` +
    `(CoinGecko). Under $${WATCH_POOL_EMPTY_USD} counts as almost empty.`,
  pctRealBelow: "When the share of your screen value that a sale gets right now falls under your line.",
  tokensLeave:
    `When a token you held leaves this wallet (none of it is left), and when the whole wallet drops from at least ` +
    `$${WATCH_EMPTIED_FROM_USD} to under $${WATCH_MIN_BAG_USD} on screen. It must hold for ${WATCH_CONFIRM_CHECKS} checks in a row.`,
  quietHours: "During quiet hours (UTC) alerts still appear in your list, but no notification is sent.",
  common:
    `Only tokens worth at least $${WATCH_MIN_BAG_USD} on screen. The first check sets the starting point; the same alert ` +
    `is not repeated within ${WATCH_COOL_DOWN_MINUTES / 60} hours.`,
} as const;

// ---------------------------------------------------------------- Check's market lists (trending and new pools)

/** Each market list on Check shows at most this many tokens. */
export const MARKET_LIST_ROWS = 6;
/** Base tokens the market lists leave out: wrapped SOL, USDC and USDT (the money side of most pools). */
export const MARKET_LIST_SKIP_MINTS: ReadonlySet<string> = new Set([WSOL_MINT, USDC_MINT, USDT_MINT]);
/** The same three by symbol, so a copy under another address is left out too. */
export const MARKET_LIST_SKIP_SYMBOLS: ReadonlySet<string> = new Set(["sol", "wsol", "usdc", "usdt"]);

/**
 * A token name or symbol that reads as a number or a percentage ("34%", "100", "$5", "1,000"): the lists leave such
 * tokens out, since the name would read like one of our own figures.
 */
export function readsAsNumber(s: string): boolean {
  const t = s.normalize("NFKC").trim();
  return /^[+\-−$\s]*\d[\d,.\s]*%?$/.test(t) || /^%+$/.test(t);
}

/** Whether a market list leaves this base token out (SOL, USDC, USDT, or a name that reads as a number). */
export function marketListSkips(t: { mint: string; symbol: string; name: string }): boolean {
  return (
    MARKET_LIST_SKIP_MINTS.has(t.mint) ||
    MARKET_LIST_SKIP_SYMBOLS.has(t.symbol.trim().toLowerCase()) ||
    readsAsNumber(t.symbol) ||
    readsAsNumber(t.name)
  );
}
