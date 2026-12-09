/**
 * The token page's pool activity: the biggest pool's trades over the last 24 hours with the CoinGecko credit, left
 * out when the token has no pool of its own, and its table head on narrow phones (the "Buys vs sells" head wraps
 * inside its row, clear of the first row and of Price, and keeps room for the bars). Every /api answer is a route mock
 * with TEST DATA from app-data.ts (the recorded example basket).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, test, visible } from "../fixtures";
import { exampleReport, tokenDetail, walletReport } from "../support/app-data";
import { mockToken, mockWallet } from "../support/app-mock";

const WIDTHS = [390, 1024, 1440] as const;
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const DELIA = mintOf("DELIA");
const SOL = mintOf("SOL");

async function openDelia(page: Page, width: number) {
  const r = walletReport();
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
  await expect(page.getByTestId("pool-activity")).toBeVisible();
}

test.describe("pool activity", () => {
  test.skip(({ isMobile }) => isMobile, "one window, resized to each width");

  test("the biggest pool’s trades at 390, 1024 and 1440 px, with the credit; left out when there is none", async ({
    page,
    errors,
  }) => {
    const r = walletReport();
    const detail = tokenDetail(r, "DELIA");
    const a = detail.poolActivity!;
    expect(a).toBeTruthy();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, DELIA, detail);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
      const card = visible(page, "pool-activity");
      // Below 640 px the page heading names the token, so the card's title is just "Pool activity".
      await expect(card.getByRole("heading")).toHaveAccessibleName(
        width < 640 ? "Pool activity" : /^Pool activity\s·\sDelia$/,
      );
      await expect(card).toContainText(`Its biggest pool, ${a.pool.name}`);
      await expect(card).toContainText("Last 24 hours");
      await expect(card.getByTestId("pool-totals")).toContainText(`${a.trades.h24.buys.toLocaleString("en-US")} buys`);
      await expect(card.getByTestId("pool-totals")).toContainText(
        `by ${a.trades.h24.sellers.toLocaleString("en-US")} wallets`,
      );
      await expect(card.getByTestId("pool-window")).toHaveCount(3);
      await expect(card.getByTestId("pool-window").first()).toContainText("5 min");
      await expect(card.getByTestId("pool-credit")).toHaveText("Pool data: CoinGecko API");
      await expectNoSeriousA11y(page);
    }
    // SOL's biggest pool is another token's (MONERO / SOL): no card, never placeholder numbers.
    await mockToken(page, SOL, tokenDetail(r, "SOL"));
    await page.goto(`/w/${TEST_WALLET}/t/${SOL}`);
    await expect(visible(page, "exit-chart")).toBeVisible();
    await expect(page.getByTestId("pool-activity")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe("pool activity on narrow phones", () => {
  test.skip(({ isMobile }) => !isMobile, "phone sizes, touch");

  for (const width of [320, 360, 390]) {
    test(`at ${width} px the head wraps inside its row, clear of the rows and of Price`, async ({ page }) => {
      await openDelia(page, width);
      const table = page.getByTestId("pool-activity").getByRole("table");
      const m = await table.evaluate((t) => {
        const head = t.querySelector("[role=row]")!;
        const [, , , bars, price] = [...head.children] as HTMLElement[];
        const range = document.createRange();
        range.selectNodeContents(bars!);
        const words = [...range.getClientRects()];
        const priceText = document.createRange();
        priceText.selectNodeContents(price!);
        const firstRow = t.querySelectorAll("[role=row]")[1]!.getBoundingClientRect();
        return {
          wordsBottom: Math.max(...words.map((w) => w.bottom)),
          wordsRight: Math.max(...words.map((w) => w.right)),
          headBottom: head.getBoundingClientRect().bottom,
          firstRowTop: firstRow.top,
          priceLeft: Math.min(...[...priceText.getClientRects()].map((w) => w.left)),
          barsWidth: bars!.getBoundingClientRect().width,
        };
      });
      expect(m.wordsBottom, "the head words stay in the head row").toBeLessThanOrEqual(m.headBottom + 0.5);
      expect(m.headBottom).toBeLessThanOrEqual(m.firstRowTop + 0.5);
      expect(m.wordsRight, "the head words stop before Price").toBeLessThanOrEqual(m.priceLeft);
      expect(m.barsWidth, "the bars keep room").toBeGreaterThanOrEqual(36);
    });
  }
});
