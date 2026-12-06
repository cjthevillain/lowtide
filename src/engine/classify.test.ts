import { describe, expect, it } from "vitest";
import {
  CROSS_CHECK_LINE_PCT,
  CROSS_CHECK_PROBE_USD,
  CROSS_CHECK_RULE_TEXT,
  CURVE_POINTS_MAX,
  CURVE_POINTS_TARGET,
  CURVE_SIZES_PCT,
  DEAD_RESERVE_USD,
  DEAD_VOLUME_24H_USD,
  DUST_LINE_USD,
  SELLS_IN_FULL_LINE,
} from "@/contracts/rules";
import {
  bestPool,
  compareUnitPrices,
  curvePlan,
  exitDoorOf,
  isDust,
  noRouteStatus,
  probeRaw,
  routedStatus,
  type DoorSample,
} from "./classify";

const T = "2026-12-02T18:00:00.000Z";

describe("Dead vs No buyers (no route)", () => {
  it("no pool at all is dead", () => {
    expect(noRouteStatus(bestPool([]))).toBe("dead");
    expect(noRouteStatus(null)).toBe("dead");
  });

  it("dead needs BOTH a reserve under $100 and 24h volume under $1", () => {
    expect(DEAD_RESERVE_USD).toBe(100);
    expect(DEAD_VOLUME_24H_USD).toBe(1);
    expect(noRouteStatus({ reserveUsd: 99.99, volume24hUsd: 0.99 })).toBe("dead");
    expect(noRouteStatus({ reserveUsd: 99.99, volume24hUsd: null })).toBe("dead"); // missing volume counts as none
    expect(noRouteStatus({ reserveUsd: 100, volume24hUsd: 0 })).toBe("no_buyers"); // the line itself is not under
    expect(noRouteStatus({ reserveUsd: 5, volume24hUsd: 1 })).toBe("no_buyers");
    expect(noRouteStatus({ reserveUsd: null, volume24hUsd: 0 })).toBe("no_buyers"); // unknown reserve is not "empty"
  });

  it("judges by the pool with the biggest reserve", () => {
    const pools = [
      { reserveUsd: 3, volume24hUsd: 0 },
      { reserveUsd: 25_000, volume24hUsd: 0 },
      { reserveUsd: null, volume24hUsd: 9 },
    ];
    expect(bestPool(pools)?.reserveUsd).toBe(25_000);
    expect(noRouteStatus(bestPool(pools))).toBe("no_buyers");
  });
});

describe("status words follow the 95% line", () => {
  it("routed rows", () => {
    expect(SELLS_IN_FULL_LINE).toBe(95);
    expect(routedStatus(95)).toBe("sells_in_full");
    expect(routedStatus(94.999)).toBe("price_slips");
    expect(routedStatus(101.5)).toBe("sells_in_full");
    expect(routedStatus(0)).toBe("price_slips");
  });

  it("dust is under one cent on screen", () => {
    expect(DUST_LINE_USD).toBe(0.01);
    expect(isDust(0.0099)).toBe(true);
    expect(isDust(0.01)).toBe(false);
  });
});

describe('cross-check (v2: a tiny probe sale flags, it never changes "On screen")', () => {
  it("the probe is $1 at the CoinGecko price, or the whole bag when it is worth less", () => {
    expect(CROSS_CHECK_PROBE_USD).toBe(1);
    expect(probeRaw(1_000_000_000n, 6, 1)).toBe(1_000_000n); // $1,000 bag -> $1
    expect(probeRaw(500_000n, 6, 1)).toBe(500_000n); // $0.50 bag -> the whole bag
    expect(probeRaw(1_000_000n, 6, 1)).toBe(1_000_000n); // exactly $1 -> the whole bag
    expect(probeRaw(10n ** 18n, 9, 1e-12)).toBe(10n ** 18n); // a $0.001 bag: the whole bag
    expect(probeRaw(5n, 0, 100)).toBe(1n); // $1 is a hundredth of a token: at least one raw unit
    expect(probeRaw(0n, 6, 1)).toBe(0n);
  });

  it("agrees when neither price is more than 10% above the other", () => {
    expect(CROSS_CHECK_LINE_PCT).toBe(10);
    expect(compareUnitPrices(1, 0.91, T, 1)).toMatchObject({ kind: "agree", probeUsd: 1 });
    expect(compareUnitPrices(1, 1.1, T, 1).kind).toBe("agree");
    expect(compareUnitPrices(1.1, 1, T, 1).kind).toBe("agree"); // exactly 10% above is not "more than"
  });

  it("flags a screen price more than 10% above what the probe gets, measured against the probe", () => {
    const low = compareUnitPrices(1, 0.5, T, 1);
    expect(low).toMatchObject({
      kind: "screen_above",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 0.5,
      diffPct: -50,
      abovePct: 100,
      probeUsd: 1,
    });
    expect(compareUnitPrices(1, 0.9, T, 1).kind).toBe("screen_above"); // 1 / 0.9 = 11% above
    expect(compareUnitPrices(1, 0, T, 1)).toMatchObject({ kind: "screen_above", abovePct: null }); // the probe got nothing
  });

  it("a probe paying more than 10% above CoinGecko means the screen price is behind", () => {
    const high = compareUnitPrices(1, 1.5, T, 1);
    expect(high.kind).toBe("quote_above");
    if (high.kind === "quote_above") expect(high.abovePct).toBeCloseTo(50, 9);
  });

  it("has a plain-English rule built from the constants", () => {
    expect(CROSS_CHECK_RULE_TEXT).toContain(`$${CROSS_CHECK_PROBE_USD}`);
    expect(CROSS_CHECK_RULE_TEXT).toContain(`${CROSS_CHECK_LINE_PCT}%`);
    expect(CROSS_CHECK_RULE_TEXT).toContain("Price slips as you sell");
  });
});

