/**
 * Check's starting screen: the ask card, Recently checked, In this wallet, Trading now and New pools at 390, 1024 and
 * 1440 px; the flags on each row, a list CoinGecko could not give, and the loading rows. Every /api answer is a route
 * mock: the wallet is TEST DATA from app-data.ts (the recorded example basket), the market lists are CoinGecko's
 * recorded answers run through the engine's own filters, the round trips are synthetic test data.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, resizeTo, test, visible } from "../fixtures";
import {
  apiError,
  exampleReport,
  marketLists,
  marketListsDown,
  marketListsFlagged,
  roundTripFor,
  roundTripNoRoute,
  tokenInfo,
  walletReport,
} from "../support/app-data";
import { mockCheck, mockMarketLists, mockTokenInfo, mockWallet } from "../support/app-mock";
import { formatHours, formatUsdCompact } from "../../src/lib/format";
import type { MarketList } from "../../src/contracts";

const WIDTHS = [390, 1024, 1440] as const;
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

/** The wallet in view (kept in the tab), then Check through the nav (no page load). */
async function checkWithWallet(page: Page) {
  await mockWallet(page, TEST_WALLET, walletReport());
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(visible(page, "hero-value")).toBeVisible();
  await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
  await expect(page.getByTestId("check-start")).toBeVisible();
}

