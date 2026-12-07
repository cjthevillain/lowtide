import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WalletReport } from "@/contracts";
import { withLoss } from "@/engine/holding";
import { durationWords, legendPcts, nameList, noBuyersNote, slipTokens, slipsNote } from "./how-view";

const report = WalletReport.parse(
  JSON.parse(fs.readFileSync(path.join(process.cwd(), "fixtures/example-basket.json"), "utf8")),
);
const clone = () => structuredClone(report);
const bySymbol = (r: typeof report, s: string) => r.holdings.find((h) => h.token.symbol === s)!;

describe("the worked example notes", () => {
  it('names the two tokens that slip most, with "Mostly" when more slip', () => {
    expect(slipTokens(report).slice(0, 2)).toEqual(["Delia", "FORTNITE INFINITE"]);
    expect(slipsNote(report)).toBe(
      "Mostly Delia and FORTNITE INFINITE: selling a whole bag moves the price. Swap fees are already inside each quote.",
    );
  });

  it('drops "Mostly" when the named tokens are all that slip, and names none when nothing slips', () => {
    const r = clone();
    for (const s of ["JUP", "Bonk", "SOL"]) {
      const h = bySymbol(r, s);
      h.sellNowUsd = { ...h.sellNowUsd, value: h.onScreenUsd.value } as typeof h.sellNowUsd;
      h.lostUsd = withLoss(h).lostUsd;
    }
    expect(slipsNote(r)).toBe(
      "Delia and FORTNITE INFINITE: selling a whole bag moves the price. Swap fees are already inside each quote.",
    );
    expect(slipsNote(null)).toBe("Selling a whole bag moves the price. Swap fees are already inside each quote.");
  });

  it("says which token got no sell route, and its status", () => {
    expect(bySymbol(report, "TED").status).toBe("no_buyers");
    expect(noBuyersNote(report)).toBe("Ted Crypto: no sell route came back, but a pool still holds money.");
    const r = clone();
    bySymbol(r, "TED").status = "dead";
    expect(noBuyersNote(r)).toBe("Ted Crypto: no sell route came back, and it is Dead.");
  });

  it("names several no-route tokens together, and says so when every token got a route", () => {
    const r = clone();
    bySymbol(r, "JUP").quote = { kind: "no_route" } as never;
    expect(noBuyersNote(r)).toBe("Ted Crypto and Jupiter: no sell route came back.");
    const none = clone();
    bySymbol(none, "TED").quote = { kind: "quoted" } as never;
    expect(noBuyersNote(none)).toBe("Every token got a sell route back.");
  });

  it("joins names in plain English", () => {
    expect(nameList([])).toBe("");
    expect(nameList(["A"])).toBe("A");
    expect(nameList(["A", "B"])).toBe("A and B");
    expect(nameList(["A", "B", "C"])).toBe("A, B and C");
  });
});

describe("the bar legend", () => {
  it("keeps the gauge number and shares the rest so the three add up to 100", () => {
    const l = legendPcts(report)!;
    expect(l.kept).toBe(String(Math.floor(report.totals.pctReal.value!)));
    expect(Number(l.kept) + l.slips + l.noBuyers).toBe(100);
    // 85.1% kept, $147.98 slips and $401.74 no buyers of $3,694.12: 4% and 11%.
    expect(l).toEqual({ kept: "85", slips: 4, noBuyers: 11 });
  });

  it("is unknown while the snapshot is not in, never 0", () => {
    expect(legendPcts(null)).toBeNull();
    const r = clone();
    r.totals.pctReal = { value: null, reason: "pending" } as never;
    expect(legendPcts(r)).toBeNull();
  });
});

describe("cache durations in words", () => {
  it("reads seconds as the plainest unit", () => {
    expect(durationWords(3_600)).toBe("an hour");
    expect(durationWords(86_400)).toBe("a day");
    expect(durationWords(7_200)).toBe("2 hours");
    expect(durationWords(900)).toBe("15 minutes");
    expect(durationWords(45)).toBe("45 seconds");
  });
});
