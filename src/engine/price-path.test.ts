/**
 * The 24-hour price path. TEST DATA: candles, prices and sale values below are synthetic inputs placed on and next to
 * the rules' lines; none of it is market data.
 */
import { describe, expect, it } from "vitest";
import { PricePath } from "@/contracts";
import { candlesOf } from "./sources/coingecko";
import { fullSalePriceOf, pricePathOf } from "./price-path";

const NOW = Date.parse("2026-12-07T05:20:00Z");
const MIN = 60_000;
const at = (v: number) => ({ value: v, source: "coingecko" as const, at: new Date(NOW).toISOString() });
const quoted = { kind: "quoted" } as never;
const holding = (onScreen: number, sold: number | null, kind: "quoted" | "no_route" = "quoted") => ({
  quote: kind === "quoted" ? quoted : ({ kind: "no_route" } as never),
  onScreenUsd: at(onScreen),
  sellNowUsd: sold === null ? { value: null, reason: "pending" as const, source: "jupiter" as const } : at(sold),
  priceUsd: at(0.00002422),
});
/** `n` candles every 15 minutes, the newest one 15 minutes before now. */
const candles = (n: number, from = NOW - 15 * MIN) =>
  Array.from({ length: n }, (_, i) => ({ t: from - (n - 1 - i) * 15 * MIN, close: 0.00002 + i * 1e-7 }));

describe("price path (test data)", () => {
  it("CoinGecko's candles come newest first; the path is oldest first, each time once, odd rows left out", () => {
    const body = {
      data: {
        attributes: {
          ohlcv_list: [
            [1796000900, 1, 1, 1, "0.5", 10],
            [1796000000, 1, 1, 1, 0.4, 10],
            [1796000900, 1, 1, 1, 0.5, 10],
            [null, 1, 1, 1, 0.3, 1],
            [1795999100, 1, 1, 1, null, 1],
            [1795998200, 1, 1, 1, 0, 1],
          ],
        },
      },
    };
    expect(candlesOf(body)).toEqual([
      { t: 1796000000_000, close: 0.4 },
      { t: 1796000900_000, close: 0.5 },
    ]);
  });

  it("keeps the last 24 hours only, ends at the screen price, and passes its contract", () => {
    const old = { t: NOW - 25 * 60 * MIN, close: 1 };
    const p = pricePathOf({ candles: [old, ...candles(96)], at: NOW }, holding(500, 480), NOW)!;
    expect(p.closes).toHaveLength(96);
    expect(p.closes[0]!.t).toBe(new Date(NOW - 96 * 15 * MIN).toISOString());
    expect(p.nowUsd).toBe(0.00002422);
    expect(PricePath.safeParse(p).success).toBe(true);
  });

  it("fewer than 4 candles in 24 hours, or no screen price: no path", () => {
    expect(pricePathOf({ candles: candles(3), at: NOW }, holding(500, 480), NOW)).toBeNull();
    expect(pricePathOf({ candles: candles(4), at: NOW }, holding(500, 480), NOW)).not.toBeNull();
    expect(pricePathOf(null, holding(500, 480), NOW)).toBeNull();
    const unpriced = {
      ...holding(500, 480),
      priceUsd: { value: null, reason: "no_price" as const, source: "coingecko" as const },
    };
    expect(pricePathOf({ candles: candles(8), at: NOW }, unpriced, NOW)).toBeNull();
  });

  it("the full-sale price per token: the screen price times If sold now over On screen", () => {
    expect(fullSalePriceOf(holding(500, 487.6), 0.00002422)).toBeCloseTo(0.00002422 * (487.6 / 500), 15);
    // A sale that beats the screen price by more than 1% shows too.
    expect(fullSalePriceOf(holding(500, 510), 1)).toBeCloseTo(1.02, 12);
  });

  it("no dashed line: within 1% of the screen price, no route, no quote yet, or nothing held", () => {
    expect(fullSalePriceOf(holding(500, 495), 1)).toBeNull();
    expect(fullSalePriceOf(holding(500, 505), 1)).toBeNull();
    expect(fullSalePriceOf(holding(500, 494.9), 1)).not.toBeNull();
    expect(fullSalePriceOf(holding(500, 0, "no_route"), 1)).toBeNull();
    expect(fullSalePriceOf(holding(500, null), 1)).toBeNull();
    expect(fullSalePriceOf(holding(0, 0), 1)).toBeNull();
  });
});