const s = (pctOfBag: number, outcome: DoorSample["outcome"], keepsPct: number | null): DoorSample => ({
  pctOfBag,
  amountRaw: BigInt(pctOfBag * 10),
  screenUsd: pctOfBag,
  outcome,
  keepsPct,
  at: T,
});

describe("exit door", () => {
  it("whole bag when the full sale keeps the line", () => {
    expect(exitDoorOf([s(1, "quoted", 99), s(100, "quoted", 96)], true).kind).toBe("whole_bag");
  });
  it("part of the bag: the largest sampled size that keeps the line", () => {
    const door = exitDoorOf(
      [s(1, "quoted", 99), s(10, "quoted", 97), s(30, "quoted", 95), s(40, "quoted", 94), s(100, "quoted", 80)],
      true,
    );
    expect(door).toMatchObject({ kind: "part_of_bag", measured: { pctOfBag: 30, usd: 30 } });
    // The wallet report samples one small size: a door exists but is not placed.
    expect(exitDoorOf([s(1, "quoted", 99), s(100, "quoted", 80)], false)).toMatchObject({
      kind: "part_of_bag",
      measured: null,
    });
  });
  it("none when nothing keeps the line or there is no route; unknown when the full sale failed", () => {
    expect(exitDoorOf([s(1, "quoted", 90), s(100, "quoted", 50)], true).kind).toBe("none");
    expect(exitDoorOf([s(1, "quoted", 99), s(100, "no_route", 0)], true).kind).toBe("none");
    expect(exitDoorOf([s(1, "quoted", 99), { ...s(100, "error", null), errorReason: "rate_limited" }], true)).toEqual({
      kind: "unknown",
      reason: "rate_limited",
    });
    expect(exitDoorOf([s(100, "quoted", 50)], true)).toEqual({ kind: "unknown", reason: "not_requested" });
  });
});

describe("curve plan", () => {
  it("holds the probe and every size, in order, strictly growing, ending at the whole bag", () => {
    const raw = 13_000_000_000_000n;
    const plan = curvePlan(raw, probeRaw(raw, 6, 0.0001)); // $1,300 bag: the $1 probe sits before 1%
    expect(plan.length).toBe(CURVE_SIZES_PCT.length + 1);
    expect(plan.length).toBe(CURVE_POINTS_TARGET);
    expect(plan.length).toBeLessThanOrEqual(CURVE_POINTS_MAX);
    expect(plan[0]!.raw).toBe(10_000_000_000n);
    expect(plan.at(-1)).toEqual({ raw, pctOfBag: 100 });
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i]!.raw > plan[i - 1]!.raw).toBe(true);
      expect(plan[i]!.pctOfBag).toBeGreaterThan(plan[i - 1]!.pctOfBag);
    }
  });
  it("puts a probe that is a big share of a small bag in its place by size", () => {
    const raw = 10_000_000n; // $10 at $1: the $1 probe is 10% of the bag
    const plan = curvePlan(raw, probeRaw(raw, 6, 1));
    expect(plan.map((p) => p.pctOfBag)).toEqual([1, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 100]);
  });
  it("collapses for tiny bags", () => {
    expect(curvePlan(3n, 1n).map((p) => p.raw)).toEqual([1n, 2n, 3n]);
    expect(curvePlan(1n, 1n)).toEqual([{ raw: 1n, pctOfBag: 100 }]);
  });
});
