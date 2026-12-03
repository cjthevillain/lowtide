/**
 * The words the UI uses for contract values, in one place so the app, the landing and the "How we
 * calculate" page say the same thing. Plain English, no advice words, no "safe".
 */
import type { SourceId, UnknownReason } from './primitives';
import { CROSS_CHECK_PROBE_USD, DEAD_RESERVE_USD, DEAD_VOLUME_24H_USD, DUST_LINE_USD } from './rules';
import type { SourceStatus } from './source-health';
import type { ExitDoor, StatusPill } from './wallet-report';

export const NOT_AVAILABLE = 'Not available';

export const STATUS_LABEL: Record<StatusPill, string> = {
  sells_in_full: 'Sells in full',
  price_slips: 'Price slips',
  no_buyers: 'No buyers',
  dead: 'Dead',
  lookalike: 'Lookalike',
  unavailable: NOT_AVAILABLE,
  checking: 'Checking',
  not_checked: 'Not checked',
};

/** Pill colour per status (design tokens: up / warn / down / neutral). */
export const STATUS_TONE: Record<StatusPill, 'up' | 'warn' | 'down' | 'neutral'> = {
  sells_in_full: 'up',
  price_slips: 'warn',
  no_buyers: 'down',
  dead: 'neutral',
  lookalike: 'down',
  unavailable: 'neutral',
  checking: 'neutral',
  not_checked: 'neutral',
};

/** "Status words" on the How we calculate page. */
export const STATUS_MEANING: Record<StatusPill, string> = {
  sells_in_full: 'A full sale keeps 95% or more of the screen price.',
  price_slips: 'A full sale keeps less than 95%. The price moves as you sell.',
  no_buyers: 'We asked for a sell quote and no route came back, but a pool still holds money.',
  dead: `No route came back, and there is no pool, or the best pool holds under $${DEAD_RESERVE_USD} and traded under $${DEAD_VOLUME_24H_USD} in 24 hours.`,
  lookalike: 'Same name or symbol as a bigger token at a different address, or as a big coin with no Solana address at all.',
  unavailable: 'We could not get a quote just now. This is not the same as no buyers.',
  checking: 'The sell quote is still on its way.',
  not_checked: `We did not ask for a quote: it is worth under $${DUST_LINE_USD} on screen, or the account is frozen.`,
};

export const EXIT_DOOR_LABEL: Record<ExitDoor['kind'], string> = {
  whole_bag: 'Whole bag',
  part_of_bag: 'Part of bag',
  none: 'None',
  unknown: NOT_AVAILABLE,
};

export const GAP_LABEL = {
  priceSlips: 'Price slips as you sell',
  noBuyers: 'No buyers right now',
} as const;

export const SOURCE_LABEL: Record<SourceId, string> = {
  coingecko: 'CoinGecko API',
  jupiter: 'Jupiter',
  solana_rpc: 'Solana RPC',
  lowtide: 'Worked out by Lowtide',
  example: 'Example amount',
};

/** Banner wording per source when it is not ok. */
export const SOURCE_NOUN: Record<Exclude<SourceId, 'lowtide' | 'example'>, string> = {
  coingecko: 'Prices',
  jupiter: 'Sell quotes',
  solana_rpc: 'Balances',
};

export const SOURCE_STATUS_LABEL: Record<SourceStatus, string> = {
  ok: 'Live',
  slow: 'Slow right now',
  degraded: 'Partly down',
  down: 'Down right now',
  unknown: 'Not checked yet',
};

/** Short note after "Not available" for each reason. */
export const UNKNOWN_NOTE: Record<UnknownReason, string> = {
  not_listed: 'The price source does not list this token.',
  no_price: 'No price for this token right now.',
  source_error: 'The source answered with an error.',
  rate_limited: 'The source is busy. Try again in a minute.',
  timeout: 'The source did not answer in time.',
  stale: 'The last value is too old to show.',
  not_requested: 'Not checked for this token.',
  not_applicable: 'Does not apply here.',
  not_recorded: 'Not part of this recorded example.',
  not_implemented: 'Coming soon.',
  pending: 'Still checking.',
};

export const PRICE_LAG_NOTE = 'The quote beat the screen price, so the price on screen is behind. Shown as about 100%.';

/** Short badge for a row with `screenAboveSmallSale` (the cross-check flag; the full line is in its "What we see"). */
export const SCREEN_ABOVE_SMALL_SALE_LABEL = `Screen price above a $${CROSS_CHECK_PROBE_USD} sale`;
