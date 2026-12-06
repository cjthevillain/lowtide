/**
 * The first-visit guide's words and card placement. Boxes are document coordinates; the numbers are layouts like the
 * wallet page's at 390 and 1440 px (TEST DATA, not measured from the page: e2e/guide.spec.ts checks the real page).
 */
import { describe, expect, it } from "vitest";
import type { WalletReport } from "@/contracts/client";
import { CARET_W, GAP, cardWidth, guideSteps, placeCard, scrollGoal, type Box } from "./place";

const report = (value: number | null, priceLag = false) =>
  ({ totals: { pctReal: value === null ? { value: null } : { value, priceLag } } }) as unknown as WalletReport;
const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });
const view = (w: number, h: number, top = 0): Box => ({ left: 0, top, right: w, bottom: top + h });

describe("guideSteps", () => {
  it("has the three steps, word for word, with % real as the page shows it (whole, rounded down)", () => {
    const s = guideSteps(report(80.97));
    expect(s.map((x) => [x.target, x.title])).toEqual([
      ["on-screen", "On screen"],
      ["sold-now", "If sold now"],
      ["real", "% real"],
    ]);
    expect(s[0]!.body).toBe("What most wallet apps show: each amount × its CoinGecko price, added up.");
    expect(s[1]!.body).toBe(
      "What live Jupiter sell quotes would pay for each whole bag, after the price slips and swap fees.",
    );
    expect(s[2]!.body).toBe(
      "If sold now ÷ On screen. 80% real means about $80 of every $100 on screen would come back in a full sale.",
    );
  });

  it('says "about 100%" when the quote beat the screen price, or at 100', () => {
    const about = "If sold now ÷ On screen. About 100% real means a full sale would pay about what the screen shows.";
    expect(guideSteps(report(100, true))[2]!.body).toBe(about);
    expect(guideSteps(report(100))[2]!.body).toBe(about);
    expect(guideSteps(report(99.99))[2]!.body).toContain("99% real means about $99 of every $100");
  });
});

describe("placeCard", () => {
  const credit: Box[] = [];

  it("desktop: under the ring, 12 px below, from the ring’s left edge, caret 28 px in", () => {
    const ring = box(286, 206, 240, 32);
    const p = placeCard(ring, { w: cardWidth(1440, true), h: 206 }, view(1440, 900), ["below", "above"], credit);
    expect(p).toMatchObject({ side: "below", fits: true, caret: 28 });
    expect(p.card).toEqual(box(286, 206 + 32 + GAP, 344, 206));
  });

  it("desktop % real: to the right of the gauge tile, top-aligned, caret 44 px down its left edge", () => {
    const ring = box(662, 110, 116, 136);
    const p = placeCard(ring, { w: 344, h: 226 }, view(1440, 900), ["right", "below", "above"], credit);
    expect(p).toMatchObject({ side: "right", caret: 44 });
    expect(p.card).toEqual(box(778 + GAP, 110, 344, 226));
  });

  it("desktop % real near the right edge (1024 px): under it, moved left to stay in the window, caret still in the ring", () => {
    const ring = box(864, 120, 112, 128);
    const p = placeCard(ring, { w: 344, h: 226 }, view(1024, 768), ["right", "below", "above"], credit);
    expect(p.side).toBe("below");
    expect(p.card.right).toBe(1024 - 16);
    const caretX = p.card.left + p.caret;
    expect(caretX).toBeGreaterThanOrEqual(ring.left + 16);
    expect(caretX + CARET_W).toBeLessThanOrEqual(ring.right - 16);
  });

  it("phone: full width less 16 each side, at 16", () => {
    const p = placeCard(
      box(16, 194, 236, 32),
      { w: cardWidth(390, false), h: 200 },
      view(390, 764),
      ["below", "above"],
      credit,
    );
    expect(cardWidth(320, false)).toBe(288);
    expect(p.card).toEqual(box(16, 194 + 32 + GAP, 358, 200));
    expect(p.caret).toBe(28);
  });

  it("flips above when it would end within 16 px of the floor (the tab bar on phones)", () => {
    const ring = box(16, 520, 300, 84);
    const p = placeCard(ring, { w: 358, h: 230 }, view(390, 764), ["below", "above"], credit);
    expect(p).toMatchObject({ side: "above", fits: true });
    expect(p.card.bottom).toBe(520 - GAP);
  });

  it("never covers the credit: it takes the other side", () => {
    const ring = box(100, 300, 200, 40);
    const below = placeCard(ring, { w: 344, h: 200 }, view(1440, 900), ["below", "above"], [box(100, 400, 400, 16)]);
    expect(below.side).toBe("above");
  });

  it("when it fits nowhere it stays under the ring", () => {
    const p = placeCard(box(16, 200, 300, 84), { w: 288, h: 300 }, view(320, 488), ["below", "above"], credit);
    expect(p).toMatchObject({ side: "below", fits: false });
  });
});

describe("scrollGoal", () => {
  const placer = (ring: Box, h: number, winW: number, floor: number) => (top: number) =>
    placeCard(ring, { w: winW - 32, h }, { left: 0, right: winW, top, bottom: top + floor }, ["below", "above"], []);

  it("puts the ring in the middle of the window", () => {
    const ring = box(16, 1200, 300, 84);
    expect(scrollGoal(ring, 844, 764, 5000, placer(ring, 200, 390, 764))).toBe(1242 - 422);
  });

  it("stays within the page", () => {
    const ring = box(16, 194, 236, 32);
    expect(scrollGoal(ring, 844, 764, 5000, placer(ring, 200, 390, 764))).toBe(0);
    const low = box(16, 5100, 236, 32);
    expect(scrollGoal(low, 844, 764, 4500, placer(low, 200, 390, 764))).toBe(4500);
  });

  it("a short window: the ring and the card together, in the middle of the room above the tab bar", () => {
    const ring = box(16, 1000, 300, 84);
    const floor = 568 - 80;
    const y = scrollGoal(ring, 568, floor, 5000, placer(ring, 260, 320, floor));
    const group = 84 + GAP + 260;
    expect(y).toBe(Math.round(1000 - 16 - (floor - 32 - group) / 2));
    const after = placer(ring, 260, 320, floor)(y);
    expect(after).toMatchObject({ side: "below", fits: true });
  });
});
