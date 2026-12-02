/**
 * The rules that turn measured numbers into statuses, cross-checks and exit doors. Pure functions with no I/O, used
 * by the engine and by the fixture builder, so a recorded example and a live report follow the same rules. The
 * thresholds live in src/contracts/rules.ts, where the "How we calculate" page reads them too.
 */
import type { CrossCheck, ExitDoor, StatusPill, UnknownReason } from '@/contracts/client';
import {
  CROSS_CHECK_BAG_PCT,
  CROSS_CHECK_LINE_PCT,
  CROSS_CHECK_MAX_USD,
  CURVE_SIZES_PCT,
  DEAD_RESERVE_USD,
  DEAD_VOLUME_24H_USD,
  DUST_LINE_USD,
  SELLS_IN_FULL_LINE,
} from '@/contracts/rules';
import { pctOfRaw, rawForUsd, ratio, unitsOf } from './amounts';

/** What CoinGecko says about one pool: the money in it and what traded through it in 24 hours. */
export type PoolFacts = { reserveUsd: number | null; volume24hUsd: number | null };

/** The pool with the largest reserve, or null when there is none. */
export function bestPool(pools: PoolFacts[]): PoolFacts | null {
  let best: PoolFacts | null = null;
  for (const p of pools) if (!best || (p.reserveUsd ?? -1) > (best.reserveUsd ?? -1)) best = p;
  return best;
}

/**
 * Dead vs No buyers, for a row whose full sale found no route (rules.ts):
 *  - no pool at all                                       -> dead
 *  - best pool reserve < $100 AND 24h volume < $1         -> dead (a missing volume counts as none)
 *  - anything else (a pool still holds money, or the reserve is unknown) -> no_buyers
 */
export function noRouteStatus(best: PoolFacts | null): 'dead' | 'no_buyers' {
  if (!best) return 'dead';
  const empty = best.reserveUsd !== null && best.reserveUsd < DEAD_RESERVE_USD;
  const idle = (best.volume24hUsd ?? 0) < DEAD_VOLUME_24H_USD;
  return empty && idle ? 'dead' : 'no_buyers';
}

/** Under the dust line a row is not quoted (Not checked). */
export const isDust = (onScreenUsd: number) => onScreenUsd < DUST_LINE_USD;

/** Status of a row whose full sale found a route, from its raw % real (uncapped). */
export const routedStatus = (pctRaw: number): Extract<StatusPill, 'sells_in_full' | 'price_slips'> =>
  pctRaw >= SELLS_IN_FULL_LINE ? 'sells_in_full' : 'price_slips';

/** Raw amount of the cross-check sale: 1% of the bag, at most $50 at the CoinGecko price, at least 1 raw unit. */
export function crossCheckRaw(raw: bigint, decimals: number, unitPriceUsd: number): bigint {
  if (raw <= 0n) return 0n;
  let small = pctOfRaw(raw, CROSS_CHECK_BAG_PCT);
  const cap = rawForUsd(CROSS_CHECK_MAX_USD, unitPriceUsd, decimals);
  if (cap > 0n && small > cap) small = cap;
  return small > 0n ? small : 1n;
}

/** Unit price (USD per whole token) paid by a quote. */
export function unitPriceOf(inRaw: bigint, inDecimals: number, outUsd: number): number {
  const units = unitsOf(inRaw, inDecimals);
  return units > 0 ? outUsd / units : Number.NaN;
}

/**
 * Compare the CoinGecko unit price with a small sale's unit price. Beyond CROSS_CHECK_LINE_PCT they disagree and the
 * row shows the LOWER of the two. `diffPct` is the small sale relative to CoinGecko (negative: the sale pays less).
 */
export function compareUnitPrices(coingeckoUnitUsd: number, smallQuoteUnitUsd: number, at: string): Extract<CrossCheck, { kind: 'agree' | 'disagree' }> {
  const diffPct = ((smallQuoteUnitUsd - coingeckoUnitUsd) / coingeckoUnitUsd) * 100;
  return Math.abs(diffPct) > CROSS_CHECK_LINE_PCT
    ? { kind: 'disagree', coingeckoUnitUsd, smallQuoteUnitUsd, diffPct, at, shown: 'lower' }
    : { kind: 'agree', coingeckoUnitUsd, smallQuoteUnitUsd, diffPct, at };
}

