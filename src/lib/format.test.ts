import { describe, expect, it } from "vitest";
import {
  MINUS,
  aboutUsd,
  capitalise,
  formatAgo,
  formatComesBackPct,
  formatHours,
  formatLoss,
  formatMeasured,
  formatNumber,
  formatPct,
  formatPctChange,
  formatPrice,
  formatRawAmount,
  formatSignedUsd,
  formatSol,
  formatTokenAmount,
  formatTokenAmountShort,
  formatUsd,
  formatUsdCompact,
  formatUsdWhole,
  formatUtc,
  formatUtcRange,
  minOutRaw,
  pctRealWhole,
  shortAddress,
  splitUsd,
} from "./format";

describe("format", () => {
  it("formats USD with a real minus and never shows a tiny value as zero", () => {
    expect(formatUsd(1343.89)).toBe("$1,343.89");
    expect(formatUsd(-3409.27)).toBe("−$3,409.27");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.001)).toBe("<$0.01");
    expect(formatUsdWhole(945.2)).toBe("$945");
    expect(formatUsdWhole(1450.65)).toBe("$1,451");
  });
  it("prints a negative value that rounds to zero without a minus", () => {
    expect(formatUsd(-0.004)).toBe("$0.00");
    expect(formatUsd(-0)).toBe("$0.00");
    expect(formatUsd(-0.005)).toBe("−$0.01");
    expect(formatUsdWhole(-0.4)).toBe("$0");
    expect(formatPct(-0.4)).toBe("0%");
    expect(formatPct(-0.04, 1)).toBe("0.0%");
    expect(formatPct(-0.5)).toBe("−1%");
    expect(formatPct(-0.06, 1)).toBe("−0.1%");
  });
  it("uses U+2212 for every minus sign", () => {
    expect(MINUS).toBe("−");
    for (const s of [
      formatUsd(-1),
      formatSignedUsd(-1),
      formatLoss(1),
      formatPctChange(-3.74),
      formatPct(-2),
      formatUsdCompact(-36500),
    ]) {
      expect(s).toContain("−");
      expect(s).not.toContain("-");
    }
  });
  it("signs gains and losses", () => {
    expect(formatSignedUsd(1.2)).toBe("+$1.20");
    expect(formatSignedUsd(0)).toBe("$0.00");
    expect(formatLoss(3409.27)).toBe("−$3,409.27");
    expect(formatLoss(-12)).toBe("+$12.00");
  });
  it("splits the hero value for dimmed decimals", () => {
    expect(splitUsd(8605.58)).toEqual({ whole: "$8,605", decimals: ".58" });
    expect(splitUsd(0)).toEqual({ whole: "$0", decimals: ".00" });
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
  it("prints balances for tables and phone rows", () => {
    expect(formatTokenAmount("5706974123456", 6)).toBe("5,706,974");
    expect(formatTokenAmount("2800000000", 9)).toBe("2.8");
    expect(formatTokenAmount("150000000000000000", 18)).toBe("0.15");
    expect(formatTokenAmountShort("137661434000000", 6)).toBe("138M");
    expect(formatTokenAmountShort("3000000000000", 6)).toBe("3.0M");
    expect(formatTokenAmountShort("27609000000", 6)).toBe("28K");
    expect(formatTokenAmountShort("1300000000", 6)).toBe("1.3K");
    expect(formatTokenAmountShort("2800000000", 9)).toBe("2.8");
  });
  it("prints compact tile values", () => {
    expect(formatUsdCompact(36500)).toBe("$36.5K");
    expect(formatUsdCompact(1_020_000)).toBe("$1.02M");
    expect(formatUsdCompact(12_870_000)).toBe("$12.9M");
    expect(formatUsdCompact(812.4)).toBe("$812");
    expect(formatUsdCompact(0.39)).toBe("$0.39");
    expect(formatUsdCompact(0.0000004)).toBe("Under $0.01");
  });
  it("prints unit prices with four significant digits below 1", () => {
    expect(formatPrice(0.00025421)).toBe("$0.0002542");
    expect(formatPrice(72.1354)).toBe("$72.14");
    expect(formatPrice(0.5)).toBe("$0.50");
    expect(formatPrice(0.2385195)).toBe("$0.2385");
    expect(formatPrice(0)).toBe("$0.00");
  });
  it("rounds % real down so 94.7 never reads as the 95% line", () => {
    expect(pctRealWhole(94.67)).toBe(94);
    expect(pctRealWhole(85.12)).toBe(85);
    expect(pctRealWhole(100)).toBe(100);
    expect(pctRealWhole(0)).toBe(0);
  });
  it("prints 24h changes with a sign", () => {
    expect(formatPctChange(611.8)).toBe("+611.8%");
    expect(formatPctChange(1548.4)).toBe("+1,548.4%");
    expect(formatPctChange(-3.742)).toBe("−3.7%");
  });
  it("prints SOL from lamports and the minimum out at the slippage", () => {
    expect(formatSol("4500000")).toBe("0.0045 SOL");
    expect(formatSol(5000)).toBe("0.000005 SOL");
    expect(minOutRaw("751560928", 50)).toBe("747803123");
  });
  it("writes times in UTC", () => {
    expect(formatUtc("2026-12-02T14:02:09.000Z")).toBe("2 Dec 2026, 14:02 UTC");
    expect(formatUtcRange("2026-12-02T14:01:00.000Z", "2026-12-02T14:04:59.000Z")).toBe(
      "2 Dec 2026, 14:01 to 14:04 UTC",
    );
    expect(formatUtcRange("2026-12-02T14:01:00.000Z", "2026-12-02T14:01:30.000Z")).toBe("2 Dec 2026, 14:01 UTC");
    const now = Date.parse("2026-12-02T14:10:00.000Z");
    expect(formatAgo("2026-12-02T14:09:48.000Z", now)).toBe("12s ago");
    expect(formatAgo("2026-12-02T14:01:00.000Z", now)).toBe("9\u00a0min ago");
    expect(formatHours(16.2)).toBe("16 hours");
  });
  it("says how much comes back on Check to a tenth, rounded down, in the table and the sentence alike", () => {
    expect(formatComesBackPct(99.86)).toBe("99.8%");
    expect(formatComesBackPct(92.8)).toBe("92.8%");
    expect(formatComesBackPct(0)).toBe("0.0%");
    expect(formatComesBackPct(100.04)).toBe("100.0%");
    expect(formatComesBackPct(0.7 * 100)).toBe("70.0%"); // 70.00000000000001 and 69.99999999999999 both read 70.0%
    expect(formatComesBackPct(69.99999999999999)).toBe("70.0%");
  });
  it("shortens addresses", () => {
    expect(shortAddress("US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx")).toBe("US51…ELFx");
  });
});

