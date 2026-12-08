import type { Page, Route } from "@playwright/test";
import { expect, expectNear, startWithPick, test } from "../fixtures";
import { fixture, mockLanding } from "../support/landing-mock";

/**
 * A few values taken from the landing's design (desktop 1440, tablet 768, phone 390, light and dark), so the landing
 * keeps matching it. `npm run maintainer:landing-pixel` compares the whole page with the design's exports (it needs
 * them locally); this keeps the key numbers in CI.
 */
const usd = (v: number) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IF_SOLD = usd(fixture.totals.ifSoldNowUsd.value!);
const SECTIONS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"] as const;

type Width = {
  width: number;
  /**
   * The designed section heights, S1 to S9 (S4 with its tab row; S9 with its eight questions, one row each closed),
   * less the label that sat over each heading.
   * Below 1024 S7's list under the card has a third bullet ("Name your biggest leak, or leave it off"): 32 more.
   * S5's footnote names the cards' data in one short phrase ("Example data from 3 Dec 2026"), a line shorter than the
   * design's two quote times at 1440 and 390. S2's lead ends with a line into the messy example (8 px above it, 44
   * px tall, one line from 390 px up): 24 more at 1440, where the lead sits beside the heading, 52 at 768 and 390.
   * S1 ends 16 px under the peek card, which has no tide bar (its rows say it in words), and on phones grows with it
   * so no token row is cut: 958 at 1440, 1198 at 768 and 1054 at 390, not the design's 980, 1220 and 1000. S9's
   * questions are one list split by hairlines, not eight cards, so it is shorter than the design: 771 at 1440, 661
   * at 768 and 653 at 390. S2 says its claims in general terms (per $1 on screen, no sample size in the copy): 896 at
   * 768 and 1066 at 390.
   */
  heights: number[];
  /** Height of the S4 tab row in the design, which the build leaves out. */
  tabRow: number;
  /** FAQ toggle: circle and icon size, icon stroke. */
  faq: [number, number, string];
  /** Shadow of the wide share card in S7. */
  shareCard: string;
  /** S2 research card shadow. */
  researchCard: string;
};

const WIDTHS: Width[] = [
  {
    width: 1440,
    heights: [958, 1008, 838, 1144, 2156, 848, 680, 845, 771],
    tabRow: 98,
    faq: [32, 14, "1.8px"],
    shareCard: "rgba(16, 17, 20, 0.12) 0px 24px 56px 0px",
    researchCard: "rgba(16, 17, 20, 0.05) 0px 12px 32px 0px",
  },
  {
    width: 768,
    heights: [1198, 896, 932, 802, 1644, 633, 558, 834, 661],
    tabRow: 74,
    faq: [28, 12, "2px"],
    shareCard: "rgba(16, 17, 20, 0.1) 0px 16px 40px 0px",
    researchCard: "none",
  },
  {
    width: 390,
    heights: [1054, 1066, 1194, 822, 2106, 719, 584, 902, 653],
    tabRow: 70,
    faq: [28, 12, "2px"],
    shareCard: "rgba(16, 17, 20, 0.1) 0px 16px 40px 0px",
    researchCard: "none",
  },
];

const height = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((el) => Math.round(el.getBoundingClientRect().height));
const css = (page: Page, sel: string, prop: string) =>
  page
    .locator(sel)
    .first()
    .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

