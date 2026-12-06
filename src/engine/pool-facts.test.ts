/**
 * Pool facts the token page shows twice must agree:
 *  - the Pool age tile and the "The pool opened … ago" line (one value, one rounding rule);
 *  - "All the money in this token's pools" and "The biggest pool holds …": the total is never below the biggest pool.
 *    Checked on the recorded CoinGecko answer for the example basket (fixtures/recorded/2026-12-02T18-12-19Z), where
 *    CoinGecko's token total for Ted Crypto ($0.00000037) is below its one pool ($0.0000008).
 *  - the flag rules at, just under and just over their lines.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CREATOR_FLAG_PCT,
  NEW_POOL_HOURS,
  TOP10_FLAG_PCT,
  creatorIsHigh,
  poolIsNew,
  top10IsHigh,
} from "@/contracts/rules";
import { formatHours } from "@/lib/format";
import { bestPool, idlePool, poolMoneyForSale } from "./classify";
import { poolMoneyOf } from "./report";
import { CgTokensMulti } from "./sources/schemas";
import { tokensMultiOf } from "./sources/coingecko";
import { ageWords, poolAgeHours, usdWords } from "./words";

const root = path.resolve(import.meta.dirname, "../..");
const recorded = JSON.parse(
  fs.readFileSync(path.join(root, "fixtures/recorded/2026-12-02T18-12-19Z/coingecko/tokens-multi.json"), "utf8"),
);
const tokens = [
  ...tokensMultiOf(CgTokensMulti.parse(recorded.response.body), Date.parse("2026-12-02T18:12:30Z")).values(),
];

describe("pool age: the tile and the sentence read the same", () => {
  const NOW = Date.parse("2026-12-04T04:37:00Z");
  const createdAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

  it("uses one value and one rounding rule (the case seen live: 39.46 hours read 40 on the tile, 39 in the line)", () => {
    for (const raw of [0.2, 0.96, 1.04, 16.2, 39.46, 39.5, 39.54, 47.94, 47.96, 48, 71.9, 400, 2000]) {
      const h = poolAgeHours(createdAgo(raw), NOW)!;
      // The tile is formatHours(value); the line is "The pool opened {ageWords(value)}."
      expect(ageWords(h)).toBe(`${formatHours(h)} ago`);
    }
    // Rounded once: 39.46 hours is 39 in both places, not 40 from rounding to the tenth first.
    expect(formatHours(poolAgeHours(createdAgo(39.46), NOW)!)).toBe("39 hours");
    expect(ageWords(poolAgeHours(createdAgo(39.46), NOW)!)).toBe("39 hours ago");
    expect(formatHours(poolAgeHours(createdAgo(39.54), NOW)!)).toBe("40 hours");
  });

  it("has no age for a missing, unreadable or future creation time", () => {
    expect(poolAgeHours(null, NOW)).toBeNull();
    expect(poolAgeHours("not a date", NOW)).toBeNull();
    expect(poolAgeHours(new Date(NOW + 3_600_000).toISOString(), NOW)).toBeNull();
  });
});

describe("all the money in the pools is never below the biggest pool (recorded CoinGecko data)", () => {
  it("finds the recorded case: CoinGecko’s token total for Ted Crypto is below its one pool", () => {
    const ted = tokens.find((t) => t.symbol === "TED")!;
    expect(ted.totalReserveUsd!).toBeLessThan(bestPool(ted.topPools)!.reserveUsd!);
    expect(usdWords(ted.totalReserveUsd!)).toBe("$0.00000037");
    expect(usdWords(bestPool(ted.topPools)!.reserveUsd!)).toBe("$0.0000008");
  });

  it("for every recorded token, the total is at least the biggest pool, and it is one of CoinGecko’s own numbers", () => {
    expect(tokens.length).toBeGreaterThanOrEqual(6);
    for (const t of tokens) {
      const row = {
        totalReserve: t.totalReserveUsd !== null ? { usd: t.totalReserveUsd, at: t.at } : null,
        topPools: t.topPools,
        poolList: null,
      };
      const money = poolMoneyOf(row)!;
      const biggest = bestPool(t.topPools)?.reserveUsd ?? 0;
      expect(money.usd, t.symbol ?? t.mint).toBeGreaterThanOrEqual(biggest);
      const sum = t.topPools.reduce((a, p) => a + (p.reserveUsd ?? 0), 0);
      expect([t.totalReserveUsd, sum]).toContain(money.usd);
    }
    const ted = tokens.find((t) => t.symbol === "TED")!;
    expect(
      usdWords(
        poolMoneyOf({
          totalReserve: { usd: ted.totalReserveUsd!, at: ted.at },
          topPools: ted.topPools,
          poolList: null,
        })!.usd,
      ),
    ).toBe("$0.0000008");
  });

  it("counts each pool once (top pools and the pool list name the same pool) and keeps the token total when it is larger", () => {
    const ted = tokens.find((t) => t.symbol === "TED")!;
    const pool = ted.topPools[0]!;
    expect(poolMoneyOf({ totalReserve: null, topPools: [pool], poolList: [pool] })!.usd).toBe(pool.reserveUsd);
    expect(poolMoneyOf({ totalReserve: { usd: 5, at: 1 }, topPools: [pool], poolList: null })).toEqual({
      usd: 5,
      at: 1,
    });
    expect(poolMoneyOf({ totalReserve: null, topPools: [], poolList: null })).toBeNull();
  });
});

describe("what the biggest pool holds for a sale is never more than the token’s liquidity (Check’s Liquidity)", () => {
  it("takes the smaller of the pool’s reserve and the token’s liquidity, or the one that is known", () => {
    // TEST DATA, the shape seen live: a pool counting its unsold tokens at the last price ($600,695) in a token with
    // $22.93 of liquidity.
    expect(poolMoneyForSale(600_695, 22.93)).toBe(22.93);
    expect(poolMoneyForSale(5_000, 5_010)).toBe(5_000);
    expect(poolMoneyForSale(5_000, null)).toBe(5_000);
    expect(poolMoneyForSale(null, 23)).toBe(23);
    expect(poolMoneyForSale(null, null)).toBeNull();
    expect(poolMoneyForSale(Number.NaN, -1)).toBeNull();
  });

  it("keeps the recorded Ted Crypto lines in order: biggest pool ≤ all the money in the pools", () => {
    const ted = tokens.find((t) => t.symbol === "TED")!;
    const biggest = poolMoneyForSale(bestPool(ted.topPools)!.reserveUsd, ted.totalReserveUsd)!;
    expect(usdWords(biggest)).toBe("$0.00000037");
    const all = poolMoneyOf({
      totalReserve: { usd: ted.totalReserveUsd!, at: ted.at },
      topPools: ted.topPools,
      poolList: null,
    })!.usd;
    expect(biggest).toBeLessThanOrEqual(all);
  });

  it("flags a pool that claims real money but traded under $1 in 24 hours (the Dead rule’s lines)", () => {
    expect(idlePool({ reserveUsd: 600_695, volume24hUsd: 0 })).toBe(true);
    expect(idlePool({ reserveUsd: 100, volume24hUsd: 0.99 })).toBe(true);
    expect(idlePool({ reserveUsd: 99.99, volume24hUsd: 0 })).toBe(false);
    expect(idlePool({ reserveUsd: 600_695, volume24hUsd: 1 })).toBe(false);
    expect(idlePool({ reserveUsd: 600_695, volume24hUsd: null })).toBe(false);
    expect(idlePool(null)).toBe(false);
  });
});

describe("flag lines (the tiles’ captions use the same rules)", () => {
  it("a pool is new under 48 hours", () => {
    expect(NEW_POOL_HOURS).toBe(48);
    expect(poolIsNew(47.9)).toBe(true);
    expect(poolIsNew(48)).toBe(false);
    expect(poolIsNew(48.1)).toBe(false);
  });
  it("the top 10 is high at 50% or more, the creator at 10% or more", () => {
    expect([top10IsHigh(TOP10_FLAG_PCT - 0.1), top10IsHigh(TOP10_FLAG_PCT), top10IsHigh(TOP10_FLAG_PCT + 0.1)]).toEqual(
      [false, true, true],
    );
    expect([
      creatorIsHigh(CREATOR_FLAG_PCT - 0.1),
      creatorIsHigh(CREATOR_FLAG_PCT),
      creatorIsHigh(CREATOR_FLAG_PCT + 0.1),
    ]).toEqual([false, true, true]);
  });
});
