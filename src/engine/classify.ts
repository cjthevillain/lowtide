/**
 * The rules that turn measured numbers into statuses, cross-checks and exit doors. Pure functions with no I/O, used
 * by the engine and by the fixture builder, so a recorded example and a live report follow the same rules. The
 * thresholds live in src/contracts/rules.ts, where the "How we calculate" page reads them too.
 */
import type { CrossCheck, ExitDoor, StatusPill, UnknownReason } from "@/contracts/client";
import {
  CROSS_CHECK_PROBE_USD,
  CURVE_SIZES_PCT,
  DEAD_RESERVE_USD,
  DEAD_VOLUME_24H_USD,
  DUST_LINE_USD,
  SELLS_IN_FULL_LINE,
  crossCheckVerdict,
} from "@/contracts/rules";
import { pctOfRaw, rawForUsd, ratio, unitsOf } from "./amounts";

/** What CoinGecko says about one pool: the money in it and what traded through it in 24 hours. */
export type PoolFacts = { reserveUsd: number | null; volume24hUsd: number | null };

/** The pool with the largest reserve, or null when there is none. */
export function bestPool<P extends PoolFacts>(pools: readonly P[]): P | null {
  let best: P | null = null;
  for (const p of pools) if (!best || (p.reserveUsd ?? -1) > (best.reserveUsd ?? -1)) best = p;
  return best;
}

/** A USD amount CoinGecko gives for a token's pools, and when it was read. */
export type Reserve = { usd: number; at: number };
/** A pool as CoinGecko names it for a token. */
export type ListedPool = PoolFacts & { address: string; at: number };

/** The token's liquidity (CoinGecko's total reserve for it) when it is a usable number: the figure Check shows. */
export function liquidityOf(r: { totalReserve: Reserve | null }): Reserve | null {
  const t = r.totalReserve;
  return t && Number.isFinite(t.usd) && t.usd >= 0 ? t : null;
}

/**
 * "All the money in this token's pools", for the line that says a screen value is bigger than it. CoinGecko has two
 * measures: the token's `total_reserve_in_usd` counts only this token's side of its pools, while a pool's
 * `reserve_in_usd` counts both of its tokens. So the token total can read below a single pool (Ted Crypto: $0.00000037
 * against a $0.0000008 pool), and the line would contradict "The biggest pool holds …". This takes the larger of the
 * token total and the sum of the pools CoinGecko names for the token (top pools and the pool list when read, each pool
 * once): both are CoinGecko's own numbers, and the result is never below the biggest of those pools. Null when neither
 * is known. (The Watch alerts keep comparing the token total with itself, unchanged.)
 */
export function poolMoneyOf(r: {
  totalReserve: Reserve | null;
  topPools: readonly ListedPool[];
  poolList: readonly ListedPool[] | null;
}): Reserve | null {
  const seen = new Set<string>();
  let sum = 0;
  let at = 0;
  let counted = 0;
  for (const p of [...r.topPools, ...(r.poolList ?? [])]) {
    if (seen.has(p.address)) continue;
    seen.add(p.address);
    if (p.reserveUsd === null || !Number.isFinite(p.reserveUsd) || p.reserveUsd < 0) continue;
    sum += p.reserveUsd;
    at = Math.max(at, p.at);
    counted++;
  }
  const total = liquidityOf(r);
  if (!counted) return total;
  return total && total.usd >= sum ? total : { usd: sum, at };
}

/**
 * Dead vs No buyers, for a row whose full sale found no route (rules.ts):
 *  - no pool at all                                       -> dead
 *  - best pool reserve < $100 AND 24h volume < $1         -> dead (a missing volume counts as none)
 *  - anything else (a pool still holds money, or the reserve is unknown) -> no_buyers
 */
export function noRouteStatus(best: PoolFacts | null): "dead" | "no_buyers" {
  if (!best) return "dead";
  const empty = best.reserveUsd !== null && best.reserveUsd < DEAD_RESERVE_USD;
  const idle = (best.volume24hUsd ?? 0) < DEAD_VOLUME_24H_USD;
  return empty && idle ? "dead" : "no_buyers";
}

/**
 * A pool that claims real money but does not trade: a reserve of DEAD_RESERVE_USD or more and a known 24h volume under
 * DEAD_VOLUME_24H_USD. Its reserve counts its tokens at the last price, which nobody may pay now. False when either
 * number is unknown.
 */
export function idlePool(p: { reserveUsd: number | null; volume24hUsd: number | null } | null): boolean {
  return (
    !!p &&
    p.reserveUsd !== null &&
    p.reserveUsd >= DEAD_RESERVE_USD &&
    p.volume24hUsd !== null &&
    p.volume24hUsd < DEAD_VOLUME_24H_USD
  );
}

/** Under the dust line a row is not quoted (Not checked). */
export const isDust = (onScreenUsd: number) => onScreenUsd < DUST_LINE_USD;

