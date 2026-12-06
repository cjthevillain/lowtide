/**
 * Layout at every width from 320 to 1920 px: the page never scrolls sideways and nothing is cut off or covered. Found
 * on 3 Dec: phone grids that grew to their widest unbreakable line (wallet at 320 px, Check at 320 px),
 * screen-reader tables that widened the page (token at 320 and 375 px, wallet at 1024 px), the holdings table that
 * needed 840 px of fixed columns at 1024 px (now fewer, wider columns that fit at every desktop width), the token
 * page's list that cut off its status pills (now one column below 1280 px), and the gauge card's words that ran under
 * Share on narrow phones. TEST DATA from app-data.ts, every /api answer mocked.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "./fixtures";
import {
  exampleReport,
  marketLists,
  partialReport,
  roundTrip,
  statesReport,
  tokenDetail,
  tokenInfo,
  walletReport,
  watchConfig,
} from "./app-data";
import { mockCheck, mockMarketLists, mockToken, mockTokenInfo, mockWallet } from "./app-mock";
import { mockWatchApi } from "./watch-mock";
import { formatUsdWhole } from "../src/lib/format";

const WIDTHS = [320, 375, 390, 768, 1024, 1280, 1440, 1920];
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const DELIA = mintOf("DELIA");

/** How far the page scrolls sideways (0 when it fits). */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const PAGES: [string, string, (page: Page) => Promise<void>, string][] = [
  ["wallet", `/w/${TEST_WALLET}`, (p) => mockWallet(p, TEST_WALLET, walletReport()), "summary"],
  ["wallet, every status", `/w/${TEST_WALLET}`, (p) => mockWallet(p, TEST_WALLET, statesReport()), "summary"],
  [
    "wallet, quotes still coming in",
    `/w/${TEST_WALLET}`,
    (p) => mockWallet(p, TEST_WALLET, partialReport(4)),
    "summary",
  ],
  ["holdings", `/w/${TEST_WALLET}/holdings`, (p) => mockWallet(p, TEST_WALLET, statesReport()), "holding-row"],
  [
    "token",
    `/w/${TEST_WALLET}/t/${DELIA}`,
    async (p) => {
      const r = walletReport();
      await mockWallet(p, TEST_WALLET, r);
      await mockToken(p, DELIA, tokenDetail(r, "DELIA"));
    },
    "exit-chart",
  ],
  ["check, start", "/check", (p) => mockMarketLists(p, marketLists()).then(() => {}), "market-row"],
  [
    "check, start with a wallet in view",
    "", // the mock opens the wallet, then Check (the wallet in view is kept in the tab)
    async (p) => {
      await mockWallet(p, TEST_WALLET, walletReport());
      await mockMarketLists(p, marketLists());
      await p.goto(`/w/${TEST_WALLET}`);
      await expect(p.getByTestId("summary").locator("visible=true").first()).toBeVisible();
      await p.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
    },
    "market-row",
  ],
  [
    "check, amount",
    `/check?mint=${DELIA}`,
    (p) => mockTokenInfo(p, DELIA, tokenInfo("DELIA")).then(() => {}),
    "review",
  ],
  [
    "check, result",
    `/check?mint=${DELIA}&usd=500`,
    async (p) => {
      await mockTokenInfo(p, DELIA, tokenInfo("DELIA"));
      await mockCheck(p, (usd: number) => roundTrip(usd));
    },
    "round-trip",
  ],
  [
    "watch",
    "/watch",
    async (p) => {
      await mockWallet(p, TEST_WALLET, walletReport());
      await mockWatchApi(p, { config: watchConfig("not_configured") });
    },
    "watch-pick",
  ],
];

