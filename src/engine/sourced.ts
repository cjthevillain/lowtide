/**
 * What every payload builder says about a sourced value: its time as ISO UTC, the unknown reason a failed source
 * call gives, and how fresh a source's values are.
 */
import type { ExternalSource, Freshness, SourceErrorCode, UnknownReason } from "@/contracts";
import { FRESHNESS_TTL_SEC } from "@/contracts/rules";

export const iso = (ms: number) => new Date(ms).toISOString();

export function errorReason(e: SourceErrorCode): UnknownReason {
  return e === "rate_limited" ? "rate_limited" : e === "timeout" ? "timeout" : "source_error";
}

/**
 * When CoinGecko was read, as a screen's freshness judges it. CoinGecko's refresh target is the prices' target, so the
 * oldest price on the screen decides: the newest would let one fresh price hide an old one beside it. The slower
 * facts (token data, pools, holders, candles) are kept for minutes on purpose and would read late against a price
 * target, so they count only when the screen has no price read at all (then the newest of them).
 */
export function coingeckoReadAt(priceTimes: number[], slowerTimes: number[] = []): number | null {
  if (priceTimes.length) return Math.min(...priceTimes);
  return slowerTimes.length ? Math.max(...slowerTimes) : null;
}

/**
 * When Jupiter was read, as a screen's freshness judges it: the oldest quote on the screen. A quote can be reused, or
 * served from before when Jupiter turns calls away, so the newest would let one fresh quote hide an old one beside it.
 */
export function jupiterReadAt(quoteTimes: number[]): number | null {
  return quoteTimes.length ? Math.min(...quoteTimes) : null;
}

export function freshnessOf(source: ExternalSource, fetchedAt: number | null, now: number): Freshness {
  const ttl = FRESHNESS_TTL_SEC[source];
  if (fetchedAt === null) return { source, fetchedAt: null, targetTtlSec: ttl, state: "unknown" };
  const age = (now - fetchedAt) / 1000;
  return {
    source,
    fetchedAt: iso(fetchedAt),
    targetTtlSec: ttl,
    state: age <= ttl ? "live" : age <= ttl * 5 ? "recent" : "stale",
  };
}
