/**
 * The figures the engine works out from a report's rows for the screens to print: each row's loss, the running
 * figures of a partial report and the 24h move with its movers. TEST DATA from the contract test factory.
 */
import { describe, expect, it } from "vitest";
import type { Holding } from "@/contracts";
import { T1, testHolding } from "@/contracts/test-factory";
import { withLoss } from "./holding";
import { change24hOf, insightsOf, moversOf } from "./insights";
import { partialTotalsOf } from "./report-totals";

/** A row with a 24h change, in the totals. */
function moved(n: number, screen: number, change: number | null): Holding {
  const h = testHolding(n, screen, screen);
  h.change24hPct =
    change === null
      ? { value: null, reason: "not_listed", source: "coingecko" }
      : ({ ...h.change24hPct, value: change } as Holding["change24hPct"]);
  return h;
}

/** A row whose quote is still on its way. */
function checking(n: number, screen: number): Holding {
  const h = testHolding(n, screen, screen);
  return withLoss({
    ...h,
    quote: { kind: "not_quoted", reason: "pending" },
    status: "checking",
    sellNowUsd: { value: null, reason: "pending", source: "jupiter" },
    pctReal: { value: null, reason: "pending" },
    feesInQuote: null,
    inTotals: false,
    notInTotalsReason: "not_quoted",
  });
}

describe("a row's loss", () => {
  it("is on screen minus sell now, below 0 for a gain, and unknown with the reason when sell now is unknown", () => {
    expect(withLoss(testHolding(1, 10, 9)).lostUsd.value).toBeCloseTo(1, 12);
    expect(withLoss(testHolding(1, 10, 10.5)).lostUsd.value).toBeCloseTo(-0.5, 12);
    expect(withLoss(testHolding(1, 10, null)).lostUsd.value).toBe(10);
    expect(checking(1, 10).lostUsd).toEqual({ value: null, reason: "pending" });
  });
});

describe("the running figures of a partial report", () => {
  it("count the rows still checking at their screen price, next to the rows quoted so far", () => {
    const p = partialTotalsOf([testHolding(1, 100, 80), checking(2, 50), checking(3, 25)], T1, "solana_rpc");
    expect(p.onScreenUsd.value).toBe(175);
    expect(p.ifSoldNowUsd.value).toBe(155);
    expect(p.pctReal.value).toBeCloseTo((155 / 175) * 100, 12);
  });

  it("are still being worked out when nothing has a screen value yet", () => {
    const p = partialTotalsOf([], T1, "solana_rpc");
    expect([p.onScreenUsd.value, p.ifSoldNowUsd.value, p.pctReal.value]).toEqual([null, null, null]);
  });
});

describe("the 24h move on screen", () => {
  it("weighs each row by its value a day ago and names the one or two rows that move it most", () => {
    const c = change24hOf([moved(1, 90, -10), moved(2, 110, 10), moved(3, 50, -50)], T1, "solana_rpc")!;
    // A day ago: 100 + 100 + 100 = 300; now 250.
    expect(c.pct).toBeCloseTo(((250 - 300) / 300) * 100, 9);
    expect(c.movers).toEqual({
      mints: [testHolding(3, 1, 1).token.mint, testHolding(1, 1, 1).token.mint],
      sharePct: 100,
    });
  });

  it("names nobody when the top two make up less than half of the move", () => {
    const rows = [1, 2, 3, 4, 5].map((n) => moved(n, 90, -10));
    expect(change24hOf(rows, T1, "solana_rpc")!.movers).toBeNull();
  });

  it("stops naming once the named rows make up 90% of the move", () => {
    // A day ago 200 and 100; now 2 (-198) and 98.6 (-1.4): the first is 99.3% of the drop.
    const c = change24hOf([moved(1, 2, -99), moved(2, 98.6, -1.4)], T1, "solana_rpc")!;
    expect(c.movers).toEqual({ mints: [testHolding(1, 1, 1).token.mint], sharePct: 99 });
  });

  it("never names a row that adds under 5% of the move, and names the second when it adds 5% or more", () => {
    const m = (move: number) => ({ move });
    expect(moversOf([m(-85), m(-4.9), m(-10.1)].sort((a, b) => a.move - b.move)).named).toEqual([m(-85), m(-10.1)]);
    expect(moversOf([m(-80), m(-4), m(-4), m(-4), m(-4), m(-4)])).toEqual({ named: [m(-80)], sharePct: 80 });
    expect(moversOf([m(-60), m(-35), m(-5)])).toEqual({ named: [m(-60), m(-35)], sharePct: 95 });
    expect(moversOf([])).toEqual({ named: [], sharePct: 0 });
  });

  it("is left out when the rows without a change hold more than a tenth of the screen value", () => {
    expect(insightsOf([moved(1, 80, 5), moved(2, 20, null)], T1, "solana_rpc")).toEqual([]);
    expect(insightsOf([moved(1, 95, 5), moved(2, 5, null)], T1, "solana_rpc")).toHaveLength(1);
  });
});