describe("small sums in dollars (the network fee and rent back)", () => {
  it("under a cent is “under $0.01”; from a cent, “about” and two decimals", () => {
    expect(aboutUsd(0)).toBe("under $0.01");
    expect(aboutUsd(0.0009)).toBe("under $0.01");
    expect(aboutUsd(0.00999)).toBe("under $0.01");
    expect(aboutUsd(0.01)).toBe("about $0.01");
    expect(aboutUsd(0.034)).toBe("about $0.03");
    expect(aboutUsd(0.035)).toBe("about $0.04");
    expect(aboutUsd(2.8)).toBe("about $2.80");
    expect(aboutUsd(1234.5)).toBe("about $1,234.50");
  });

  it("an unknown or impossible value gives nothing, so the caller keeps its SOL words", () => {
    expect(aboutUsd(null)).toBeNull();
    expect(aboutUsd(Number.NaN)).toBeNull();
    expect(aboutUsd(-0.5)).toBeNull();
  });

  it("starts a table cell with a capital", () => {
    expect(capitalise(aboutUsd(0.001)!)).toBe("Under $0.01");
    expect(capitalise(aboutUsd(0.034)!)).toBe("About $0.03");
  });
});

describe("plain numbers", () => {
  it("groups, keeps the decimals asked for and prints a real minus", () => {
    expect(formatNumber(300_000)).toBe("300,000");
    expect(formatNumber(0.5, 2)).toBe("0.5");
    expect(formatNumber(12.345, 1, 1)).toBe("12.3");
    expect(formatNumber(-1.25, 2)).toBe(`${MINUS}1.25`);
    expect(formatNumber(-3, 1, 1)).not.toContain("-");
    expect(formatNumber(-0.0001)).toBe("0");
  });
});
