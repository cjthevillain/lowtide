/**
 * The sell slider's steps and the receipt's rows: names, zones, the exit door's step, the keys, and a receipt that adds
 * up to the cent as printed at every size. Values are TEST DATA.
 */
import { describe, expect, it } from "vitest";
import type { CurvePoint } from "@/contracts/client";
import { testMint } from "@/contracts/test-factory";
import { toCents } from "@/lib/format";
import { receiptRows, routePath, routeVenues, saleOfPoint, type ReceiptContext } from "./receipt-rows";
import { doorStep, keepWords, nearestStep, stepForKey, stepName, stepValueText, ticksOf, zoneOf } from "./sale-steps";

const AT = "2026-12-06T18:10:13.000Z";
const PCTS = [0.2, 1, 2, 3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 100];
const BAG_RAW = 13_000_000_000_000n; // 13M tokens, 6 decimals
const BAG_USD = 478.79;

function curve(keep: (pct: number) => number | "none" | "error" = (p) => 99.6 - p * 0.065): CurvePoint[] {
  return PCTS.map((pct, i) => {
    const sizeUsd = i === 0 ? 1 : (BAG_USD * pct) / 100;
    const k = keep(pct);
    const sizeRaw = (i === 0 ? 27_150_000_000n : (BAG_RAW * BigInt(Math.round(pct * 10))) / 1000n).toString();
    const base = { sizeRaw, sizeUsd, pctOfBag: i === 0 ? 0.2088 : pct, at: AT };
    if (k === "error") return { ...base, outcome: "error", receivedUsd: null, pctReceived: null };
    if (k === "none") return { ...base, outcome: "no_route", receivedUsd: 0, pctReceived: 0 };
    return {
      ...base,
      outcome: "quoted",
      receivedUsd: (sizeUsd * k) / 100,
      pctReceived: k,
      minReceived: null,
      route: null,
      poolFeeUsd: null,
      poolFeeLegs: { withFee: 0, total: 2 },
      transferFeeUsd: 0,
      transferFeeCapRaw: null,
    };
  });
}
const ctx: ReceiptContext = {
  symbol: "DELIA",
  decimals: 6,
  transferBps: 0,
  networkFeeLamports: 5000,
  networkFeeUsd: 0.0007,
};
const value = (rows: ReturnType<typeof receiptRows>, id: string) => rows.find((r) => r.id === id)?.value;
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.]/g, "")) * 100) * (/^[−-]/.test(s) ? -1 : 1);

describe("sale steps", () => {
  const pts = curve();
  it("names the test sale, the shares and the whole bag", () => {
    expect(stepName(pts, 0)).toBe("$1 test sale");
    expect(stepName(pts, 5)).toBe("7.5%");
    expect(stepName(pts, 14)).toBe("75%");
    expect(stepName(pts, 16)).toBe("All");
  });

  it("puts the door on the last size that keeps 95% and leaves out a tick next to it", () => {
    const door = doorStep(pts, { kind: "part_of_bag", source: "jupiter", at: AT, measured: null } as never);
    expect(door).toBe(13); // 60% keeps 95.7, 75% keeps 94.7
    expect(doorStep(pts, { kind: "none", source: "jupiter", at: AT } as never)).toBe(-1);
    expect(doorStep(pts, { kind: "whole_bag", source: "jupiter", at: AT } as never)).toBe(16);
    expect(ticksOf(pts, door).map((t) => t.text)).toEqual(["$1", "10%", "All"]);
    expect(ticksOf(pts, 15).map((t) => t.text)).toEqual(["$1", "10%", "50%", "All"]);
    expect(ticksOf(pts, 16).map((t) => t.text)).toEqual(["$1", "10%", "50%", "All"]);
  });

  it("chips: keeps (rounded down), no buyers, not available", () => {
    const odd = curve((p) => (p === 90 ? "none" : p === 75 ? "error" : 95.29));
    expect(keepWords(odd[3]!)).toBe("Keeps 95.2%");
    expect(zoneOf(odd[3]!)).toBe("in");
    expect([zoneOf(odd[14]!), keepWords(odd[14]!)]).toEqual(["na", "Not available"]);
    expect([zoneOf(odd[15]!), keepWords(odd[15]!)]).toEqual(["none", "No buyers"]);
    expect(stepValueText(odd, 14, 6, "DELIA")).toBe("75%: not available");
    expect(stepValueText(odd, 3, 6, "DELIA")).toMatch(/^3% \(390K DELIA\): you get back \$\d+\.\d\d, 95\.2% of/);
  });

  it("keys and pointer positions land on steps only", () => {
    expect(stepForKey("ArrowRight", 16, 17)).toBe(16);
    expect(stepForKey("ArrowDown", 3, 17)).toBe(2);
    expect(stepForKey("PageUp", 14, 17)).toBe(16);
    expect(stepForKey("PageDown", 2, 17)).toBe(0);
    expect([stepForKey("Home", 9, 17), stepForKey("End", 9, 17)]).toEqual([0, 16]);
    expect(stepForKey("a", 9, 17)).toBeNull();
    expect([nearestStep(0.49 / 16, 17), nearestStep(0.51 / 16, 17), nearestStep(2, 17)]).toEqual([0, 1, 16]);
  });
});

