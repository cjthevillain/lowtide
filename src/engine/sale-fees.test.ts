import { describe, expect, it } from "vitest";
import type { CgPoolMeta } from "./sources/coingecko";
import { poolFeeEstimate, saleFeesOf, type FeeLeg } from "./sale-fees";

// TEST DATA: made-up mints, pools and prices.
const COIN_MINT = "coin-mint";
const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const prices: Record<string, { usd: number; decimals: number }> = {
  [COIN_MINT]: { usd: 0.5, decimals: 6 },
  [SOL]: { usd: 200, decimals: 9 },
  [USDC]: { usd: 1, decimals: 6 },
};
const priceOf = (m: string) => prices[m] ?? null;
const pool = (feePct: number | null) => ({ kind: "ok", value: { feePct } as CgPoolMeta });

const legs: FeeLeg[] = [
  // 1,000 COIN ($500) to 2.5 SOL, then 2.5 SOL ($500) to 499 USDC.
  { ammKey: "poolA", inputMint: COIN_MINT, outputMint: SOL, inAmount: 1_000_000_000n, outAmount: 2_500_000_000n },
  { ammKey: "poolB", inputMint: SOL, outputMint: USDC, inAmount: 2_500_000_000n, outAmount: 499_000_000n },
];

describe("poolFeeEstimate", () => {
  it("adds each leg's listed fee on its input at the CoinGecko price", () => {
    const e = poolFeeEstimate(
      legs,
      new Map([
        ["poolA", pool(0.25)],
        ["poolB", pool(0.04)],
      ]),
      priceOf,
      7,
    );
    expect(e.usd).toBeCloseTo(500 * 0.0025 + 500 * 0.0004, 10);
    expect(e).toMatchObject({ withFee: 2, total: 2, at: 7 });
  });

  it("leaves out legs whose pool lists no fee, and is unknown when none does", () => {
    const some = poolFeeEstimate(
      legs,
      new Map([
        ["poolA", pool(0.25)],
        ["poolB", pool(null)],
      ]),
      priceOf,
      1,
    );
    expect(some.usd).toBeCloseTo(1.25, 10);
    expect(some).toMatchObject({ withFee: 1, total: 2 });
    const none = poolFeeEstimate(legs, new Map([["poolA", { kind: "not_listed" }]]), priceOf, 1);
    expect(none).toMatchObject({ usd: null, withFee: 0, total: 2 });
  });

  it("values a leg by its output when its input has no price", () => {
    const odd: FeeLeg[] = [{ ...legs[0]!, inputMint: "unpriced-mint" }];
    const e = poolFeeEstimate(odd, new Map([["poolA", pool(1)]]), priceOf, 1);
    expect(e.usd).toBeCloseTo(5, 10); // 2.5 SOL = $500, 1%
  });
});

describe("saleFeesOf", () => {
  const est = { usd: 1.45, withFee: 2, total: 2, at: 3 };

  it("prices the transfer fee on the amount sold, rounded up as Token-2022 does", () => {
    // 2.69% of 1,000 COIN at $0.50 = $13.45.
    const f = saleFeesOf(1_000_000_000n, 6, 0.5, { bps: 269, maxFee: 10n ** 15n }, est);
    expect(f.transferUsd).toBeCloseTo(13.45, 10);
    expect(f.transferCapRaw).toBeNull();
    expect(f.poolUsd).toBe(1.45);
    expect(f.poolLegs).toEqual({ withFee: 2, total: 2 });
    // One raw unit: ceil(1 × 269 / 10,000) = 1 raw unit of fee.
    expect(saleFeesOf(1n, 6, 0.5, { bps: 269, maxFee: 10n ** 15n }, est).transferUsd).toBeCloseTo(0.0000005, 12);
  });

  it("stops at the mint's maximum fee and says so", () => {
    const rule = { bps: 500, maxFee: 20_000_000n }; // 5%, at most 20 COIN
    const small = saleFeesOf(100_000_000n, 6, 0.5, rule, est); // 5 COIN of fee: under the cap
    expect(small.transferUsd).toBeCloseTo(2.5, 10);
    expect(small.transferCapRaw).toBeNull();
    const big = saleFeesOf(1_000_000_000n, 6, 0.5, rule, est); // 50 COIN by the share, capped at 20
    expect(big.transferUsd).toBeCloseTo(10, 10);
    expect(big.transferCapRaw).toBe(20_000_000n);
    const exactly = saleFeesOf(400_000_000n, 6, 0.5, rule, est); // exactly 20 COIN: the share, not the cap
    expect(exactly.transferCapRaw).toBeNull();
  });

  it("is 0 for a token with no transfer fee, and unknown when the fee in force is unknown", () => {
    expect(saleFeesOf(5n, 6, 1, { bps: 0, maxFee: 0n }, est).transferUsd).toBe(0);
    const unknown = saleFeesOf(5n, 6, 1, null, null);
    expect(unknown.transferUsd).toBeNull();
    expect(unknown.transferCapRaw).toBeNull();
    expect(unknown.poolUsd).toBeNull();
    expect(unknown.poolLegs).toBeNull();
  });

  it("keeps the count of legs when no pool on the route lists a fee", () => {
    const f = saleFeesOf(5n, 6, 1, { bps: 0, maxFee: 0n }, { usd: null, withFee: 0, total: 3, at: 1 });
    expect(f.poolUsd).toBeNull();
    expect(f.poolLegs).toEqual({ withFee: 0, total: 3 });
  });
});
