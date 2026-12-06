import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WalletReport, type Holding, type TokenRef } from "@/contracts";
import { ALERT_TEXT } from "@/server/watch/rules";
import {
  EXAMPLE_ALERT,
  EXAMPLE_ALERT_AT,
  barWeights,
  exitDoorRows,
  chapterAlert,
  noBuyersAlert,
  peekRows,
  pillOf,
  pillText,
  stepRows,
  worstFirst,
} from "./sea-view";

const report = WalletReport.parse(
  JSON.parse(fs.readFileSync(path.join(process.cwd(), "fixtures/example-basket.json"), "utf8")),
);
const clone = () => structuredClone(report);
const bySymbol = (r: typeof report, s: string) => r.holdings.find((h) => h.token.symbol === s)!;

describe("sea-view pills", () => {
  it("leads with the whole % real (rounded down) and always has the status word", () => {
    expect(pillText({ status: "price_slips", pct: 94.67, about: false })).toBe("94% · Price slips");
    expect(pillText({ status: "sells_in_full", pct: 100, about: true })).toBe("≈100% · Sells in full");
    expect(pillText({ status: "dead", pct: 0, about: false })).toBe("0% · Dead");
    expect(pillText({ status: "no_buyers", pct: 0, about: false })).toBe("0% · No buyers");
    expect(pillText({ status: "checking", pct: null, about: false })).toBe("Checking");
    expect(pillText({ status: "price_slips", pct: null, about: false })).toBe("Price slips");
    expect(pillText({ status: "unavailable", pct: null, about: false })).toBe("Not available");
    expect(pillText({ status: "lookalike", pct: 40, about: false })).toBe("Lookalike");
  });

  it("reads the % real and the price-lag mark from a holding", () => {
    expect(pillOf(bySymbol(report, "DELIA"))).toEqual({
      status: "price_slips",
      pct: bySymbol(report, "DELIA").pctReal.value,
      about: false,
    });
  });
});

describe("sea-view peek", () => {
  it("lists the worst rows first and groups the rest when they share a status", () => {
    const rows = peekRows(report);
    expect(rows.map((r) => r.name)).toEqual(["TED", "DELIA", "INFINITE", "Bonk, JUP, SOL"]);
    const g = rows[3]!;
    const parts = ["Bonk", "JUP", "SOL"].map((s) => bySymbol(report, s));
    expect(g.screen).toBeCloseTo(
      parts.reduce((s, h) => s + h.onScreenUsd.value!, 0),
      9,
    );
    expect(g.sold).toBeCloseTo(
      parts.reduce((s, h) => s + h.sellNowUsd.value!, 0),
      9,
    );
    expect(g.pill.status).toBe("sells_in_full");
    expect(g.tokens.map((t: TokenRef) => t.symbol)).toEqual(["Bonk", "JUP", "SOL"]);
  });

  it("shows four single rows when the rest do not share one status", () => {
    const r = clone();
    bySymbol(r, "SOL").status = "price_slips";
    expect(peekRows(r).map((x) => x.name)).toEqual(["TED", "DELIA", "INFINITE", "SOL"]);
  });

  it("keeps an unknown sum unknown (never 0)", () => {
    const r = clone();
    const bonk = bySymbol(r, "Bonk");
    bonk.sellNowUsd = { value: null, reason: "pending", source: "jupiter" } as Holding["sellNowUsd"];
    const g = peekRows(r)[3]!;
    expect(g.sold).toBeNull();
    expect(g.pill.pct).toBeNull();
  });

  it("marks a group whose quotes beat the screen price as about 100%", () => {
    const r = clone();
    for (const s of ["Bonk", "JUP", "SOL"]) {
      const h = bySymbol(r, s);
      h.sellNowUsd = { ...h.sellNowUsd, value: h.onScreenUsd.value! * 1.01 } as Holding["sellNowUsd"];
    }
    const g = peekRows(r)[3]!;
    expect(g.pill).toMatchObject({ pct: 100, about: true });
    expect(pillText(g.pill)).toBe("≈100% · Sells in full");
  });

  it("orders by status, then % real", () => {
    expect(
      worstFirst(report.holdings)
        .map((h) => h.token.symbol)
        .slice(0, 3),
    ).toEqual(["TED", "DELIA", "INFINITE"]);
  });
});

describe("sea-view how it works and bar", () => {
  it("step 2 shows two price-slips rows and one other row by name", () => {
    expect(stepRows(report).map((r) => r.name)).toEqual(["DELIA", "INFINITE", "Bonk"]);
  });

  it("groups the exit doors by kind, names by symbol", () => {
    expect(exitDoorRows(report)).toEqual([
      { kind: "whole_bag", names: "Bonk, JUP, SOL", label: "Whole bag" },
      { kind: "part_of_bag", names: "DELIA, INFINITE", label: "Part of bag" },
      { kind: "none", names: "TED", label: "None" },
    ]);
  });

  it("bar weights come from the totals; unknown totals give no bar", () => {
    const w = barWeights(report)!;
    expect(w.kept).toBeCloseTo(report.totals.ifSoldNowUsd.value!, 9);
    expect(w.noBuyers).toBeCloseTo(report.totals.gap.noBuyersUsd.value!, 9);
    const r = clone();
    r.totals.ifSoldNowUsd = { value: null, reason: "pending", source: "jupiter" } as typeof r.totals.ifSoldNowUsd;
    expect(barWeights(r)).toBeNull();
  });
});

describe("sea-view chapter 3 alert", () => {
  const ted = bySymbol(report, "TED");
  const seen = (value: number) => ({ value, source: "coingecko" as const, at: report.snapshotAt });

  it("is the server alert template, word for word", () => {
    expect(noBuyersAlert("TED", 401.74)).toBe(ALERT_TEXT.no_buyers(ted.token, seen(401.74)));
    expect(noBuyersAlert("TED", 1520.4)).toBe(ALERT_TEXT.no_buyers(ted.token, seen(1520.4)));
    expect(noBuyersAlert("TED", null)).toBe(ALERT_TEXT.no_buyers(ted.token, null));
    expect(EXAMPLE_ALERT).toBe(ALERT_TEXT.no_buyers({ ...ted.token, symbol: "TED" }, seen(401.74)));
  });

  it("uses the live TED value when the snapshot has TED with no route, else the fixed example", () => {
    const live = chapterAlert(report);
    expect(live.live).toBe(true);
    expect(live.text).toBe(ALERT_TEXT.no_buyers(ted.token, seen(ted.onScreenUsd.value!)));
    expect(live.at).toBe(report.quotedTo);
    const r = clone();
    bySymbol(r, "TED").quote = { kind: "not_quoted", reason: "pending" } as Holding["quote"];
    expect(chapterAlert(r)).toEqual({ text: EXAMPLE_ALERT, at: EXAMPLE_ALERT_AT, live: false });
    expect(chapterAlert(null).live).toBe(false);
  });
});
