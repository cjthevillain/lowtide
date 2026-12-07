/**
 * The freshness label on every source: live up to its target age, recent up to five times it, stale after that, and
 * unknown when the source gave nothing. The edges are exact to the millisecond.
 */
import { describe, expect, it } from "vitest";
import { ExternalSource, Freshness } from "@/contracts";
import { FRESHNESS_TTL_SEC } from "@/contracts/rules";
import { freshnessOf } from "./sourced";

const NOW = Date.parse("2026-12-02T14:01:30.000Z");

describe.each(ExternalSource.options)("freshnessOf(%s)", (source) => {
  const ttlMs = FRESHNESS_TTL_SEC[source] * 1000;

  it.each([
    ["just read", 0, "live"],
    ["half its target age", ttlMs / 2, "live"],
    ["exactly its target age", ttlMs, "live"],
    ["1 ms past its target age", ttlMs + 1, "recent"],
    ["exactly five times its target age", ttlMs * 5, "recent"],
    ["1 ms past five times its target age", ttlMs * 5 + 1, "stale"],
    ["an hour old", 3_600_000, "stale"],
  ] as const)("%s is %s", (_, ageMs, state) => {
    const f = freshnessOf(source, NOW - ageMs, NOW);
    expect(f).toEqual({
      source,
      fetchedAt: new Date(NOW - ageMs).toISOString(),
      targetTtlSec: FRESHNESS_TTL_SEC[source],
      state,
    });
    expect(Freshness.safeParse(f).success).toBe(true);
  });

  it("is unknown when the source gave no time", () => {
    const f = freshnessOf(source, null, NOW);
    expect(f).toEqual({ source, fetchedAt: null, targetTtlSec: FRESHNESS_TTL_SEC[source], state: "unknown" });
    expect(Freshness.safeParse(f).success).toBe(true);
  });
});
