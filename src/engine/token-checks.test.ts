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
      ["Price, 24 hours", "Up 12%"],
      ["Top 10 wallets", "Hold 24%"],
      ["Creator", "Holds 0%"],
      ["Lookalike name", "None found"],
      ["Transfer tax", "None"],
      ["Mint and freeze", "Both off"],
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
    expect(up.checks[1]!.value).toBe("Up 574%");
    expect(up.lines).toEqual([expect.objectContaining({ code: "price_move", tone: "warn" })]);
    expect(up.lines[0]!.text).toBe("The price is up 574% in the last 24 hours.");
    const down = run({ change24hPct: read(-62.4) });
    expect(down.checks[1]!.value).toBe("Down 62%");
    expect(down.lines[0]!.text).toBe("The price is down 62% in the last 24 hours.");
    expect(run({ change24hPct: read(0) }).checks[1]!.value).toBe("No change");
  });

  it("a lookalike is a bad line; a transfer tax and the authorities warn", () => {
    const hit = { id: "bonk", symbol: "bonk", name: "Bonk", mint: null, rank: 60, matchedOn: "symbol" as const };
    const r = run({ lookalike: read(hit), transferBps: read(250) });
    expect(r.checks[4]).toMatchObject({ value: "Same symbol as Bonk", standsOut: true });
    expect(r.checks[5]).toMatchObject({ value: "2.5% each transfer", standsOut: true });
    expect(r.lines.map((l) => [l.code, l.tone])).toEqual([
      ["lookalike", "bad"],
      ["transfer_fee", "warn"],
    ]);
  });

  it("mint and freeze both on: two lines, one check", () => {
    const r = run({ authorities: read({ mint: true, freeze: true }) });
    expect(r.checks.filter((c) => c.standsOut).map((c) => [c.id, c.value])).toEqual([["authorities", "Both still on"]]);
    expect(r.lines.map((l) => l.code)).toEqual(["mint_authority", "freeze_authority"]);
    expect(run({ authorities: read({ mint: false, freeze: true }) }).checks[6]!.value).toBe("Freeze still on");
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
      "A check stands out when the pool is under 48 hours old, the price moved 50% or more in 24 hours, the top 10 wallets hold 50% or more, the creator holds 10% or more, the name copies a bigger coin, the token has a transfer tax, or someone can still mint or freeze it.",
    );
  });
});
