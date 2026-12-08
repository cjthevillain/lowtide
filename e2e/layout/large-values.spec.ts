/**
 * Wallets worth a million dollars or more:
 *  - The hero value fits its box at every width from 320 px for values up to 15 characters ("$1,091,706.69",
 *    "$891,091,706.69"), with no sideways scroll; the example-sized value keeps its full 56 px from 390 px up.
 *  - In "Where the gap comes from" on desktop, the minus sign stays on the line of its amount and the amount never
 *    runs into the share column.
 * TEST DATA: the test wallet with every row's price and value scaled up (walletCheckAt); every /api answer mocked.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { tokenDetail, walletCheckAt, walletReport } from "../support/app-data";
import { mockToken, mockWallet } from "../support/app-mock";
import { formatUsd } from "../../src/lib/format";

const BASE = walletReport().totals.ifSoldNowUsd.value!;
/** The test wallet scaled so "If sold now" is about `target` dollars. */
const walletWorth = (target: number) => walletCheckAt(1, new Date(Date.now() - 5000).toISOString(), target / BASE);

async function heroFit(page: Page) {
  const hero = page.getByTestId("hero-value").locator("visible=true").first();
  await expect(hero).toBeVisible();
  return hero.evaluate((el) => ({
    text: el.querySelector(".sr-only")!.textContent!,
    fontSize: parseFloat(getComputedStyle(el).fontSize),
    over: el.scrollWidth - el.clientWidth,
    pageOver: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
}

test.describe("the hero value of a large wallet", () => {
  test.skip(({ isMobile }) => !isMobile, "phone widths");

  test("13 and 15 characters fit at 320 to 430 px on the wallet and token pages, with no sideways scroll", async ({
    page,
    errors,
  }) => {
    test.setTimeout(120_000);
    for (const [target, chars] of [
      [1_091_706.69, 13],
      [891_091_706.69, 15],
    ] as const) {
      const r = walletWorth(target);
      expect(formatUsd(r.totals.ifSoldNowUsd.value!)).toHaveLength(chars);
      const delia = r.holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
      await mockWallet(page, TEST_WALLET, r);
      await mockToken(page, delia, tokenDetail(r, "DELIA"));
      for (const width of [320, 360, 375, 390, 430]) {
        await page.setViewportSize({ width, height: 800 });
        for (const url of [`/w/${TEST_WALLET}`, `/w/${TEST_WALLET}/t/${delia}`]) {
          await page.goto(url);
          const fit = await heroFit(page);
          const at = `${url} at ${width} px, ${fit.text}`;
          expect(fit.over, at).toBeLessThanOrEqual(0);
          expect(fit.pageOver, at).toBeLessThanOrEqual(0);
        }
      }
    }
    expect(errors).toEqual([]);
  });

  test("a 13-character value at 320 px: the page has no sideways scroll", async ({ page }) => {
    const r = walletWorth(1_091_706.69);
    await mockWallet(page, TEST_WALLET, r);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`/w/${TEST_WALLET}`);
    const fit = await heroFit(page);
    expect(fit.text).toHaveLength(13);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
  });

  test("the test wallet keeps its full 56 px from 390 px up", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    for (const width of [390, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/w/${TEST_WALLET}`);
      expect((await heroFit(page)).fontSize, `${width} px`).toBe(56);
    }
  });
});

test.describe('desktop: large amounts in "Where the gap comes from"', () => {
  test.skip(({ isMobile }) => isMobile, "desktop card");

  test("the minus sign stays with its amount, which keeps clear of the share column", async ({ page, errors }) => {
    for (const target of [1_091_706.69, 79_598_661.38]) {
      await mockWallet(page, TEST_WALLET, walletWorth(target));
      for (const width of [1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/w/${TEST_WALLET}`);
        const rows = page.getByTestId("gap-card").getByTestId("gap-row").locator("visible=true");
        await expect(rows.first()).toBeVisible();
        const seen = await rows.evaluateAll((els) =>
          els.map((row) => {
            const amount = row.querySelector('[data-testid="gap-amount"]')!;
            const share = row.querySelector('[data-testid="gap-share"]')!;
            return {
              text: amount.textContent!,
              lines: amount.getClientRects().length,
              gap: share.getBoundingClientRect().left - amount.getBoundingClientRect().right,
            };
          }),
        );
        expect(
          seen.some((s) => s.text.startsWith("−$") && s.text.length >= 12),
          `${width} px: a large loss is shown`,
        ).toBe(true);
        for (const s of seen) {
          expect(s.lines, `${width} px: ${s.text} on one line`).toBe(1);
          expect(s.gap, `${width} px: ${s.text} clear of the share`).toBeGreaterThanOrEqual(0);
        }
      }
    }
    expect(errors).toEqual([]);
  });
});
