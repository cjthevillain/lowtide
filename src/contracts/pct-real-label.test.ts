import { describe, expect, it } from "vitest";
import { pctRealLabel, pctRealWhole, wholePctDown } from "./format";
import { shareHeadline } from "./share-link";
import { sharePctOf } from "./rules";

describe("% real as it is written", () => {
  it("rounds down to a whole number, so it never reads more than came back", () => {
    expect(pctRealLabel(0)).toBe("0");
    expect(pctRealLabel(0.4)).toBe("0");
    expect(pctRealLabel(94.67)).toBe("94");
    expect(pctRealLabel(99.4)).toBe("99");
    expect(pctRealLabel(99.5)).toBe("99");
    expect(pctRealLabel(99.96)).toBe("99");
    expect(pctRealLabel(100)).toBe("100");
  });

  it("keeps a float that means a whole number at that number", () => {
    expect(pctRealLabel(94.99999999999)).toBe("95");
    expect(pctRealLabel(99.9999999999)).toBe("100");
  });

  it("never reads over 100 or under 0", () => {
    expect(pctRealLabel(100.2)).toBe("100");
    expect(pctRealLabel(250)).toBe("100");
    expect(pctRealLabel(-3)).toBe("0");
  });

  it("marks a quote that beat the screen price with ≈", () => {
    expect(pctRealLabel(100, true)).toBe("≈100");
    expect(pctRealLabel(100.2, true)).toBe("≈100");
  });

  it("leaves unknown as null, so each place words it", () => {
    expect(pctRealLabel(null)).toBeNull();
    expect(pctRealLabel(null, true)).toBeNull();
  });

  it("is the number the share card and the Blink carry", () => {
    for (const [value, lag] of [
      [0.4, false],
      [72.99, false],
      [99.96, false],
      [100, true],
    ] as const) {
      const pct = sharePctOf(value, lag);
      expect(pctRealLabel(pct, lag)).toBe(pctRealLabel(value, lag));
    }
    expect(shareHeadline({ pct: sharePctOf(100, true), example: false, about: true })).toBe("My wallet is ≈100% real.");
    expect(shareHeadline({ pct: sharePctOf(99.96, false), example: true, about: false })).toBe(
      "This example basket is 99% real.",
    );
  });

  it("caps only % real: a share that comes back can read over 100", () => {
    expect(wholePctDown(103.7)).toBe(103);
    expect(pctRealWhole(103.7)).toBe(100);
  });
});