/** The unit price a row shows: CoinGecko's, or the lower of the two when they disagree. */
export function shownUnitPrice(coingeckoUnitUsd: number, cc: CrossCheck): { price: number; from: 'coingecko' | 'jupiter' } {
  if (cc.kind === 'disagree' && cc.smallQuoteUnitUsd < cc.coingeckoUnitUsd) return { price: cc.smallQuoteUnitUsd, from: 'jupiter' };
  return { price: coingeckoUnitUsd, from: 'coingecko' };
}

/** One sampled sale size for the exit door: what it is worth on screen and what came back. */
export type DoorSample = {
  pctOfBag: number;
  amountRaw: bigint;
  screenUsd: number;
  outcome: 'quoted' | 'no_route' | 'error';
  /** received / screen value x 100; null for an error. */
  keepsPct: number | null;
  at: string;
  errorReason?: UnknownReason;
};

/**
 * Exit door from the sampled sizes of ONE snapshot (rules: the largest sampled size that keeps the 95% line).
 *  - the full sale keeps the line                -> whole_bag
 *  - the full sale has no route                  -> none
 *  - a smaller size keeps it                     -> part_of_bag (measured when `placeDoor`, else null: the wallet
 *                                                   report samples only one small size, which places no door)
 *  - no sampled size keeps it                    -> none
 *  - the full sale failed, or no smaller size was measured -> unknown
 */
export function exitDoorOf(samples: DoorSample[], placeDoor: boolean): ExitDoor {
  const sorted = [...samples].sort((a, b) => a.pctOfBag - b.pctOfBag);
  const full = sorted.find((s) => s.pctOfBag === 100);
  if (!full) return { kind: 'unknown', reason: 'not_requested' };
  if (full.outcome === 'error') return { kind: 'unknown', reason: full.errorReason ?? 'source_error' };
  if (full.outcome === 'no_route') return { kind: 'none', source: 'jupiter', at: full.at };
  if ((full.keepsPct ?? 0) >= SELLS_IN_FULL_LINE) return { kind: 'whole_bag', source: 'jupiter', at: full.at };
  const smaller = sorted.filter((s) => s.pctOfBag < 100);
  const passing = smaller.filter((s) => s.outcome === 'quoted' && (s.keepsPct ?? 0) >= SELLS_IN_FULL_LINE);
  const door = passing.at(-1);
  if (door) {
    return {
      kind: 'part_of_bag',
      source: 'jupiter',
      at: door.at,
      measured: placeDoor ? { amountRaw: door.amountRaw.toString(), usd: door.screenUsd, pctOfBag: door.pctOfBag } : null,
    };
  }
  const measured = smaller.filter((s) => s.outcome !== 'error');
  if (!measured.length) return { kind: 'unknown', reason: smaller[0]?.errorReason ?? 'not_requested' };
  return { kind: 'none', source: 'jupiter', at: full.at };
}

/** Share of the bag a raw amount is, in percent. */
export const pctOfBag = (part: bigint, whole: bigint) => (whole > 0n ? ratio(part * 100n, whole) : 0);

/**
 * The exit-door curve's sizes: the cross-check size first, then CURVE_SIZES_PCT of the bag, each strictly larger than
 * the one before, ending at the whole bag. Tiny bags collapse to fewer points.
 */
export function curvePlan(raw: bigint, small: bigint): { raw: bigint; pctOfBag: number }[] {
  const out: { raw: bigint; pctOfBag: number }[] = [];
  const push = (r: bigint) => {
    if (r <= 0n || r > raw) return;
    if (out.length && r <= out.at(-1)!.raw) return;
    out.push({ raw: r, pctOfBag: r === raw ? 100 : Math.min(pctOfBag(r, raw), 99.999) });
  };
  push(small);
  for (const p of CURVE_SIZES_PCT) push(p === 100 ? raw : pctOfRaw(raw, p));
  if (out.at(-1)?.raw !== raw) push(raw);
  return out;
}