test.describe("layout from 320 to 1920 px", () => {
  test.skip(({ isMobile }) => isMobile, "one desktop window, resized through every width");

  for (const [name, path, mock, ready] of PAGES) {
    test(`${name}: the page never scrolls sideways`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await mock(page);
      if (path) await page.goto(path);
      await expect(page.getByTestId(ready).locator("visible=true").first()).toBeVisible();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        expect(await sideways(page), `${name} at ${width} px`).toBe(0);
      }
    });
  }

  test("wallet: the gauge card’s words never run under Share", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    for (const width of [320, 360, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const share = page
        .getByRole("button", { name: /^Share \d+%$/ })
        .locator("visible=true")
        .first();
      await expect(share).toBeVisible();
      // Where the words are drawn (their text, which can run past their own box), against where Share starts.
      const right = await page.getByText("of the screen price", { exact: true }).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return Math.max(...[...r.getClientRects()].map((b) => b.right));
      });
      expect(right, `${width} px`).toBeLessThanOrEqual((await share.boundingBox())!.x);
    }
  });

  test("token page at 1280 px: the list beside the panel shows every status pill whole", async ({ page }) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
    const list = page.getByTestId("holdings-compact");
    await expect(list.getByRole("link")).toHaveCount(r.holdings.length);
    // Each row's logo, name, value and status pill fit in the row (nothing runs past it into the card's edge).
    const rows = await list
      .getByRole("link")
      .evaluateAll((links) => links.map((a) => ({ text: a.textContent, over: a.scrollWidth - a.clientWidth })));
    expect(rows.filter((r) => r.over > 0)).toEqual([]);
  });

  test("holdings table at every desktop width: no inside scroll, no Amount column, the Exit door from 1280 px, % and status in one pill", async ({
    page,
  }) => {
    // Built from the recorded example basket: its real token names.
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    const table = page.getByTestId("holdings-table");
    await expect(table.getByTestId("holding-row")).toHaveCount(r.holdings.length);
    for (const width of [1024, 1279, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const wide = width >= 1280;
      expect(await sideways(page), `${width} px: no sideways scroll`).toBe(0);
      // Nothing inside the card scrolls either: the table is as wide as its card's content box.
      const fit = await table.evaluate((card) => {
        const t = card.querySelector("table")!;
        const cs = getComputedStyle(card);
        const inner = card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        const scrollers = [...card.querySelectorAll("*")].filter(
          (el) => el.scrollWidth > el.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowX),
        );
        return {
          table: Math.round(t.getBoundingClientRect().width),
          inner: Math.round(inner),
          scrollers: scrollers.length,
        };
      });
      expect(fit.scrollers, `${width} px: no inside scroll`).toBe(0);
      expect(fit.table, `${width} px: the table fits its card`).toBeLessThanOrEqual(fit.inner);
      const heads = await table.getByRole("columnheader").allTextContents();
      expect(
        heads.map((h) => h.trim()),
        `${width} px: columns`,
      ).toEqual(["Token", "On screen", "If sold now", ...(wide ? ["Exit door"] : []), "% real"]);
      // The Token column: at least 220 px (260 from 1280 px).
      const token = (await table.getByRole("columnheader", { name: "Token" }).boundingBox())!;
      expect(token.width, `${width} px: Token column`).toBeGreaterThanOrEqual(wide ? 260 : 220);
    }
    // Every % in the table has its status word in the same pill.
    const pills = await table.getByTestId("pct-pill").allTextContents();
    expect(pills).toHaveLength(r.holdings.length);
    for (const text of pills)
      expect(text).toMatch(
        /^(≈?\d+% · )?(Sells in full|Price slips|No buyers|Dead|Lookalike|Not available|Checking|Not checked)$/,
      );
    expect(pills.filter((t) => t.includes("%"))).toHaveLength(
      r.holdings.filter((h) => h.pctReal.value !== null).length,
    );
    // At 1280 px every name shows whole.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(150);
    const names = await table
      .getByTestId("token-name")
      .evaluateAll((els) => els.map((el) => ({ text: el.textContent, cut: el.scrollWidth > el.clientWidth })));
    expect(names.map((n) => n.text)).toEqual(
      expect.arrayContaining(["Ted Crypto", "Delia", "FORTNITE INFINITE", "Jupiter", "Bonk", "Wrapped SOL"]),
    );
    expect(names.filter((n) => n.cut)).toEqual([]);
  });

  test("wallet gap card: under the summary, full width, from 1024 to 1279 px, beside it (520 px) from 1280 px; History keeps the strip and the card", async ({
    page,
  }) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    const summary = page.getByTestId("summary").locator("visible=true").first();
    await expect(summary).toBeVisible();
    const box = async (testId: string) => (await page.getByTestId(testId).boundingBox())!;
    for (const width of [1024, 1279]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const gap = await box("gap-card");
      const s = (await summary.boundingBox())!;
      expect(Math.round(gap.width), `${width} px: full width`).toBe(Math.round(s.width));
      expect(gap.y, `${width} px: under the summary`).toBeGreaterThanOrEqual(s.y + s.height);
      await expect(page.getByTestId("history-strip")).toHaveCount(0);
      await expect(page.getByTestId("history-card")).toHaveCount(0);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.waitForTimeout(150);
    const s = (await summary.boundingBox())!;
    const card = await box("gap-card");
    expect(Math.round(s.width)).toBe(520);
    expect(Math.round(card.y)).toBe(Math.round(s.y));
    expect(card.x).toBeGreaterThan(s.x + s.width);
    // History: one check is its two values, not a chart with two dots.
    await page
      .getByTestId("gap-switch")
      .getByRole("tab", { name: /^History/ })
      .click();
    const values = page.getByTestId("history-card").getByTestId("history-values");
    await expect(values).toContainText(`On screen${formatUsdWhole(r.totals.onScreenUsd.value!)}`);
    await expect(values).toContainText(`If sold now${formatUsdWhole(r.totals.ifSoldNowUsd.value!)}`);
    await expect(page.getByTestId("history-card").locator("svg")).toHaveCount(0);
    await expect(page.getByTestId("history-card")).not.toContainText("History starts today");
    await expect(page.getByTestId("gap-sub")).toHaveText("On screen and if sold now, check by check");
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(page.getByTestId("history-strip").getByTestId("history-values")).toContainText(
      formatUsdWhole(r.totals.ifSoldNowUsd.value!),
    );
    await expect(page.getByTestId("history-strip").locator("svg")).toHaveCount(0);
  });
});
