/**
 * The chart's axis labels get the room they need: the % labels right of the grid ("102.5%" was cut off at the right
 * edge on 3 Dec), and the sale sizes under it never on top of each other or past the edge.
 */
import { describe, expect, it } from "vitest";
import type { CurvePoint } from "@/contracts";
import { axisPadRight, axisPct, labelWidth, xAxisLabels, yRange } from "./ExitDoorChart";

// Widths Chromium draws in Geist (px, from getComputedTextLength, 3 Dec 2026). The estimate must never be smaller.
const DRAWN: [string, number, number][] = [
  ["100%", 12, 31],
  ["102.5%", 12, 40],
  ["97.5%", 12, 33],
  ["$0", 13, 16],
  ["$5,000,000", 13, 70],
  ["$12,345,678", 13, 78],
];

describe("chart axis labels", () => {
  it("estimates a label at least as wide as Geist draws it, and not much wider", () => {
    for (const [text, size, px] of DRAWN) {
      expect(labelWidth(text, size), text).toBeGreaterThanOrEqual(px);
      expect(labelWidth(text, size), text).toBeLessThan(px + 6);
    }
  });

  it("writes shares as the axis does", () => {
    expect([102.5, 100, 97.5, 95, 92.5].map(axisPct)).toEqual(["102.5%", "100%", "97.5%", "95%", "92.5%"]);
  });

  it("keeps the usual 48 px for whole numbers and makes room for 97.5%", () => {
    expect(axisPadRight(["100%", "98%", "96%", "94%", "92%"])).toBe(48);
    expect(axisPadRight(["100%", "75%", "50%", "25%", "0%"])).toBe(48);
    const pad = axisPadRight(["100%", "97.5%", "95%", "92.5%", "90%"]);
    // The label starts 13 px right of the grid (the end dot's 5 px radius and 8 px clear) and Geist draws "100%" 31 px
    // wide and "97.5%" 33 px: both must end inside the chart.
    expect(pad).toBeGreaterThanOrEqual(13 + 33);
  });

  it("drops a round size that would touch the whole bag's label, and keeps the end label inside", () => {
    const width = 272;
    const right = width - 51;
    const x = (v: number) => 24 + (v / 12_345_678) * (right - 24);
    const out = xAxisLabels(
      [5_000_000, 10_000_000].map((v) => ({ v, at: x(v) })),
      { v: 12_345_678, at: right },
      width,
    );
    expect(out.ticks.map((t) => t.v)).toEqual([5_000_000]);
    expect(out.endAt + labelWidth("$12,345,678", 13) / 2).toBeLessThanOrEqual(width);
  });

  it("keeps every round size when there is room", () => {
    const width = 520;
    const right = width - 40;
    const x = (v: number) => 24 + (v / 1520) * (right - 24);
    const out = xAxisLabels(
      [500, 1000].map((v) => ({ v, at: x(v) })),
      { v: 1520, at: right },
      width,
    );
    expect(out.ticks.map((t) => t.v)).toEqual([500, 1000]);
    expect(out.endAt).toBe(right);
  });
});

describe("the % axis", () => {
  const at = (...pcts: (number | null)[]) => pcts.map((pctReceived) => ({ pctReceived }) as CurvePoint);

  it("tops out at 100% when no sale prices above the screen price", () => {
    expect(yRange(at(99.9, 97.2, 94.1))).toEqual({ lo: 92, hi: 100, labels: [100, 98, 96, 94, 92] });
    expect(yRange(at(null))).toEqual({ lo: 0, hi: 100, labels: [100, 75, 50, 25, 0] });
  });

  it("reaches a sale that prices a little above the screen price without a rounded-up top label", () => {
    const r = yRange(at(100.05, 97, 94));
    expect(r.labels[0]).toBe(100);
    expect(r.hi).toBe(100.05);
    expect(r.lo).toBeLessThanOrEqual(94);
  });

  it("never labels a share above 100%, even when a sale prices above the screen price", () => {
    expect(yRange(at(106.2, 101, 98.7, 94.1))).toEqual({ lo: 85, hi: 106.2, labels: [100, 95, 90, 85] });
    expect(yRange(at(108.3, 104))).toEqual({ lo: 100, hi: 108.3, labels: [100] });
  });
});
