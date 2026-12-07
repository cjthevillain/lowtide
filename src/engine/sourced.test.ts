/**
 * The freshness label on every source: live up to its target age, recent up to five times it, stale after that, and
 * unknown when the source gave nothing. The edges are exact to the millisecond. Also which CoinGecko and Jupiter time a
 * screen is judged by, and how long a price or a quote may be reused so that a page that has just loaded reads Live.
 */
import { describe, expect, it } from "vitest";
import { ExternalSource, Freshness } from "@/contracts";
import { FRESHNESS_TTL_SEC, PRICE_CACHE_SEC, QUOTE_CACHE_SEC, REPORT_TTL_MS } from "@/contracts/rules";
import { coingeckoReadAt, freshnessOf, jupiterReadAt } from "./sourced";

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

describe("coingeckoReadAt: the CoinGecko time a screen's freshness is judged by", () => {
  it("is the oldest price, so one fresh price never hides an old one beside it", () => {
    expect(coingeckoReadAt([NOW - 5_000, NOW - 25_000, NOW - 1_000])).toBe(NOW - 25_000);
  });

  it("leaves out the slower facts while there is a price, even when they are older or newer", () => {
    expect(coingeckoReadAt([NOW - 10_000], [NOW - 600_000])).toBe(NOW - 10_000);
    expect(coingeckoReadAt([NOW - 10_000], [NOW])).toBe(NOW - 10_000);
  });

  it("uses the newest slower fact only when no price was read, and null when nothing was", () => {
    expect(coingeckoReadAt([], [NOW - 300_000, NOW - 40_000])).toBe(NOW - 40_000);
    expect(coingeckoReadAt([], [])).toBeNull();
    expect(coingeckoReadAt([])).toBeNull();
  });
});

describe("how long a CoinGecko price is reused", () => {
  const targetMs = FRESHNESS_TTL_SEC.coingecko * 1000;

  it("is half the refresh target", () => {
    expect(PRICE_CACHE_SEC).toBe(FRESHNESS_TTL_SEC.coingecko / 2);
  });

  it("plus the time a snapshot is shown before Refresh stays inside the target", () => {
    // The oldest a reused price can be when a refresh first could bring a newer one.
    expect(PRICE_CACHE_SEC * 1000 + REPORT_TTL_MS).toBeLessThanOrEqual(targetMs);
    expect(freshnessOf("coingecko", NOW - PRICE_CACHE_SEC * 1000 - REPORT_TTL_MS, NOW).state).toBe("live");
  });
});

describe("jupiterReadAt: the Jupiter time a screen's freshness is judged by", () => {
  it("is the oldest quote, so a fresh quote never hides a reused or rate-limited one beside it", () => {
    expect(jupiterReadAt([NOW - 2_000, NOW - 150_000, NOW - 1_000])).toBe(NOW - 150_000);
    expect(freshnessOf("jupiter", jupiterReadAt([NOW - 2_000, NOW - 250_000]), NOW).state).toBe("stale");
  });

  it("is null when no quote was read", () => {
    expect(jupiterReadAt([])).toBeNull();
  });
});

describe("how long a Jupiter quote is reused", () => {
  const targetMs = FRESHNESS_TTL_SEC.jupiter * 1000;

  it("is what the time a snapshot is shown leaves of the target: 10 s of 40 s", () => {
    expect(FRESHNESS_TTL_SEC.jupiter).toBe(40);
    expect(QUOTE_CACHE_SEC).toBe(10);
    expect(QUOTE_CACHE_SEC * 1000).toBe(targetMs - REPORT_TTL_MS);
  });

  it("is a real reuse, shorter than the target", () => {
    expect(QUOTE_CACHE_SEC).toBeGreaterThan(0);
    expect(QUOTE_CACHE_SEC).toBeLessThan(FRESHNESS_TTL_SEC.jupiter);
  });

  it("plus the time a snapshot is shown before Refresh stays inside the target", () => {
    // The oldest a reused quote can be when a refresh first could bring a newer one.
    expect(QUOTE_CACHE_SEC * 1000 + REPORT_TTL_MS).toBeLessThanOrEqual(targetMs);
    expect(freshnessOf("jupiter", NOW - QUOTE_CACHE_SEC * 1000 - REPORT_TTL_MS, NOW).state).toBe("live");
  });
});
