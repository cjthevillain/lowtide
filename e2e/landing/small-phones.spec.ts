/**
 * Small phones (320 to 389): the hero peek, the S4 window and the S8 receipt keep one height from
 * loading to loaded. The summary head stays one line ("If sold now" never wraps, the status ends in an ellipsis and
 * its loading words are "Example · Getting quotes…"), S4's Share button has its own 44 px row (a placeholder pill
 * while loading), the fee line keeps two lines and the receipt's money placeholders are 64 wide. From 390 up nothing
 * changes. The live example is the test fixture (landing-mock.ts), held back until the loading state is measured.
 * Also the theme button's tip: on hover and keyboard focus only, never after a tap.
 */
import type { Page } from "@playwright/test";
import { expect, settled, startWithPick, test } from "../fixtures";
import { FIXTURE_PATH } from "../support/landing-mock";

const PARTS = { peek: "[data-testid=peek]", s4: "[data-testid=app-wallet]", s8: "[data-testid=receipt]" } as const;

/** Serves the example once `release` is called, so the page can be measured while it loads. */
async function holdExample(page: Page) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(
    (u) => u.pathname === "/api/wallet/example-basket",
    async (r) => {
      await gate;
      await r.fulfill({ status: 200, contentType: "application/json", path: FIXTURE_PATH });
    },
  );
  return release;
}

const heights = (page: Page) =>
  page.evaluate(
    (parts) =>
      Object.fromEntries(
        Object.entries(parts).map(([k, s]) => [
          k,
          Math.round(document.querySelector(s)!.getBoundingClientRect().height),
        ]),
      ),
    PARTS,
  );

test.describe("small phones: the live parts keep their height", () => {
  test.skip(({ isMobile }) => !isMobile, "phone widths only");
  for (const width of [375, 360, 320]) {
    test(`${width}: peek, S4 and S8 are the same height loading and loaded`, async ({ page, errors }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const release = await holdExample(page);
      await page.goto("/");
      const peek = page.getByTestId("peek");
      // The short loading words, on one line beside "If sold now".
      const meta = peek.locator(".sg-sum-meta");
      await expect(meta).toContainText("Example · Getting quotes…");
      await expect(peek.getByText("Example · Asking for live sell quotes…")).toBeHidden();
      const label = peek.locator(".sg-sum-label");
      expect(await label.evaluate((el) => el.getBoundingClientRect().height)).toBe(20);
      expect(await meta.evaluate((el) => el.getBoundingClientRect().height)).toBe(18);
      // S4: the Share row is a 44 px placeholder pill the width of the card; the fee waits on a placeholder too.
      const s4 = page.getByTestId("app-wallet");
      const skel = s4.locator(".sg-share-skel");
      await expect(skel).toBeVisible();
      const bar = s4.locator(".sg-gcard-row").first();
      const [sk, row] = await Promise.all([skel.boundingBox(), bar.boundingBox()]);
      expect(sk!.height).toBe(44);
      expect(Math.round(sk!.width)).toBe(Math.round(row!.width));
      await expect(page.getByTestId("s4-fee")).not.toContainText("Not available");
      // The receipt's money placeholders are 64 wide; the If sold now and % real ones stay 80.
      const widths = await page
        .getByTestId("receipt")
        .locator(".sg-skel")
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));
      expect(widths).toEqual([64, 64, 64, 80, 80]);

      const loading = await heights(page);
      release();
      await expect(page.getByTestId("peek-value").locator(".sg-skel")).toHaveCount(0);
      await expect(s4.locator(".sg-share-btn")).toBeVisible();
      await expect(s4.locator(".sg-share-btn")).toHaveCSS("height", "44px");
      await expect(page.getByTestId("receipt").locator(".sg-skel")).toHaveCount(0);
      const loaded = await heights(page);
      expect(loaded, `heights at ${width}, loading ${JSON.stringify(loading)}`).toEqual(loading);
      expect(errors).toEqual([]);
    });
  }

  for (const width of [320, 360, 375, 390, 414]) {
    test(`${width}: each peek row's amounts stay clear of its status pill`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const release = await holdExample(page);
      await page.goto("/");
      release();
      const peek = page.getByTestId("peek");
      await expect(peek.getByTestId("peek-value").locator(".sg-skel")).toHaveCount(0);
      // The text's own boxes, not the span's: a nowrap line runs past its box and under the pill.
      const rows = await peek.locator(".sg-prow").evaluateAll((els) =>
        els.flatMap((row) => {
          const vals = row.querySelector(".sg-prow-vals");
          const pill = row.querySelector(".sg-prow-pill");
          if (!vals || !pill || getComputedStyle(vals).display === "none") return [];
          const range = document.createRange();
          range.selectNodeContents(vals);
          const rects = [...range.getClientRects()];
          return [
            {
              text: vals.textContent,
              right: Math.max(...rects.map((r) => r.right)),
              pill: pill.getBoundingClientRect().left,
              row: Math.round(row.getBoundingClientRect().height),
              lines: new Set(rects.map((r) => Math.round(r.top))).size,
            },
          ];
        }),
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) {
        expect(r.right, `${r.text} at ${width}`).toBeLessThanOrEqual(r.pill - 4);
        expect(r.lines, `${r.text} at ${width}`).toBeLessThanOrEqual(2);
      }
    });
  }

  test("390: the loading words and the Share slot are as built", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const release = await holdExample(page);
    await page.goto("/");
    await expect(page.getByTestId("peek").getByText("Example · Asking for live sell quotes…")).toBeVisible();
    await expect(page.getByTestId("app-wallet").locator(".sg-share-skel")).toBeHidden();
    release();
    await expect(page.getByTestId("app-wallet").locator(".sg-share-btn")).toBeVisible();
  });
});

