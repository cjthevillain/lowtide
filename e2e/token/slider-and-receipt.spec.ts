/**
 * The sell slider's and the receipt's finer points: the thumb and the fill are already in place on arrival and on a
 * resize (they never glide there), the rail reaches past the first and the last step so no dot sits on its end caps,
 * the receipt's foot breaks only after a "·" (each part stays on one line) and its notes keep no lone last word, and
 * Review sale carries the same CoinGecko credit. Every /api answer is TEST DATA (sell-slider-data.ts).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, sideways, startWithPick, test } from "../fixtures";
import { mockToken, mockWallet } from "../support/app-mock";
import { slider, sliderFees, type SliderData } from "../support/sell-slider-data";
import { COINGECKO_API_URL } from "../../src/contracts/client";

const FOOT = "Prices: CoinGecko API · Sell quotes: Jupiter · Nothing was sold";

async function open(page: Page, data: SliderData = slider()) {
  await mockWallet(page, TEST_WALLET, data.report);
  await mockToken(page, data.detail.token.mint, data.detail);
  await page.goto(`/w/${TEST_WALLET}/t/${data.detail.token.mint}`);
  await expect(sliderOf(page)).toBeVisible();
}
const sliderOf = (page: Page) => page.getByRole("slider", { name: "How much of your DELIA to sell" });
const receipt = (page: Page) => page.getByRole("region", { name: "Receipt for this sale" });

/** From the first frame the thumb exists, its transform and the fill's width each frame for `ms`. */
async function sampleFromArrival(page: Page, ms: number) {
  await page.addInitScript((span) => {
    const w = window as unknown as { __moves: { t: number; thumb: string; fill: string }[] };
    w.__moves = [];
    let start = -1;
    const tick = (t: number) => {
      const thumb = document.querySelector("[data-testid=sale-thumb]");
      const fill = document.querySelector("[data-testid=sale-fill]");
      if (thumb && fill) {
        if (start < 0) start = t;
        w.__moves.push({ t: t - start, thumb: getComputedStyle(thumb).transform, fill: getComputedStyle(fill).width });
      }
      if (start < 0 || t - start < span) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, ms);
}

/** The CSS transitions running on the thumb and the fill. */
const moving = (page: Page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition)
        .filter((a) => {
          const el = (a.effect as KeyframeEffect | null)?.target as Element | null;
          return !!el?.matches("[data-testid=sale-thumb], [data-testid=sale-fill]");
        }).length,
  );

test.describe("sell slider details", () => {
  test("the thumb and the fill are in place on arrival and after a resize: no glide", async ({ page }) => {
    await sampleFromArrival(page, 400);
    await open(page);
    await page.waitForFunction(() => {
      const m = (window as unknown as { __moves: { t: number }[] }).__moves;
      return m.length > 0 && m.at(-1)!.t >= 300;
    });
    const moves = await page.evaluate(() => (window as unknown as { __moves: unknown[] }).__moves);
    const shapes = moves as { thumb: string; fill: string }[];
    const end = shapes.at(-1)!;
    expect(end.thumb, "the thumb sits on All").not.toBe("none");
    expect(
      shapes.filter((s) => s.thumb !== end.thumb || s.fill !== end.fill),
      "every frame from the first shows the final place",
    ).toEqual([]);
    // A resize moves the rail's steps: the thumb and the fill jump with them, they do not glide.
    const vp = page.viewportSize()!;
    await page.setViewportSize({ width: vp.width - 30, height: vp.height });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await moving(page), "no transition after a resize").toBe(0);
    // A key step still settles with its 160 ms glide.
    await sliderOf(page).focus();
    await page.keyboard.press("Home");
    await expect.poll(() => moving(page), { timeout: 150, intervals: [0, 10, 20] }).toBeGreaterThan(0);
  });

  test("the rail reaches 3 px past the first and the last step; the fill's left cap stays round", async ({ page }) => {
    await startWithPick(page, "auto");
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await open(page);
      for (const k of ["Home", "End"]) {
        await sliderOf(page).focus();
        await page.keyboard.press(k);
        // Measured once the thumb and the fill have glided to the end.
        await settled(page);
        const g = await page.evaluate(() => {
          const box = document.querySelector("[data-testid=sale-slider] [role=slider]")!.getBoundingClientRect();
          const rect = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
          const dots = [...document.querySelectorAll("[data-testid=sale-slider] [data-step]")].map((d) =>
            d.getBoundingClientRect(),
          );
          const fill = document.querySelector("[data-testid=sale-fill]")!;
          return {
            box: { left: box.left, right: box.right },
            rail: rect("[data-testid=sale-rail]"),
            band: rect("[data-testid=exit-door-band]"),
            fill: fill.getBoundingClientRect(),
            fillRadius: parseFloat(getComputedStyle(fill).borderTopLeftRadius),
            first: dots[0]!,
            last: dots.at(-1)!,
          };
        });
        const step0 = g.box.left + 14;
        const stepN = g.box.right - 14;
        const near = (a: number, b: number, what: string) => expect(Math.abs(a - b), what).toBeLessThan(0.6);
        near(g.rail.left, step0 - 3, `${theme} ${k}: the rail starts 3 px before step 0`);
        near(g.rail.right, stepN + 3, `${theme} ${k}: the rail ends 3 px after the last step`);
        near(g.band.left, g.rail.left, `${theme} ${k}: the exit-door band starts with the rail`);
        near(g.fill.left, g.rail.left, `${theme} ${k}: the fill starts with the rail`);
        near(g.first.left + g.first.width / 2, step0, `${theme} ${k}: step 0's dot is on its step`);
        near(g.last.left + g.last.width / 2, stepN, `${theme} ${k}: the last dot is on its step`);
        expect(g.first.left, "step 0's dot is inside the rail").toBeGreaterThanOrEqual(g.rail.left + 0.5);
        expect(g.last.right, "the last dot is inside the rail").toBeLessThanOrEqual(g.rail.right - 0.5);
        // The fill's cap is a half circle of radius 3 around step 0; the dot (radius 2) sits inside it.
        expect(g.fillRadius, "the fill is a pill").toBeGreaterThanOrEqual(g.fill.height / 2);
        near(g.first.left + g.first.width / 2, g.fill.left + g.fill.height / 2, "the dot is centred in the cap");
        const thumb = (await page.getByTestId("sale-thumb").boundingBox())!;
        const at = k === "Home" ? step0 : stepN;
        near(thumb.x + thumb.width / 2, at, `${theme} ${k}: the thumb stays on the 14 px track`);
        near(g.fill.width, (k === "Home" ? 0 : stepN - step0) + 6, `${theme} ${k}: fill = share × track + 6`);
      }
    }
  });

  test("the receipt's foot breaks only after a ·, at 320 and 390; the fee note keeps no lone word", async ({
    page,
  }) => {
    await open(page, sliderFees());
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const foot = receipt(page).getByTestId("receipt-foot");
      await expect(foot).toHaveText(FOOT);
      const parts = await foot.evaluate((p) =>
        [...p.querySelectorAll("[data-part]")].map((s) => ({
          text: s.textContent,
          lines: new Set([...s.getClientRects()].map((r) => Math.round(r.top))).size,
        })),
      );
      expect(parts.map((p) => p.text)).toEqual([
        "Prices: CoinGecko API",
        " · Sell quotes: Jupiter",
        " · Nothing was sold",
      ]);
      expect(
        parts.filter((p) => p.lines !== 1),
        `${width} px: no part breaks inside`,
      ).toEqual([]);
      // "…; some list none": the last word shares its line with the word before it.
      const lone = await receipt(page)
        .locator('[data-row="swap-fees"] dd')
        .last()
        .evaluate((dd) => {
          const text = dd.firstChild!;
          const s = text.textContent!;
          const top = (from: number, to: number) => {
            const r = document.createRange();
            r.setStart(text, from);
            r.setEnd(text, to);
            return r.getClientRects()[0]!.top;
          };
          const last = s.lastIndexOf(" ");
          const before = s.lastIndexOf(" ", last - 1);
          return top(last + 1, s.length) !== top(before + 1, last);
        });
      expect(lone, `${width} px: the fee note does not end on a lone word`).toBe(false);
    }
  });

  test("Review sale carries the CoinGecko credit under the route, and nothing scrolls sideways", async ({ page }) => {
    await open(page);
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByTestId("sell-action").locator("visible=true").first().click();
      const sheet = page.getByRole("dialog", { name: "Review sale" });
      const foot = sheet.getByTestId("receipt-foot");
      await expect(foot).toHaveText(FOOT);
      await expect(foot.getByRole("link", { name: "CoinGecko API" })).toHaveAttribute("href", COINGECKO_API_URL);
      await settled(page);
      const below = await sheet.evaluate((s) => {
        const route = s.querySelector("[data-testid=receipt-route]")!.getBoundingClientRect();
        const foot = s.querySelector("[data-testid=receipt-foot]")!.getBoundingClientRect();
        return foot.top >= route.bottom - 0.5;
      });
      expect(below, `${width} px: the credit sits under the route`).toBe(true);
      const parts = await foot.evaluate((p) =>
        [...p.querySelectorAll("[data-part]")].map(
          (s) => new Set([...s.getClientRects()].map((r) => Math.round(r.top))).size,
        ),
      );
      expect(
        parts.every((n) => n === 1),
        `${width} px: the credit breaks only after a ·`,
      ).toBe(true);
      expect(await sideways(page)).toBe(0);
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
    }
  });
});
