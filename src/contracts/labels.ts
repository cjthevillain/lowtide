/**
 * The words the UI uses for contract values, in one place so the app, the landing and the "How we
 * calculate" page say the same thing. Plain English, no advice words, no "safe".
 */
import type { SourceId, UnknownReason } from "./primitives";
import { CROSS_CHECK_PROBE_USD, DEAD_RESERVE_USD, DEAD_VOLUME_24H_USD, DUST_LINE_USD } from "./rules";
import type { SourceStatus } from "./source-health";
import type { ExitDoor, StatusPill } from "./wallet-report";

export const NOT_AVAILABLE = "Not available";

export const STATUS_LABEL: Record<StatusPill, string> = {
  sells_in_full: "Sells in full",
  price_slips: "Price slips",
  no_buyers: "No buyers",
  dead: "Dead",
  lookalike: "Lookalike",
  unavailable: NOT_AVAILABLE,
  checking: "Checking",
  not_checked: "Not checked",
};

/** Pill colour per status (design tokens: up / warn / down / neutral). */
export const STATUS_TONE: Record<StatusPill, "up" | "warn" | "down" | "neutral"> = {
  sells_in_full: "up",
  price_slips: "warn",
  no_buyers: "down",
  dead: "neutral",
  lookalike: "down",
  unavailable: "neutral",
  checking: "neutral",
  not_checked: "neutral",
};

/** "Status words" on the How we calculate page. */
export const STATUS_MEANING: Record<StatusPill, string> = {
  sells_in_full: "A full sale keeps 95% or more of the screen price.",
  price_slips: "A full sale keeps less than 95%. The price moves as you sell.",
  no_buyers: "We asked for a sell quote and no buyer came back, but a pool still has money to sell into.",
  dead: `No buyer came back, and there is no pool, or the best pool has under $${DEAD_RESERVE_USD} and traded under $${DEAD_VOLUME_24H_USD} in 24 hours.`,
  lookalike:
    "Same name or symbol as a bigger token at a different address, or as a big coin with no Solana address at all.",
  unavailable: "We could not get a quote just now. This is not the same as no buyers.",
  checking: "The sell quote is still on its way.",
  not_checked: `We did not ask for a quote: it is worth under $${DUST_LINE_USD} on screen, or the account is frozen.`,
};

/**
 * Jupiter's TOKEN_NOT_TRADABLE (`noRouteReason: 'not_tradable'`) in words. The status words do not change: such a
 * token still reads "No buyers right now". `sale` is the wallet and the token page; the rest are Check.
 */
export const NOT_TRADABLE_WORDS = {
  sale: (name: string) => `Jupiter marks ${name} as not tradable, so no sell quote came back.`,
  buy: "Jupiter marks this token as not tradable, so no buy quote came back.",
  sellBack: "Jupiter marks this token as not tradable, so nothing sells it back.",
  row: "Jupiter marks this token as not tradable.",
} as const;

/**
 * Check's round trip buys with USDC and sells back to USDC, so for USDC itself there is no trade to quote
 * (`not_quoted: same_as_base`). Said in place of the result, never as a failure.
 */
export const SAME_AS_BASE_LINE = "The round trip buys with USDC, so USDC has none to check.";

/** Under this much traded in 24 hours, an idle pool reads "nobody traded there"; from it, "only $0.42 traded there". */
export const IDLE_NOBODY_BELOW_USD = 0.01;

/**
 * A pool that claims money but did not trade (an idle pool: PoolSummary.idle, Holding.biggestPoolIdle), with the
 * figure already capped at the token's liquidity: "Its biggest pool has $22.93 to sell into, but nobody traded
 * there in the last 24 hours." `volume` is the 24h volume in words, or null when it is under IDLE_NOBODY_BELOW_USD.
 */
export function idlePoolWords(which: "biggest" | "largest", pool: string, volume: string | null): string {
  return `Its ${which} pool has ${pool} to sell into, but ${volume === null ? "nobody" : `only ${volume}`} traded there in the last 24 hours.`;
}

/** The second line under an idle pool's figure (the token page's Pool size tile, Check's largest pools). */
export const IDLE_POOL_LABEL = "No trades in 24h";

export const EXIT_DOOR_LABEL: Record<ExitDoor["kind"], string> = {
  whole_bag: "Whole bag",
  part_of_bag: "Part of bag",
  none: "None",
  unknown: NOT_AVAILABLE,
};

export const GAP_LABEL = {
  priceSlips: "Price slips as you sell",
  noBuyers: "No buyers right now",
} as const;

export const SOURCE_LABEL: Record<SourceId, string> = {
  coingecko: "CoinGecko API",
  jupiter: "Jupiter",
  solana_rpc: "Solana RPC",
  lowtide: "Worked out by Lowtide",
  example: "Example amount",
};

/** Banner wording per source when it is not ok. */
export const SOURCE_NOUN: Record<Exclude<SourceId, "lowtide" | "example">, string> = {
  coingecko: "Prices",
  jupiter: "Sell quotes",
  solana_rpc: "Balances",
};

export const SOURCE_STATUS_LABEL: Record<SourceStatus, string> = {
  ok: "Live",
  slow: "Slow right now",
  degraded: "Partly down",
  down: "Down right now",
  unknown: "Not checked yet",
};

/** Short note after "Not available" for each reason. */
export const UNKNOWN_NOTE: Record<UnknownReason, string> = {
  not_listed: "The price source does not list this token.",
  no_price: "No price for this token right now.",
  source_error: "The source answered with an error.",
  rate_limited: "The source is busy. Try again in a minute.",
  timeout: "The source did not answer in time.",
  stale: "The last value is too old to show.",
  not_requested: "Not checked for this token.",
  not_applicable: "Does not apply here.",
  not_recorded: "Not part of this recorded example.",
  not_implemented: "Coming soon.",
  pending: "Still checking.",
};

export const PRICE_LAG_NOTE = "The quote beat the screen price, so the price on screen is behind. Shown as about 100%.";

/** Short badge for a row with `screenAboveSmallSale` (the cross-check flag; the full line is in its "What we see"). */
export const SCREEN_ABOVE_SMALL_SALE_LABEL = `Screen price above a $${CROSS_CHECK_PROBE_USD} sale`;

/**
 * The server's CoinGecko key is the problem (CoinGeckoKeyStatus): the CoinGecko source's health line (the Sources
 * sheet, /api/health) and the API's error message. Never the key itself.
 */
export const KEY_PROBLEM_WORDS = {
  missing: "No API key is set, so prices can’t load.",
  rejected: "CoinGecko didn’t accept the API key, so prices can’t load.",
} as const;

/** "2,803": counts in the plain words, with thousands separators. */
const countWords = (n: number) => n.toLocaleString("en-US");

/** A wallet with more token rows than one report carries (too_many_accounts): a size limit, not an outage. */
export const tooManyAccountsWords = (found: number, limit: number) =>
  `This wallet has ${countWords(found)} token accounts, and Lowtide reads up to ${countWords(limit)} on the public Solana RPC. It’s a size limit, not an outage.`;
