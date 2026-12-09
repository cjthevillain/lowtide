import { describe, expect, it } from "vitest";
import { pctRealLabel, pctRealWhole, wholePctDown } from "./format";
import { shareHeadline } from "./share-link";
import { sharePctOf } from "./rules";
import { pctParts } from "./gap-shares";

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

describe("% real and the two parts of the gap, as whole percents", () => {
  it("keep % real as shown and share the rest, so the three add up to 100", () => {
    // 73.6% kept, 21.4% slips, 5% no buyers: rounding each would read 73 + 21 + 5 = 99.
    expect(pctParts(73.6, 21.4, 5)).toEqual({ kept: 73, slips: 22, noBuyers: 5 });
    expect(pctParts(85.1, 147.98, 401.74)).toEqual({ kept: 85, slips: 4, noBuyers: 11 });
    for (const [p, a, b] of [
      [0.4, 50, 50],
      [99.96, 1, 0],
      [33.3, 2, 1],
      [50, 0, 0],
    ] as const) {
      const r = pctParts(p, a, b);
      expect(r.kept, `${p}`).toBe(pctRealWhole(p));
      expect(r.kept + r.slips + r.noBuyers === 100 || (a === 0 && b === 0), `${p} ${a} ${b}`).toBe(true);
    }
  });
});
