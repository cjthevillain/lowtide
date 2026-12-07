import { describe, expect, it } from "vitest";
import { U64_MAX } from "@/contracts/constants";
import { parseRaw, pctOfRaw, ratio, rawForUsd, transferFeeRaw, unitsOf, usdOf } from "./amounts";

describe("raw amounts are BigInt end to end", () => {
  it("parses u64 strings and nothing else", () => {
    expect(parseRaw("0")).toBe(0n);
    expect(parseRaw("18446744073709551615")).toBe(U64_MAX);
    for (const bad of ["", "-1", "1.5", "1e9", "01", " 1", "18446744073709551616", "NaN"])
      expect(() => parseRaw(bad)).toThrow();
  });

  it("keeps precision for huge supplies with few decimals", () => {
    // u64 max at 0 decimals: a double holds it to about 16 digits, never NaN, never negative.
    expect(unitsOf(U64_MAX, 0)).toBeCloseTo(1.8446744073709552e19, -4);
    // 1 quadrillion tokens at 6 decimals plus one raw unit: the whole part is exact.
    expect(unitsOf(1_000_000_000_000_000_000_001n, 6)).toBeCloseTo(1e15, 0);
    expect(Number.isFinite(usdOf(U64_MAX, 0, 1e-12))).toBe(true);
  });

  it("handles 0 decimals, 9 decimals and more than 18 decimals", () => {
    expect(unitsOf(42n, 0)).toBe(42);
    expect(unitsOf(1n, 9)).toBe(1e-9);
    expect(unitsOf(2_800_000_000n, 9)).toBe(2.8);
    expect(unitsOf(123_456_789_012_345_678_901n, 20)).toBeCloseTo(1.2345678901234567, 15);
    expect(unitsOf(1n, 18)).toBe(1e-18);
    expect(() => unitsOf(1n, -1)).toThrow();
    expect(() => unitsOf(1n, 1.5)).toThrow();
  });

  it("takes percentages of a bag in BigInt, rounding down", () => {
    expect(pctOfRaw(1000n, 7.5)).toBe(75n);
    expect(pctOfRaw(3n, 50)).toBe(1n);
    expect(pctOfRaw(U64_MAX, 100)).toBe(U64_MAX);
    expect(pctOfRaw(U64_MAX, 1)).toBe(U64_MAX / 100n);
    expect(() => pctOfRaw(10n, 101)).toThrow();
    expect(() => pctOfRaw(10n, Number.NaN)).toThrow();
  });

  it("finds the raw amount worth a USD value, without float exponents", () => {
    expect(rawForUsd(50, 2, 6)).toBe(25_000_000n);
    expect(rawForUsd(50, 0.000_000_02, 5)).toBe(250_000_000_000_000n);
    // Past 1e15 whole tokens (toFixed would print 1e+21): still a plain BigInt.
    expect(rawForUsd(50, 1e-20, 2)).toBe(5_000_000_000_000_000_000_000n * 100n);
    expect(rawForUsd(0, 1, 6)).toBe(0n);
    expect(rawForUsd(10, 0, 6)).toBe(0n);
    expect(rawForUsd(10, Number.NaN, 6)).toBe(0n);
  });

  it("rounds a USD amount to the nearest raw unit", () => {
    expect(rawForUsd(1, 3, 2)).toBe(33n); // 0.333… whole tokens
    expect(rawForUsd(2, 3, 2)).toBe(67n); // 0.666…: up, to the nearer unit
    expect(rawForUsd(1, 4, 0)).toBe(0n); // a quarter of a unit
  });

  it("takes no share below 0.001%, the finest step a percentage has", () => {
    const bag = 10n ** 12n;
    expect(pctOfRaw(bag, 0.0004)).toBe(0n); // under half a step: nothing, even from a big bag
    expect(pctOfRaw(bag, 0.0005)).toBe(bag / 100_000n); // half a step rounds up to 0.001%
    expect(pctOfRaw(bag, 0.001)).toBe(bag / 100_000n);
    expect(pctOfRaw(99_999n, 0.001)).toBe(0n); // 0.99999 raw units: down to 0
    expect(pctOfRaw(100_000n, 0.001)).toBe(1n);
    expect(pctOfRaw(bag, 0)).toBe(0n);
  });

  it("finds the raw amount for a token with 0 decimals and with more than 18", () => {
    expect(rawForUsd(10, 2, 0)).toBe(5n);
    expect(rawForUsd(7.5, 1, 0)).toBe(8n); // 7.5 whole units: the nearer unit up
    expect(rawForUsd(0, 2, 0)).toBe(0n);
    // More than 18 decimals: 18 fractional digits are kept, the rest are zeros (a double holds no more).
    expect(rawForUsd(50, 2, 24)).toBe(25n * 10n ** 24n);
    const third = rawForUsd(1, 3, 24);
    expect(third % 1_000_000n).toBe(0n);
    expect(third / 1_000_000n).toBe(rawForUsd(1, 3, 18));
    expect(rawForUsd(1, 1, 30)).toBe(10n ** 30n);
    expect(rawForUsd(1e-30, 1, 24)).toBe(0n); // below the 18th digit: nothing
  });

  it("computes the Token-2022 transfer fee as the program does: ceil, capped", () => {
    expect(transferFeeRaw(10_000n, 269, 10n ** 18n)).toBe(269n);
    expect(transferFeeRaw(1n, 1, 100n)).toBe(1n); // ceil
    expect(transferFeeRaw(1_000_000n, 500, 1000n)).toBe(1000n); // cap
    expect(transferFeeRaw(1_000_000n, 0, 1000n)).toBe(0n);
    expect(transferFeeRaw(0n, 500, 1000n)).toBe(0n);
    // Matches the simulated buy on 2 Dec 2026: 83,499,032 in, 2.69% withheld, 81,252,908 received.
    expect(83_499_032n - transferFeeRaw(83_499_032n, 269, U64_MAX)).toBe(81_252_908n);
  });

  it("ratios keep small values and never divide by zero silently", () => {
    expect(ratio(1n, 3n)).toBeCloseTo(1 / 3, 15);
    expect(ratio(1n, 10n ** 18n)).toBe(1e-18);
    expect(ratio(5n, 0n)).toBeNaN();
  });
});
