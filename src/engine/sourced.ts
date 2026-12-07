/**
 * What every payload builder says about a sourced value: its time as ISO UTC, the unknown reason a failed source
 * call gives, and how fresh a source's newest value is.
 */
import type { ExternalSource, Freshness, SourceErrorCode, UnknownReason } from "@/contracts";
import { FRESHNESS_TTL_SEC } from "@/contracts/rules";

export const iso = (ms: number) => new Date(ms).toISOString();

export function errorReason(e: SourceErrorCode): UnknownReason {
  return e === "rate_limited" ? "rate_limited" : e === "timeout" ? "timeout" : "source_error";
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
