import { describe, expect, it } from "vitest";
import { USDC_MINT, WSOL_MINT, jupiterSellUrl, rawToDecimal } from "./jupiter-link";

const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

describe("rawToDecimal", () => {
  it("writes raw units as whole tokens, exactly, with no grouping or trailing zeros", () => {
    expect(rawToDecimal("15836992842311", 6)).toBe("15836992.842311");
    expect(rawToDecimal("1250000", 5)).toBe("12.5");
    expect(rawToDecimal("13000000000000", 6)).toBe("13000000");
    expect(rawToDecimal("120", 6)).toBe("0.00012");
    expect(rawToDecimal("1", 9)).toBe("0.000000001");
    expect(rawToDecimal("42", 0)).toBe("42");
  });

  it("keeps amounts too big for a float exact", () => {
    expect(rawToDecimal("123456789012345678901234567890", 9)).toBe("123456789012345678901.23456789");
  });

  it("gives no amount for zero, a negative or a malformed value", () => {
    expect(rawToDecimal("0", 6)).toBeNull();
    expect(rawToDecimal("-5", 6)).toBeNull();
    expect(rawToDecimal("1e9", 6)).toBeNull();
    expect(rawToDecimal("12.5", 6)).toBeNull();
    expect(rawToDecimal("10", -1)).toBeNull();
  });
});

describe("jupiterSellUrl", () => {
  it("sells the token for USDC with the amount filled in, in whole tokens", () => {
    const url = new URL(jupiterSellUrl(JUP, "250000000", 6));
    expect(url.origin + url.pathname).toBe("https://jup.ag/swap");
    expect(url.searchParams.get("sell")).toBe(JUP);
    expect(url.searchParams.get("buy")).toBe(USDC_MINT);
    expect(url.searchParams.get("inAmount")).toBe("250");
    expect([...url.searchParams.keys()]).toEqual(["sell", "buy", "inAmount"]);
  });

  it("leaves the amount out when it is not known", () => {
    const url = new URL(jupiterSellUrl(JUP, null, 6));
    expect(url.searchParams.has("inAmount")).toBe(false);
    expect(new URL(jupiterSellUrl(JUP, "0", 6)).searchParams.has("inAmount")).toBe(false);
  });

  it("buys SOL when the token sold is USDC itself", () => {
    const url = new URL(jupiterSellUrl(USDC_MINT, "5000000", 6));
    expect(url.searchParams.get("sell")).toBe(USDC_MINT);
    expect(url.searchParams.get("buy")).toBe(WSOL_MINT);
    expect(url.searchParams.get("inAmount")).toBe("5");
  });
});