test.describe("the theme button tip", () => {
  test("a tap never leaves the tip showing; keyboard focus shows it", async ({ page, isMobile }) => {
    test.skip(!isMobile, "touch");
    await startWithPick(page, "light");
    await page.goto("/");
    const a = page.getByTestId("theme-button");
    await expect(a).toHaveAttribute("aria-pressed", "false");
    await a.tap();
    await expect(a).toHaveAttribute("aria-pressed", "true");
    // The tip comes in after a 400 ms delay on hover or keyboard focus (a CSS transition): once every transition has
    // played out, it is still hidden.
    await settled(page);
    await expect(page.getByTestId("theme-tip")).toBeHidden();
    // The name and the pressed state stay.
    await expect(a).toHaveAccessibleName("Dark mode");
    // The keyboard: Shift+Tab from Connect wallet lands on it and the tip shows.
    await page.getByTestId("nav-connect").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(a).toBeFocused();
    await expect(page.getByTestId("theme-tip")).toBeVisible();
    await expect(page.getByTestId("theme-tip")).toHaveText("Switch to light");
  });

  test("a mouse hover and keyboard focus show the tip", async ({ page, isMobile }) => {
    test.skip(isMobile, "mouse");
    await startWithPick(page, "light");
    await page.goto("/");
    const a = page.getByTestId("theme-button");
    await expect(a).toHaveAttribute("aria-pressed", "false");
    await a.hover();
    await expect(page.getByTestId("theme-tip")).toBeVisible();
    // Inverted: light page, a #101114 tip with #FAFAF7 text.
    await expect(page.getByTestId("theme-tip")).toHaveCSS("background-color", "rgb(16, 17, 20)");
    await expect(page.getByTestId("theme-tip")).toHaveCSS("color", "rgb(250, 250, 247)");
    await page.mouse.move(5, 500);
    await expect(page.getByTestId("theme-tip")).toBeHidden();
    await page.getByTestId("nav-connect").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(a).toBeFocused();
    await expect(page.getByTestId("theme-tip")).toBeVisible();
    // Dark page: a #F3F4F1 tip with #0C0D10 text.
    await page.keyboard.press("Enter");
    await expect(a).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("theme-tip")).toHaveCSS("background-color", "rgb(243, 244, 241)");
    await expect(page.getByTestId("theme-tip")).toHaveCSS("color", "rgb(12, 13, 16)");
  });
});
