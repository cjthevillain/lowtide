/**
 * The 24-hour price path at the top of Pool activity: the line of the pool's 15-minute closes, the end dot at the
 * screen price, the dashed full-sale line and its legend, and the rules that leave parts out. TEST DATA: the token
 * pages of app-data.ts, whose candles are CoinGecko's recorded answers for each top pool, ending at the recording
 * (2 Dec 2026, 18:12 UTC), on route mocks.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, sideways, startWithPick, test } from "../fixtures";
import { tokenDetail, walletReport } from "../support/app-data";
import { mockToken, mockWallet } from "../support/app-mock";
import { formatPrice } from "../../src/lib/format";
import type { TokenDetail } from "../../src/contracts";

const shown = (page: Page, id: string) => page.getByTestId(id).locator("visible=true").first();

async function openToken(page: Page, symbol: string, change?: (d: TokenDetail) => void) {
  const r = walletReport();
  const d = tokenDetail(r, symbol);
  change?.(d);
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, d.token.mint, d);
  await page.goto(`/w/${TEST_WALLET}/t/${d.token.mint}`);
  await expect(shown(page, "pool-activity")).toBeVisible();
  return d;
}

test.describe("token page: price, last 24 hours", () => {
  test("the line, the end dot at the screen price, the dashed full sale and its legend", async ({ page, errors }) => {
    const d = await openToken(page, "INFINITE");
    const p = d.poolActivity!.pricePath!;
    expect(p.fullSaleUsd).not.toBeNull();
    const card = shown(page, "pool-activity");
    const block = card.getByTestId("price-path");
    await expect(block).toContainText("Price, last 24 hours");
    // The first block under the title row, before the buys and sells.
    const totals = (await card.getByTestId("pool-totals").boundingBox())!;
    const path = (await block.boundingBox())!;
    expect(path.y + path.height).toBeLessThan(totals.y);
    const chart = block.locator("svg[role=img]");
    await expect(chart).toHaveAttribute(
      "aria-label",
      `Price over the last 24 hours in this pool, from ${formatPrice(p.closes[0]!.usd)} to ${formatPrice(p.nowUsd)} now. Selling all of it now pays about ${formatPrice(p.fullSaleUsd!)} a token.`,
    );
    const height = (await chart.boundingBox())!.height;
    expect(height).toBe(page.viewportSize()!.width >= 640 ? 96 : 80);
    await expect(block.getByTestId("price-path-sale")).toHaveAttribute("stroke-dasharray", "4 4");
    await expect(block).toContainText("24 hours agoNow");
    await expect(block.getByTestId("price-path-legend")).toHaveText(
      `On screen ${formatPrice(p.nowUsd)}If you sold all ${formatPrice(p.fullSaleUsd!)}`,
    );
    // No % change on the chart; the pool credit stays the card's last line.
    await expect(block).not.toContainText("%");
    await expect(card.getByTestId("pool-credit")).toHaveText("Pool data: CoinGecko API");
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("no full-sale price (no route, or within 1%): the line and the dot only", async ({ page }) => {
    // TEST DATA: the engine leaves fullSaleUsd out in both cases; the page only follows it.
    await openToken(page, "DELIA", (d) => {
      d.poolActivity!.pricePath!.fullSaleUsd = null;
    });
    const block = shown(page, "price-path");
    await expect(block.getByTestId("price-path-sale")).toHaveCount(0);
    await expect(block.getByTestId("price-path-legend")).not.toContainText("If you sold all");
    await expect(block.locator("svg[role=img]")).not.toHaveAttribute("aria-label", /Selling all/);
  });

  test("no price path from the engine (under 4 candles, or no trades): the block is left out", async ({ page }) => {
    await openToken(page, "INFINITE", (d) => {
      d.poolActivity!.pricePath = null;
    });
    await expect(page.getByTestId("price-path")).toHaveCount(0);
    await expect(shown(page, "pool-totals")).toBeVisible();
  });
});

test.describe("token page: the price path fits every width", () => {
  test.skip(({ isMobile }) => isMobile, "one run walks the widths");
  test("no sideways scroll from 320 to 1920 px, light and dark", async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, "INFINITE");
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, d.token.mint, d);
    await startWithPick(page, "auto");
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/w/${TEST_WALLET}/t/${d.token.mint}`);
        await expect(shown(page, "price-path")).toBeVisible();
        const over = await sideways(page);
        expect(over, `${width} px, ${colorScheme}`).toBeLessThanOrEqual(0);
      }
    }
  });
});