test.describe("the landing keeps its designed sizes", () => {
  // One run is enough: the widths are set here, and the phone project's touch emulation does not change the layout.
  test.skip(({ isMobile }) => isMobile, "runs in the desktop project");

  for (const w of WIDTHS) {
    test(`at ${w.width} px: section heights, the S4 table, the FAQ toggle, the share card and the S8 band`, async ({
      page,
      errors,
    }) => {
      await mockLanding(page);
      // Light first, then dark, from the device.
      await startWithPick(page, "auto");
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
      await page.setViewportSize({ width: w.width, height: 900 });
      await page.goto("/");
      await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
      await page.evaluate(() => document.fonts.ready);

      const want = w.heights.map((h, i) => (SECTIONS[i] === "s4" ? h - w.tabRow : h));
      const got: number[] = [];
      for (const [i, s] of SECTIONS.entries()) {
        got.push(await height(page, s));
        expectNear(got[i]!, want[i]!, `${s} at ${w.width}`);
      }

      // S2: the research card's shadow (none on tablet and phone).
      expect(await css(page, "#research .sg-rcard", "box-shadow")).toBe(w.researchCard);
      // S4 table (desktop): rows 64 px and the head 36 px, lines inside.
      if (w.width >= 1024) {
        const tbl = page.getByTestId("s4").locator(".sg-tbl");
        const rowHeight = (sel: string) =>
          tbl
            .locator(sel)
            .first()
            .evaluate((el) => el.getBoundingClientRect().height);
        expectNear(await rowHeight("thead tr"), 36, "S4 table head");
        expectNear(await rowHeight("tbody tr"), 64, "S4 table row");
      }
      // S7: the wide share card's shadow.
      expect(await css(page, ".sg-card-wide", "box-shadow")).toBe(w.shareCard);
      // S8 band in light: no edge, white text.
      expect(await css(page, ".sg-band", "border-top-width")).toBe("0px");
      expect(await css(page, ".sg-band", "color")).toBe("rgb(255, 255, 255)");
      // S9: the FAQ toggle.
      const [circle, icon, stroke] = w.faq;
      const ic = page.locator(".sg-qa-ic").first();
      expect(await ic.evaluate((el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height])).toEqual([
        circle,
        circle,
      ]);
      expect(
        await ic.locator("svg").evaluate((el) => [el.getBoundingClientRect().width, getComputedStyle(el).strokeWidth]),
      ).toEqual([icon, stroke]);

      // Dark: the band gets a 1 px #2A2E35 edge and its own text colour; the cents are not dimmed. (Sections below
      // the fold may pick up the new scheme a frame later, so these checks retry.)
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
      const band = page.locator(".sg-band").first();
      await expect(band).toHaveCSS("border-top-width", "1px");
      await expect(band).toHaveCSS("border-top-color", "rgb(42, 46, 53)");
      await expect(band).toHaveCSS("color", "rgb(243, 244, 241)");
      await expect.poll(() => css(page, ".sg", "--cents")).toBe("#f3f4f1");
      await expect.poll(() => height(page, "s8"), { message: "S8 in dark: the band edge adds 2 px" }).toBe(got[7]! + 2);
      expect(errors).toEqual([]);
    });
  }

  // The live windows keep their size when the example lands, so a reader who has scrolled down sees nothing move.
  for (const w of WIDTHS) {
    test(`at ${w.width} px: S4 and S8 keep their designed heights from loading to loaded`, async ({ page, errors }) => {
      await mockLanding(page);
      const isFirst = (u: URL) => u.pathname === "/api/wallet/example-basket";
      const held: Route[] = [];
      await page.route(isFirst, (r) => void held.push(r));
      await startWithPick(page, "light");
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
      await page.setViewportSize({ width: w.width, height: 900 });
      await page.goto("/");
      await expect.poll(() => held.length).toBeGreaterThan(0);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByTestId("receipt")).toHaveAttribute("aria-busy", "true");
      const boxes = () =>
        page.evaluate(() => {
          const h = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().height;
          return {
            s4: h('[data-testid="s4"]'),
            window: h('[data-testid="s4"] .sg-win'),
            s8: h('[data-testid="s8"]'),
            receipt: h('[data-testid="receipt"]'),
          };
        });
      const loading = await boxes();
      await page.unroute(isFirst);
      for (const r of held) await r.fallback();
      await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
      await expect(page.locator(".sg [aria-busy]")).toHaveCount(0);
      const loaded = await boxes();
      expect(loading, `loading vs loaded at ${w.width}`).toEqual(loaded);
      const s4 = w.heights[3]! - w.tabRow;
      expectNear(loaded.s4, s4, `S4 at ${w.width}`);
      expectNear(loaded.s8, w.heights[7]!, `S8 at ${w.width}`);
      expect(errors).toEqual([]);
    });
  }
});