test.describe("the starting screen", () => {
  const lists = marketLists();
  const trending = lists.trending as MarketList;
  const fresh = lists.new as MarketList;

  test("the lists at 390, 1024 and 1440 px; no quote before a tap", async ({ page, errors, isMobile }) => {
    test.skip(isMobile, "one window, resized to each width");
    test.setTimeout(90_000);
    await mockMarketLists(page, lists);
    const asked = await mockCheck(page, (usd: number, mint: string) => roundTripFor(mint, usd));
    await checkWithWallet(page);
    for (const width of WIDTHS) {
      await resizeTo(page, width, 900);
      await expect(page.getByTestId("ask-card").getByRole("heading", { name: "Pick a token to check" })).toBeVisible();
      if (width === 390) {
        const tabs = page.getByTestId("market-switch").getByRole("tab");
        await expect(tabs).toHaveText(["Trading now", "New pools"]);
        await expect(page.getByTestId("market-card-trending")).toContainText("Trading now on Solana");
        await expect(visible(page, "market-trending").getByTestId("market-row")).toHaveCount(6);
        await tabs.first().focus();
        await page.keyboard.press("ArrowRight");
        await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId("market-card-new")).toContainText("New pools on Solana");
        await expect(page.getByTestId("market-new").getByTestId("market-row").first()).toContainText(
          fresh.rows[0]!.token.symbol,
        );
        await tabs.first().click();
        await expect(page.getByTestId("wallet-chips").getByTestId("wallet-chip")).toHaveCount(
          walletReport().holdings.length,
        );
        await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
          "Powered by CoinGecko API · Buy and sell quotes: Jupiter",
        );
      } else {
        await expect(page.getByTestId("market-card-trending")).toContainText("Trading now on Solana");
        await expect(page.getByTestId("market-card-new")).toContainText("New pools on Solana");
        await expect(page.getByTestId("market-trending").getByTestId("market-row")).toHaveCount(6);
        await expect(page.getByTestId("market-new").getByTestId("market-row")).toHaveCount(6);
        const t = (await page.getByTestId("market-card-trending").boundingBox())!;
        const n = (await page.getByTestId("market-card-new").boundingBox())!;
        expect(Math.round(t.y), "side by side").toBe(Math.round(n.y));
        expect(Math.abs(t.width - n.width), "equal cards").toBeLessThan(2);
        if (width === 1440) {
          const w = (await page.getByTestId("wallet-card").boundingBox())!;
          expect(Math.round(w.y)).toBe(Math.round(t.y));
          await expect(page.getByTestId("wallet-card").getByTestId("wallet-row")).toHaveCount(6);
          await expect(page.getByTestId("wallet-card")).toContainText("Status from the wallet check");
        } else {
          await expect(page.getByTestId("wallet-chips")).toBeVisible();
        }
        await expect(page.getByTestId("market-card-trending")).toContainText(`Listed by CoinGecko · `);
        await expect(page.getByTestId("market-card-new")).toContainText(`Newest first, listed by CoinGecko · `);
        await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
          "Powered by CoinGecko API",
        );
      }
      // The first row in CoinGecko's order: symbol, "Pool $41K · 26 days old", 24h volume.
      const row = trending.rows[0]!;
      const first = page.getByTestId("market-trending").getByTestId("market-row").first();
      await expect(first).toContainText(row.token.symbol);
      const hours = (Date.parse(trending.at) - Date.parse(row.pool.createdAt!)) / 3_600_000;
      await expect(first).toContainText(
        `Pool ${formatUsdCompact(row.pool.reserveUsd.value!)} · ${formatHours(hours)} old`,
      );
      await expect(first).toContainText(formatUsdCompact(row.volume24hUsd.value!));
      await expectNoSeriousA11y(page);
    }
    expect(asked, "no quote before a tap").toEqual([]);
    // A tap runs Check for that token at $100.
    await page.setViewportSize({ width: 1440, height: 900 });
    const row = trending.rows[1]!;
    await mockTokenInfo(page, row.token.mint, tokenInfo("DELIA"));
    await page.getByTestId("market-trending").getByTestId("market-row").nth(1).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${row.token.mint}&usd=100$`));
    expect(asked).toEqual([`/api/check?mint=${row.token.mint}&usd=100`]);
    await expect(page.getByTestId("round-trip")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("flags after the symbol; a checked token’s Dead or No buyers replaces its volume (this tab, then Recently checked)", async ({
    page,
    errors,
  }) => {
    // TEST DATA: the recorded lists with a Lookalike and a 2.5% transfer fee set on two rows, and two synthetic checks
    // that found no route (app-data.ts).
    const flagged = marketListsFlagged();
    const t = flagged.trending as MarketList;
    const [dead, dry] = [t.rows[3]!, t.rows[4]!];
    await mockMarketLists(page, flagged);
    for (const r of [dead, dry]) await mockTokenInfo(page, r.token.mint, tokenInfo("DELIA"));
    await mockCheck(page, (usd: number, mint: string) =>
      mint === dead.token.mint
        ? roundTripNoRoute(dead, "dead", "buy", usd)
        : roundTripNoRoute(dry, "no_buyers", "sell", usd),
    );
    await page.goto("/check");
    const rows = page.getByTestId("market-trending").getByTestId("market-row");
    await expect(rows).toHaveCount(6);
    const look = rows.nth(1).getByTestId("lookalike-flag");
    const fee = rows.nth(2).getByTestId("transfer-fee-flag");
    await expect(look).toHaveText("Lookalike");
    await expect(fee).toHaveText("Transfer fee 2.5%");
    // A pill, never a filter: every row stays; only the flagged rows carry one.
    await expect(page.getByTestId("market-trending").getByTestId("lookalike-flag")).toHaveCount(1);
    await expect(page.getByTestId("market-trending").getByTestId("transfer-fee-flag")).toHaveCount(1);
    for (const [i, flag] of [
      [1, look],
      [2, fee],
    ] as const) {
      const box = (await flag.boundingBox())!;
      expect(Math.round(box.height)).toBe(20);
      expect(
        await flag.evaluate((el) =>
          [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight, getComputedStyle(el).paddingLeft].join(" "),
        ),
      ).toBe("12px 400 8px");
      // After the symbol, gap 8.
      const sym = (await rows.nth(i).getByText(t.rows[i]!.token.symbol, { exact: true }).boundingBox())!;
      expect(Math.round(box.x - (sym.x + sym.width))).toBe(8);
    }
    await expectNoSeriousA11y(page);
    const checkAndBack = async (i: number) => {
      await rows.nth(i).click();
      await expect(page.getByTestId("round-trip")).toBeVisible();
      await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
      await expect(page.getByTestId("check-start")).toBeVisible();
    };
    const volume = (i: number) => formatUsdCompact(t.rows[i]!.volume24hUsd.value!);
    await expect(rows.nth(3)).toContainText(volume(3));
    // No route to buy: Dead in place of the volume.
    await checkAndBack(3);
    await expect(rows.nth(3)).toContainText("Dead");
    await expect(rows.nth(3)).not.toContainText(volume(3));
    // Bought, but no route back: No buyers.
    await checkAndBack(4);
    await expect(rows.nth(4)).toContainText("No buyers");
    await expect(rows.nth(4)).not.toContainText(volume(4));
    await expect(rows.nth(0)).toContainText(volume(0));
    await expectNoSeriousA11y(page);
    // A new page load: the buy with no route was only noted in this tab; the other is in Recently checked.
    await page.reload();
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(4)).toContainText("No buyers");
    await expect(rows.nth(3)).toContainText(volume(3));
    await expect(rows.nth(3)).not.toContainText("Dead");
    expect(errors).toEqual([]);
  });

  test("a list CoinGecko could not give says Not available right now and keeps the credit; never sample rows", async ({
    page,
  }) => {
    await mockMarketLists(page, marketListsDown("new"));
    await page.goto("/check");
    if (await page.getByTestId("market-switch").isVisible()) {
      await expect(page.getByTestId("market-trending").getByTestId("market-row")).toHaveCount(6);
      await page.getByTestId("market-switch").getByRole("tab", { name: "New pools" }).click();
      await expect(page.getByTestId("market-card-new").getByTestId("market-unavailable")).toHaveText(
        "Not available right now",
      );
      await expect(page.getByTestId("market-card-new")).toContainText("Newest first, listed by CoinGecko");
    } else {
      await expect(page.getByTestId("market-card-trending").getByTestId("market-row")).toHaveCount(6);
      await expect(page.getByTestId("market-card-new").getByTestId("market-unavailable")).toHaveText(
        "Not available right now",
      );
      await expect(page.getByTestId("market-card-new")).toContainText("Newest first, listed by CoinGecko");
      await expect(page.getByTestId("market-card-new").getByTestId("market-row")).toHaveCount(0);
    }
    // The whole route down (an error answer): both lists say so.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockMarketLists(page, apiError.rateLimited);
    await page.goto("/check");
    await expect(page.getByTestId("market-unavailable").locator("visible=true").first()).toHaveText(
      "Not available right now",
    );
    await expect(page.getByTestId("market-row")).toHaveCount(0);
    await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
      "Powered by CoinGecko API",
    );
    await expectNoSeriousA11y(page);
  });

  test("Recently checked keeps the last 3 results on this device, newest first, and reopens one with fresh quotes", async ({
    page,
    isMobile,
  }) => {
    await mockMarketLists(page, lists);
    const asked = await mockCheck(page, (usd: number, mint: string) => roundTripFor(mint, usd));
    await checkWithWallet(page);
    await expect(page.getByTestId("recent-checks")).toHaveCount(0);
    const tap = (name: string) =>
      page
        .getByTestId(isMobile ? "wallet-chip" : "wallet-row")
        .filter({ hasText: name })
        .first()
        .click();
    for (const name of ["Delia", "Jupiter", "Bonk", "Ted Crypto"]) {
      await tap(name);
      await expect(page.getByTestId("round-trip")).toBeVisible();
      await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
      await expect(page.getByTestId("check-start")).toBeVisible();
    }
    // Recently checked is a line in the ask card from 1024 px and its own rows below that; CSS shows one.
    const recent = page.getByTestId("recent-check").locator("visible=true");
    await expect(recent).toHaveCount(3);
    await expect(recent.nth(0)).toContainText("Ted Crypto · $100 in, ");
    await expect(recent.nth(1)).toContainText("Bonk");
    await expect(recent.nth(2)).toContainText("Jupiter");
    await expect(recent.nth(0)).toContainText(/\d+%$/);
    // Kept on this device: still there after a new page load.
    await page.reload();
    await expect(recent).toHaveCount(3);
    await expectNoSeriousA11y(page);
    const before = asked.length;
    await recent.nth(1).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${mintOf("Bonk")}&usd=100$`));
    await expect(page.getByTestId("round-trip")).toBeVisible();
    expect(asked.length).toBe(before + 1);
  });

  test("loading: six skeleton rows per list, with no shimmer under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockMarketLists(page, "hang");
    await page.goto("/check");
    const loading = page.getByTestId("market-loading").locator("visible=true").first();
    await expect(loading.locator("li")).toHaveCount(6);
    const anim = await loading
      .locator(".lt-skeleton")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe("none");
  });
});
