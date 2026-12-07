import { describe, expect, it } from "vitest";
import {
  leakFactsOf,
  leakPill,
  leakQuery,
  leakSigningText,
  leakWords,
  parseShareLeak,
  shareSymbol,
  type LeakCandidate,
} from "./share-leak";

const top = (over: Partial<LeakCandidate> = {}): LeakCandidate => ({
  merged: false,
  sharePct: 90,
  status: "dead",
  symbol: "TED",
  tokenPctReal: 0,
  ...over,
});
const at = (pctReal: number, t: LeakCandidate | null = top(), priceLag = false) =>
  leakFactsOf({ pctReal, priceLag, top: t });

describe("the leak rule", () => {
  it("names the top row at 40% of the gap or more, never at 39%", () => {
    expect(at(75, top({ sharePct: 40 }))).toEqual({ symbol: "TED", gapSharePct: 40, status: "dead", tokenPctReal: 0 });
    expect(at(75, top({ sharePct: 39 }))).toBeNull();
    expect(at(75, top({ sharePct: null }))).toBeNull();
  });

  it("only at 95% real or less, and never with a price lag", () => {
    expect(at(95)).not.toBeNull();
    expect(at(96)).toBeNull();
    expect(at(75, top(), true)).toBeNull();
  });

  it("never names a merged row, a row that sells in full or a lookalike", () => {
    expect(at(75, top({ merged: true }))).toBeNull();
    expect(at(75, top({ status: "sells_in_full" }))).toBeNull();
    expect(at(75, top({ status: "lookalike" }))).toBeNull();
    expect(at(75, null)).toBeNull();
    expect(at(75, top({ status: "no_buyers" }))?.status).toBe("no_buyers");
    expect(at(75, top({ status: "price_slips", tokenPctReal: 12.9 }))).toMatchObject({ tokenPctReal: 12 });
    expect(at(75, top({ tokenPctReal: null }))).toBeNull();
  });

  it("keeps a symbol of 1 to 12 plain characters; anything else is “One token”", () => {
    expect(at(75, top({ symbol: " FORTFINITE " }))?.symbol).toBe("FORTFINITE");
    expect(at(75, top({ symbol: "TWELVECHARSX" }))?.symbol).toBe("TWELVECHARSX");
    expect(at(75, top({ symbol: "THIRTEENCHARS" }))?.symbol).toBeNull();
    expect(at(75, top({ symbol: "咪豆" }))?.symbol).toBeNull();
    expect(at(75, top({ symbol: "x.co/claim" }))?.symbol).toBeNull();
    expect(at(75, top({ symbol: "<b>" }))?.symbol).toBeNull();
    expect(shareSymbol("$WIF")).toBe("$WIF");
    expect(shareSymbol("")).toBeNull();
    expect(shareSymbol(null)).toBeNull();
  });
});

describe("the leak's words", () => {
  const ted = { symbol: "TED", gapSharePct: 90, status: "dead" as const, tokenPctReal: 0 };
  it("says it in percentages: the missing part is 100 minus the shown % real", () => {
    expect(leakWords(ted, 75).sentence).toBe("TED is 90% of the missing 25%.");
    expect(leakWords({ ...ted, symbol: null, gapSharePct: 100 }, 26).sentence).toBe(
      "One token is 100% of the missing 74%.",
    );
  });

  it("uses the app's pill words and tones", () => {
    expect(leakPill(ted)).toEqual({ text: "0% · Dead", tone: "down" });
    expect(leakPill({ ...ted, status: "no_buyers" })).toEqual({ text: "0% · No buyers", tone: "down" });
    expect(leakPill({ ...ted, status: "price_slips", tokenPctReal: 3 })).toEqual({
      text: "3% · Price slips",
      tone: "warn",
    });
  });

  it("signs the card's facts in one canonical line, with an empty symbol when nameless", () => {
    const f = { pct: 75, example: true, about: false };
    expect(leakSigningText(f, ted)).toBe("75|1|0|TED|90|d|0");
    expect(leakSigningText({ ...f, example: false }, { ...ted, symbol: null, status: "price_slips" })).toBe(
      "75|0|0||90|s|0",
    );
  });
});

describe("a link's leak", () => {
  const f = { pct: 75, example: true, about: false };
  const q = { t: "TED", g: "90", k: "d", r: "0", s: "3f9a1c07e2b4d685" };
  it("reads t, g, k, r and s, and writes them back the same way", () => {
    const leak = parseShareLeak(f, q)!;
    expect(leak).toEqual({ symbol: "TED", gapSharePct: 90, status: "dead", tokenPctReal: 0, sig: q.s });
    expect(leakQuery(leak)).toBe("t=TED&g=90&k=d&r=0&s=3f9a1c07e2b4d685");
    expect(leakQuery({ ...leak, symbol: "A B" })).toBe("t=A%20B&g=90&k=d&r=0&s=3f9a1c07e2b4d685");
    expect(parseShareLeak(f, { ...q, t: undefined })?.symbol).toBeNull();
  });

  it("reads values a router turned into numbers or quoted, as their text", () => {
    expect(parseShareLeak(f, { ...q, g: 90, r: 0 })?.gapSharePct).toBe(90);
    expect(parseShareLeak(f, { ...q, t: '"1000"' })?.symbol).toBe("1000");
  });

  it("drops anything out of form or out of the rules: no signature, a bad one, a bad number, a ≈100 card", () => {
    expect(parseShareLeak(f, { ...q, s: undefined })).toBeNull();
    expect(parseShareLeak(f, { ...q, s: "3f9a1c07" })).toBeNull();
    expect(parseShareLeak(f, { ...q, s: "3F9A1C07E2B4D685" })).toBeNull();
    expect(parseShareLeak(f, { ...q, g: "39" })).toBeNull();
    expect(parseShareLeak(f, { ...q, g: "090" })).toBeNull();
    expect(parseShareLeak(f, { ...q, r: "101" })).toBeNull();
    expect(parseShareLeak(f, { ...q, k: "l" })).toBeNull();
    expect(parseShareLeak(f, { ...q, t: "x.co/claim" })).toBeNull();
    expect(parseShareLeak(f, { ...q, t: " TED" })).toBeNull();
    expect(parseShareLeak(f, { ...q, t: ["TED", "BONK"] })).toBeNull();
    expect(parseShareLeak({ ...f, pct: 96 }, q)).toBeNull();
    expect(parseShareLeak({ pct: 100, example: false, about: true }, q)).toBeNull();
  });
});
