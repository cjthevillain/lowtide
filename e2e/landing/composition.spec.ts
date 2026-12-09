import type { Page } from "@playwright/test";
import { RESEARCH_USD } from "../../src/components/landing/research";
import { expect, expectNear, startWithPick, test } from "../fixtures";
import { fixture, mockLanding } from "../support/landing-mock";
import { shownTotals } from "../support/app-data";

/**
 * The landing's composition, in dark (where the raised surface shows): one display size for the headline, S2's
 * answer (34¢ of each $1) beside a tide tank drawn to the study's dollars, one gap between all sections, S3's answer
 * as the only raised step, and S6's Clean-up tile leading on desktop. Desktop 1440, tablet 768 and phone 390.
 */
const usd = (v: number) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IF_SOLD = usd(shownTotals(fixture).ifSoldNow);
const SECTIONS = ["s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"] as const;
/** The tank's bands, top to bottom: no buyers, price slips, then the water. */
const BANDS = [RESEARCH_USD.noRoute, RESEARCH_USD.priceImpact, RESEARCH_USD.ifSoldNow];
const ALL = BANDS.reduce((a, b) => a + b, 0);

const WIDTHS = [
  { width: 1440, h1: 104, gap: 168, tank: 420, real: 184 },
  { width: 768, h1: 60, gap: 168, tank: 300, real: 120 },
  { width: 390, h1: 42, gap: 104, tank: 300, real: 120 },
] as const;

const rect = (page: Page, sel: string) =>
  page.locator(sel).evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      return { top: r.top, height: r.height, width: r.width, mid: r.top + r.height / 2 };
    }),
  );
const style = (page: Page, sel: string, prop: string, pseudo?: string) =>
  page
    .locator(sel)
    .evaluateAll(
      (els, [p, ps]) => els.map((e) => getComputedStyle(e, ps || null).getPropertyValue(p!)),
      [prop, pseudo],
    );

test.describe("the landing's composition", () => {
  test.skip(({ isMobile }) => isMobile, "runs in the desktop project");

  for (const w of WIDTHS) {
    test(`at ${w.width} px: headline, S2's answer and tank, one section gap, S3's raised answer, S6's lead`, async ({
      page,
      errors,
    }) => {
      await mockLanding(page);
      await startWithPick(page, "dark");
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
      await page.setViewportSize({ width: w.width, height: 900 });
      await page.goto("/");
      await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
      await page.evaluate(() => document.fonts.ready);
      const desktop = w.width >= 1024;

      // S1: 104 px on desktop, two lines that never wrap on their own; tablet and phone keep 60 and 42.
      await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", `${w.h1}px`);
      if (desktop) for (const l of await rect(page, ".sg-h1-l")) expect(l.height).toBe(100);

      // S2: the struck $1.00, then 34¢ in the accent, the section's one accent moment.
      const s2 = page.getByTestId("s2");
      await expect(s2.locator(".sg-rwas s")).toHaveText("$1.00");
      await expect(s2.locator(".sg-rwas s")).toHaveCSS("text-decoration-line", "line-through");
      await expect(s2.locator(".sg-rreal")).toHaveText("34¢");
      await expect(s2.locator(".sg-rreal")).toHaveCSS("font-size", `${w.real}px`);
      await expect(s2.locator(".sg-rreal")).toHaveCSS("color", "rgb(98, 224, 255)");
      await expect(s2.locator(".sg-stats dt").first()).toHaveText("26.5%");

      // The tank: bands in proportion to the study's dollars, each label row centred on its band.
      const bands = await rect(page, "[data-testid=tank] > i");
      expectNear(
        bands.reduce((a, b) => a + b.height, 0),
        w.tank,
        "tank height",
        1,
      );
      for (const [i, b] of bands.entries()) expectNear(b.height, (BANDS[i]! / ALL) * w.tank, `band ${i} height`, 1);
      const rows = await rect(page, ".sg-tank-labels > div");
      for (const [i, r] of rows.entries()) expectNear(r.mid, bands[i]!.mid, `label ${i} centred on its band`, 1);
      await expect(page.locator(".sg-tank-labels .sg-tl-cents")).toHaveText(["−18¢", "−48¢", "34¢"]);

      // One gap: the same space above every section, none under it, and the same under the last.
      for (const s of SECTIONS) {
        const sec = page.getByTestId(s);
        await expect(sec, s).toHaveCSS("padding-top", `${w.gap}px`);
        await expect(sec, s).toHaveCSS("padding-bottom", s === "s9" ? `${w.gap}px` : "0px");
      }

      // S3: steps 1 and 2 sit on the page; step 3 is the only raised card, 1.3 times as wide on desktop, and the
      // arrows sit in the desktop gaps only.
      const shadows = await style(page, ".sg-step", "box-shadow");
      expect(shadows.slice(0, 2)).toEqual(["none", "none"]);
      expect(shadows[2]).toContain("-40px");
      expect((await style(page, ".sg-step", "background-color")).slice(0, 2)).toEqual([
        "rgba(0, 0, 0, 0)",
        "rgba(0, 0, 0, 0)",
      ]);
      const steps = await rect(page, ".sg-step");
      if (desktop) expect(steps[2]!.width / steps[0]!.width).toBeCloseTo(1.3, 1);
      expect(await style(page, ".sg-step:first-child", "display", "::after")).toEqual([desktop ? "block" : "none"]);

      // The raised surface marks the product: the peek, the feature cards, the share card and the receipt.
      for (const sel of [".sg-peek", ".sg-uicard", ".sg-card-wide", ".sg-receipt"])
        for (const sh of await style(page, sel, "box-shadow")) expect(sh, sel).toContain("-40px");

      // S6: on desktop Clean-up spans two columns and two rows, 1,251 at 152 px; below 1024 the list keeps its order.
      const kinds = await page
        .locator(".sg-more-card")
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")));
      expect(kinds).toEqual(["door", "look", "trash", "clock", "home", "desk"]);
      const cards = await rect(page, ".sg-more-card");
      if (desktop) {
        expect(cards[2]!.width).toBeGreaterThan(cards[0]!.width * 2);
        expectNear(cards[2]!.height, 2 * 288 + 24, "Clean-up tile height");
        await expect(page.locator(".sg-more-card[data-kind=trash] .sg-clean b")).toHaveCSS("font-size", "152px");
      } else {
        expect(cards[2]!.width).toBe(cards[0]!.width);
      }
      expect(errors).toEqual([]);
    });
  }
});