describe("receipt rows", () => {
  it("adds up to the cent as printed at every size", () => {
    const pts = curve((p) => 99.613 - p * 0.0671);
    for (let i = 0; i < pts.length; i++) {
      const rows = receiptRows(saleOfPoint(pts, i, 6, "DELIA"), ctx);
      const total = cents(value(rows, "on-screen")!) + cents(value(rows, "slips")!);
      expect(total, `step ${i}`).toBe(cents(value(rows, "back")!));
      expect(cents(value(rows, "back")!)).toBe(toCents(pts[i]!.receivedUsd!));
    }
  });

  it("fee rows: known, none listed, some listed, not read, a capped transfer tax", () => {
    const [p] = curve();
    const s = saleOfPoint([p!, ...curve().slice(1)], 3, 6, "DELIA");
    const taxed = { ...ctx, transferBps: 269 };
    const known = receiptRows(
      { ...s, poolFeeUsd: 0.0213, poolFeeLegs: { withFee: 2, total: 2 }, transferFeeUsd: 1.21 },
      taxed,
    );
    expect(known.find((r) => r.id === "swap-fees")).toMatchObject({
      value: "about $0.02",
      note: "From the fees the pools it trades through list",
    });
    expect(known.find((r) => r.id === "transfer-tax")).toMatchObject({
      value: "about $1.21",
      note: "2.69% of every sale",
    });
    const some = receiptRows({ ...s, poolFeeUsd: 0.004, poolFeeLegs: { withFee: 1, total: 2 } }, ctx);
    expect(some.find((r) => r.id === "swap-fees")).toMatchObject({
      value: "under $0.01",
      note: "From the fees the pools it trades through list; some list none",
    });
    expect(receiptRows(s, ctx).find((r) => r.id === "swap-fees")).toMatchObject({
      value: "Not available",
      muted: true,
      note: "Already inside the sale price. The pools it trades through don’t publish their fees.",
    });
    expect(receiptRows({ ...s, poolFeeLegs: null }, ctx).find((r) => r.id === "swap-fees")?.note).toBeUndefined();
    expect(receiptRows(s, ctx).find((r) => r.id === "transfer-tax")).toMatchObject({
      value: "None",
      note: "DELIA takes no fee of its own",
    });
    expect(receiptRows(s, { ...ctx, transferBps: null }).find((r) => r.id === "transfer-tax")).toMatchObject({
      value: "Not available",
    });
    expect(receiptRows(s, { ...ctx, transferBps: null }).find((r) => r.id === "transfer-tax")?.note).toBeUndefined();
    const capped = receiptRows(
      { ...s, transferFeeUsd: 0.18, transferFeeCapRaw: "5000000000" },
      { ...ctx, transferBps: 500 },
    );
    expect(capped.find((r) => r.id === "transfer-tax")?.note).toBe("5% of every sale, capped at 5,000 DELIA");
  });

  it("no buyers and a failed quote", () => {
    const pts = curve((p) => (p === 90 ? "none" : p === 75 ? "error" : 96));
    const none = receiptRows(saleOfPoint(pts, 15, 6, "DELIA"), ctx);
    expect(none.map((r) => r.id)).toEqual(["on-screen", "slips", "back", "network-fee", "lowtide-fee"]);
    expect(none[1]).toMatchObject({ label: "No buyers at this size", down: true });
    expect(cents(none[0]!.value) + cents(none[1]!.value)).toBe(0);
    expect(none[2]!.value).toBe("$0.00");
    const failed = receiptRows(saleOfPoint(pts, 14, 6, "DELIA"), ctx);
    expect(failed.map((r) => [r.id, r.value])).toEqual([
      ["on-screen", "$359.09"],
      ["slips", "Not available"],
      ["back", "Not available"],
      ["network-fee", "under $0.01"],
      ["lowtide-fee", "None"],
    ]);
    expect(failed[4]!.note).toBe("Lowtide is read-only and charges nothing");
    expect(failed[3]!.note).toBe("0.000005 SOL, once per sale. Not in the total.");
  });
});

describe("the route's venues", () => {
  it("each once, in order, with each arrow kept on the line of the venue it leads to", () => {
    const step = (venue: string) => ({ venue }) as Parameters<typeof routeVenues>[0][number];
    expect(routeVenues(["Pump.fun Amm", "Phoenix", "Phoenix", "BisonFi"].map(step))).toBe(
      "Pump.fun AMM \u2192\u00a0Phoenix \u2192\u00a0BisonFi",
    );
  });
});

describe("the route's tokens", () => {
  it("name a token with no known symbol by its short mint, never a bare ?", () => {
    const MID = testMint(7);
    const step = (inSymbol: string | null, outSymbol: string | null, outMint = MID) =>
      ({ inSymbol, outSymbol, inMint: MID, outMint }) as Parameters<typeof routePath>[0][number];
    expect(routePath([step("INFINITE", "SOL"), step("SOL", null), step(null, "USDC")])).toBe(
      "INFINITE → SOL → US51…ELFx → USDC",
    );
  });
});