/** Status of a row whose full sale found a route, from its raw % real (uncapped). */
export const routedStatus = (pctRaw: number): Extract<StatusPill, "sells_in_full" | "price_slips"> =>
  pctRaw >= SELLS_IN_FULL_LINE ? "sells_in_full" : "price_slips";

/**
 * Raw amount of the cross-check probe: CROSS_CHECK_PROBE_USD at the CoinGecko price, or the whole bag when the bag is
 * worth less (then the probe IS the full sale). At least one raw unit.
 */
export function probeRaw(raw: bigint, decimals: number, unitPriceUsd: number): bigint {
  if (raw <= 0n) return 0n;
  if (!(unitPriceUsd > 0)) return raw;
  const probe = rawForUsd(CROSS_CHECK_PROBE_USD, unitPriceUsd, decimals);
  const atLeastOne = probe > 0n ? probe : 1n;
  return atLeastOne >= raw ? raw : atLeastOne;
}

/** Unit price (USD per whole token) paid by a quote. */
export function unitPriceOf(inRaw: bigint, inDecimals: number, outUsd: number): number {
  const units = unitsOf(inRaw, inDecimals);
  return units > 0 ? outUsd / units : Number.NaN;
}

/**
 * Compare the CoinGecko unit price with the probe sale's unit price (rules.ts, cross-check v2). The result never
 * changes the on-screen value: `screen_above` flags the row, `quote_above` says the screen price is behind.
 * `diffPct` is the probe relative to CoinGecko (negative: the probe gets less).
 */
export function compareUnitPrices(
  coingeckoUnitUsd: number,
  smallQuoteUnitUsd: number,
  at: string,
  probeUsd: number,
): Extract<CrossCheck, { kind: "agree" | "screen_above" | "quote_above" }> {
  const diffPct = ((smallQuoteUnitUsd - coingeckoUnitUsd) / coingeckoUnitUsd) * 100;
  const v = crossCheckVerdict(coingeckoUnitUsd, smallQuoteUnitUsd);
  const base = { coingeckoUnitUsd, smallQuoteUnitUsd, diffPct, at, probeUsd };
  if (v.kind === "screen_above") return { kind: "screen_above", ...base, abovePct: v.abovePct };
  if (v.kind === "quote_above") return { kind: "quote_above", ...base, abovePct: v.abovePct! };
  return { kind: "agree", ...base };
}

/** One sampled sale size for the exit door: what it is worth on screen and what came back. */
export type DoorSample = {
  pctOfBag: number;
  amountRaw: bigint;
  screenUsd: number;
  outcome: "quoted" | "no_route" | "error";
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
  if (!full) return { kind: "unknown", reason: "not_requested" };
  if (full.outcome === "error") return { kind: "unknown", reason: full.errorReason ?? "source_error" };
  if (full.outcome === "no_route") return { kind: "none", source: "jupiter", at: full.at };
  if ((full.keepsPct ?? 0) >= SELLS_IN_FULL_LINE) return { kind: "whole_bag", source: "jupiter", at: full.at };
  const smaller = sorted.filter((s) => s.pctOfBag < 100);
  const passing = smaller.filter((s) => s.outcome === "quoted" && (s.keepsPct ?? 0) >= SELLS_IN_FULL_LINE);
  const door = passing.at(-1);
  if (door) {
    return {
      kind: "part_of_bag",
      source: "jupiter",
      at: door.at,
      measured: placeDoor
        ? { amountRaw: door.amountRaw.toString(), usd: door.screenUsd, pctOfBag: door.pctOfBag }
        : null,
    };
  }
  const measured = smaller.filter((s) => s.outcome !== "error");
  if (!measured.length) return { kind: "unknown", reason: smaller[0]?.errorReason ?? "not_requested" };
  return { kind: "none", source: "jupiter", at: full.at };
}

/** Share of the bag a raw amount is, in percent. */
export const pctOfBag = (part: bigint, whole: bigint) => (whole > 0n ? ratio(part * 100n, whole) : 0);

/**
 * The exit-door curve's sizes: CURVE_SIZES_PCT of the bag plus the cross-check probe, in order of size, each strictly
 * larger than the one before, ending at the whole bag. Tiny bags collapse to fewer points.
 */
export function curvePlan(raw: bigint, probe: bigint): { raw: bigint; pctOfBag: number }[] {
  const sizes = [probe, ...CURVE_SIZES_PCT.map((p) => (p === 100 ? raw : pctOfRaw(raw, p))), raw].filter(
    (r) => r > 0n && r <= raw,
  );
  sizes.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const out: { raw: bigint; pctOfBag: number }[] = [];
  for (const r of sizes) {
    if (out.length && r <= out.at(-1)!.raw) continue;
    out.push({ raw: r, pctOfBag: r === raw ? 100 : Math.min(pctOfBag(r, raw), 99.999) });
  }
  return out;
}
