import { describe, expect, it } from "vitest";
import { NOTCH_LINKS, ZONES, islandWidth, pageProgress, progress, showAfter, zoneOfLink } from "./notch-map";

describe("the notch's section map", () => {
  it("lights the links as drawn: the app is How it works, more things and Share Features, Nothing hidden How we calculate", () => {
    const by = Object.fromEntries(
      ZONES.flatMap((z) => z.ids.map((id) => [id, z.link === null ? null : NOTCH_LINKS[z.link]!.label])),
    );
    expect(by).toEqual({
      s1: null,
      s2: null,
      s3: "How it works",
      s4: "How it works",
      s5: "Features",
      s6: "Features",
      s7: "Features",
      s8: "How we calculate",
      s9: "Questions",
      s11: "Questions",
    });
  });

  it("names every zone on the phone island, the hero as On this page with no line", () => {
    expect(ZONES.map((z) => z.label)).toEqual([
      "On this page",
      "What we found",
      "How it works",
      "Features",
      "How we calculate",
      "Questions",
    ]);
    expect(ZONES[0]!.line).toBe(false);
    expect(ZONES.slice(1).every((z) => z.line)).toBe(true);
  });

  it("scrolls a link to the first zone it lights", () => {
    expect([0, 1, 2, 3].map(zoneOfLink)).toEqual([2, 3, 4, 5]);
  });

  it("shows past the page nav: 80 from 768, 68 on phones", () => {
    expect([showAfter(true), showAfter(false)]).toEqual([80, 68]);
  });
});

describe("the reading line", () => {
  // A 1000 high window: the line sits at 400.
  it("fills from the zone's top to its bottom, clamped", () => {
    expect(progress(0, 1000, 9000, 1000, 2000)).toBe(0);
    expect(progress(1100, 1000, 9000, 1000, 2000)).toBe(0.5);
    expect(progress(5000, 1000, 9000, 1000, 2000)).toBe(1);
  });

  it("is full at the page end, even when the zone runs below the last line position", () => {
    // The page scrolls to 9000 at most, so the line never passes 9400; a zone from 9000 to 10000 ends there.
    expect(progress(9000, 1000, 9000, 9000, 10000)).toBe(1);
    expect(progress(8800, 1000, 9000, 9000, 10000)).toBe(0.5);
  });

  it("follows the whole page on How we calculate", () => {
    expect([pageProgress(0, 2000), pageProgress(1000, 2000), pageProgress(2000, 2000), pageProgress(0, 0)]).toEqual([
      0, 0.5, 1, 0,
    ]);
  });

  it("sizes the island to its label", () => {
    expect(islandWidth(100)).toBe(183);
  });
});
