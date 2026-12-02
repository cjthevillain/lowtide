import { describe, expect, it } from "vitest";
import { formatMeasured, formatPct, formatRawAmount, formatUsd, shortAddress, splitUsd } from "./format";

describe("format", () => {
  it("formats USD with a real minus and never shows a tiny value as zero", () => {
    expect(formatUsd(1343.89)).toBe("$1,343.89");
    expect(formatUsd(-3409.27)).toBe("−$3,409.27");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.001)).toBe("<$0.01");
  });
  it("splits the hero value for dimmed decimals", () => {
    expect(splitUsd(8605.58)).toEqual({ whole: "$8,605", decimals: ".58" });
  });
  it("prints unknown as Not available", () => {
    expect(formatMeasured({ value: null }, formatUsd)).toBe("Not available");
    expect(formatMeasured({ value: 72 }, (n) => formatPct(n))).toBe("72%");
  });
  it("keeps raw amounts exact with BigInt", () => {
    expect(formatRawAmount("5706974123456", 6)).toBe("5,706,974.12");
    expect(formatRawAmount("18446744073709551615", 9)).toBe("18,446,744,073.7");
    expect(formatRawAmount("1000000", 6)).toBe("1");
  });
  it("shortens addresses", () => {
    expect(shortAddress("US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx")).toBe("US51…ELFx");
  });
});
