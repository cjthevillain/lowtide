import { describe, expect, it } from "vitest";
import { findLookalike } from "./lookalike";
import { lookalikeRefOf, lookalikeWords } from "./holding-reasons";
import type { CoinIndex } from "./sources/coingecko";
import { usdWords } from "@/contracts/format";
import { higherWords, moreWords, pctWords } from "./words";

describe("lookalikes", () => {
  const jup = { id: "jupiter", symbol: "jup", name: "Jupiter", mint: "MintOfRealJup", rank: 60 };
  const sol = {
    id: "solana",
    symbol: "sol",
    name: "Solana",
    mint: "So11111111111111111111111111111111111111112",
    rank: 6,
  };
  const btc = { id: "bitcoin", symbol: "btc", name: "Bitcoin", mint: null, rank: 1 };
  const btcOnSolana = {
    id: "some-btc-token",
    symbol: "btc",
    name: "Some BTC token",
    mint: "MintOfSomeBtcToken",
    rank: 400,
  };
  const index: CoinIndex = {
    bySolanaMint: new Map([
      ["MintOfRealJup", { id: "jupiter", symbol: "jup", name: "Jupiter" }],
      ["So11111111111111111111111111111111111111112", { id: "solana", symbol: "sol", name: "Solana" }],
      ["MintOfSomeBtcToken", { id: "some-btc-token", symbol: "btc", name: "Some BTC token" }],
    ]),
    bigBySymbol: new Map([
      ["jup", [jup]],
      ["sol", [sol]],
      ["btc", [btc, btcOnSolana]],
    ]),
    bigByName: new Map([
      ["jupiter", [jup]],
      ["bitcoin", [btc]],
    ]),
    at: 0,
  };
  it("same symbol or name as a big coin, different mint", () => {
    expect(findLookalike(index, "SomeOtherMint", "JUP", "Totally Jup")).toMatchObject({
      id: "jupiter",
      matchedOn: "symbol",
    });
    expect(findLookalike(index, "SomeOtherMint", "J", "Jupiter!")).toMatchObject({ id: "jupiter", matchedOn: "name" });
    expect(findLookalike(index, "SomeOtherMint", "s.o.l", null)).toMatchObject({ id: "solana" });
  });
  it("a big coin with no Solana mint counts too, and the biggest match wins", () => {
    expect(findLookalike(index, "SomeOtherMint", "BTC", "Moon BTC")).toMatchObject({
      id: "bitcoin",
      mint: null,
      matchedOn: "symbol",
    });
    expect(findLookalike(index, "SomeOtherMint", "XBT", "bit coin")).toMatchObject({
      id: "bitcoin",
      mint: null,
      matchedOn: "name",
    });
    // The token CoinGecko lists as a coin's own Solana mint is that coin, even when its symbol matches a bigger coin.
    expect(findLookalike(index, "MintOfSomeBtcToken", "BTC", "Some BTC token")).toBeNull();
  });
  it("the real coin is never its own lookalike, and unrelated names pass", () => {
    expect(findLookalike(index, "MintOfRealJup", "JUP", "Jupiter")).toBeNull();
    expect(findLookalike(index, "SomeOtherMint", "DELIA", "Delia")).toBeNull();
    expect(findLookalike(index, "SomeOtherMint", null, null)).toBeNull();
  });
  it("says in plain English which coin it copies, and carries the CoinGecko id", () => {
    const hit = findLookalike(index, "SomeOtherMint", "BTC", null)!;
    expect(lookalikeWords(hit)).toBe(
      "Same symbol as Bitcoin (BTC), a bigger coin that CoinGecko lists with no Solana address.",
    );
    expect(lookalikeRefOf(hit)).toEqual({ mint: null, symbol: "BTC", name: "Bitcoin", coingeckoId: "bitcoin" });
    const fakeJup = findLookalike(index, "SomeOtherMint", "JUP", null)!;
    expect(lookalikeWords(fakeJup)).toBe("Same symbol as Jupiter (JUP), a bigger token with a different address.");
  });
});

describe("plain-English numbers", () => {
  it("never rounds a share under 100% up to 100%", () => {
    expect(pctWords(99.88)).toBe("99.8%");
    expect(pctWords(100.3)).toBe("100%");
    expect(pctWords(2.69)).toBe("2.69%");
    expect(pctWords(23.4)).toBe("23%");
    expect(higherWords(43)).toBe("43% higher than");
    expect(higherWords(899)).toBe("899% higher than");
    expect(higherWords(1_753_683)).toBe("17,538 times");
    expect(moreWords(20)).toBe("20% more than");
    expect(moreWords(1100)).toBe("12 times");
  });
  it("formats dollars without NaN", () => {
    expect(usdWords(24_816.4)).toBe("$24,816");
    expect(usdWords(12.5)).toBe("$12.50");
    expect(usdWords(0)).toBe("$0");
    expect(usdWords(Number.NaN)).toBe("an unknown amount");
  });
});
