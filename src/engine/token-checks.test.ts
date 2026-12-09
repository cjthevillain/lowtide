/**
 * The verdict's seven checks and their flag lines. TEST DATA: every value below is a synthetic input placed on or
 * next to a rule's line; none of it is market data.
 */
import { describe, expect, it } from "vitest";
import { TOKEN_CHECK_RULES_TEXT } from "@/contracts/rules";
import { tokenChecksOf, type TokenCheckFacts } from "./token-checks";

const AT = Date.parse("2026-12-07T05:40:00Z");
const read = <V>(value: V) => ({ value, at: AT });
const calm: TokenCheckFacts = {
  poolAgeHours: read(72),
  change24hPct: read(12),
  top10Pct: read(24),
  creatorPct: read(0),
  lookalike: read(null),
  transferBps: read(0),
  authorities: read({ mint: false, freeze: false }),
};
const run = (f: Partial<TokenCheckFacts>) => tokenChecksOf({ ...calm, ...f });
const standing = (f: Partial<TokenCheckFacts>) =>
  run(f)
    .checks.filter((c) => c.standsOut)
    .map((c) => c.id);

describe("the verdict's checks (test data)", () => {
  it("a calm token: seven values in words, nothing stands out, no lines", () => {
    const r = run({});
    expect(r.checks.map((c) => [c.label, c.value])).toEqual([
      ["Pool age", "3 days"],
      ["Price, 24 hours", "Up 12.0%"],
      ["Top 10 wallets", "Hold 24%"],
      ["Creator", "Holds 0%"],
      ["Lookalike name", "None found"],
      ["Token fee", "None"],
      ["Token controls", "None left"],
    ]);
    expect(r.lines).toEqual([]);
  });

  it("each rule's line: a pool under 48 hours, 50% top 10, 10% creator", () => {
    expect(standing({ poolAgeHours: read(47.9) })).toEqual(["pool_age"]);
    expect(standing({ poolAgeHours: read(48) })).toEqual([]);
    expect(standing({ top10Pct: read(50) })).toEqual(["top10"]);
    expect(standing({ top10Pct: read(49.9) })).toEqual([]);
    expect(standing({ creatorPct: read(10) })).toEqual(["creator"]);
    expect(standing({ creatorPct: read(9.99) })).toEqual([]);
    expect(run({ poolAgeHours: read(17) }).lines[0]!.text).toBe("The largest pool opened 17 hours ago.");
  });

  it("the price rule: a move of 50% or more either way in 24 hours", () => {
    expect(standing({ change24hPct: read(50) })).toEqual(["price_24h"]);
    expect(standing({ change24hPct: read(-50) })).toEqual(["price_24h"]);
    expect(standing({ change24hPct: read(49.99) })).toEqual([]);
    const up = run({ change24hPct: read(573.5) });
    expect(up.checks[1]!.value).toBe("Up 573.5%");
    expect(up.lines).toEqual([expect.objectContaining({ code: "price_move", tone: "warn" })]);
    expect(up.lines[0]!.text).toBe("The price is up 574% in the last 24 hours.");
    const down = run({ change24hPct: read(-62.4) });
    expect(down.checks[1]!.value).toBe("Down 62.4%");
    expect(down.lines[0]!.text).toBe("The price is down 62% in the last 24 hours.");
    expect(run({ change24hPct: read(0) }).checks[1]!.value).toBe("No change");
  });

  it("the price value uses the token picker's one decimal; the line keeps whole numbers", () => {
    const value = (pct: number) => run({ change24hPct: read(pct) }).checks[1]!.value;
    expect(value(-0.08)).toBe("Down 0.1%");
    expect(value(15.06)).toBe("Up 15.1%");
    expect(value(15)).toBe("Up 15.0%");
    expect(value(1234.56)).toBe("Up 1,234.6%");
    expect(value(0.04)).toBe("No change");
    expect(value(-0.049)).toBe("No change");
    expect(value(0.05)).toBe("Up 0.1%");
    const big = run({ change24hPct: read(-61.96) });
    expect(big.checks[1]!.value).toBe("Down 62.0%");
    expect(big.lines[0]!.text).toBe("The price is down 62% in the last 24 hours.");
  });

  it("a lookalike is a bad line; a transfer tax and the authorities warn", () => {
    const hit = { id: "bonk", symbol: "bonk", name: "Bonk", mint: null, rank: 60, matchedOn: "symbol" as const };
    const r = run({ lookalike: read(hit), transferBps: read(250) });
    expect(r.checks[4]).toMatchObject({ value: "Same symbol as Bonk", standsOut: true });
    expect(r.checks[5]).toMatchObject({ value: "2.5% each time", standsOut: true });
    expect(r.lines.map((l) => [l.code, l.tone])).toEqual([
      ["lookalike", "bad"],
      ["transfer_fee", "warn"],
    ]);
  });

  it("mint and freeze both on: one check, one line", () => {
    const r = run({ authorities: read({ mint: true, freeze: true }) });
    expect(r.checks.filter((c) => c.standsOut).map((c) => [c.id, c.value])).toEqual([
      ["authorities", "Can make more, can freeze"],
    ]);
    expect(r.lines.map((l) => [l.code, l.tone, l.text])).toEqual([
      ["mint_freeze_authority", "warn", "Someone can still make more of this token and freeze wallets that hold it."],
    ]);
    const mint = run({ authorities: read({ mint: true, freeze: false }) });
    expect(mint.checks[6]!.value).toBe("Can make more");
    expect(mint.lines.map((l) => [l.code, l.text])).toEqual([
      ["mint_authority", "Someone can still make more of this token."],
    ]);
    const freeze = run({ authorities: read({ mint: false, freeze: true }) });
    expect(freeze.checks[6]!.value).toBe("Can freeze wallets");
    expect(freeze.lines.map((l) => [l.code, l.text])).toEqual([
      ["freeze_authority", "Someone can still freeze wallets that hold it, so they can’t sell."],
    ]);
  });

  it("the count matches the lines: one line for each check that stands out", () => {
    const hit = { id: "bonk", symbol: "bonk", name: "Bonk", mint: null, rank: 60, matchedOn: "symbol" as const };
    const r = run({
      poolAgeHours: read(5),
      change24hPct: read(-80),
      top10Pct: read(90),
      creatorPct: read(40),
      lookalike: read(hit),
      transferBps: read(100),
      authorities: read({ mint: true, freeze: true }),
    });
    expect(r.checks.filter((c) => c.standsOut)).toHaveLength(7);
    expect(r.lines).toHaveLength(7);
    for (const authorities of [
      { mint: true, freeze: false },
      { mint: false, freeze: true },
      { mint: true, freeze: true },
    ]) {
      const one = run({ authorities: read(authorities) });
      expect(one.lines).toHaveLength(one.checks.filter((c) => c.standsOut).length);
    }
  });

  it("a fact that could not be read has no value and never stands out", () => {
    const r = tokenChecksOf({
      poolAgeHours: null,
      change24hPct: null,
      top10Pct: null,
      creatorPct: null,
      lookalike: null,
      transferBps: null,
      authorities: null,
    });
    expect(r.checks.every((c) => c.value === null && !c.standsOut)).toBe(true);
    expect(r.lines).toEqual([]);
  });

  it("the rules sentence names every line", () => {
    expect(TOKEN_CHECK_RULES_TEXT).toBe(
      "A check stands out when the pool is under 48 hours old, the price moved 50% or more in 24 hours, the top 10 wallets hold 50% or more, the creator holds 10% or more, the name copies a bigger coin, the token takes its own fee each time it moves, or someone can still make more of it or freeze wallets.",
    );
  });
});
