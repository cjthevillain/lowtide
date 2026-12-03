/**
 * Layout at every width from 320 to 1920 px: the page never scrolls sideways and nothing is cut off or covered. Found
 * on 3 Dec: phone grids that grew to their widest unbreakable line (wallet at 320 px, Check at 320 px),
 * screen-reader tables that widened the page (token at 320 and 375 px, wallet at 1024 px), the holdings table that
 * needed 840 px of fixed columns at 1024 px, the token page's list that cut off its status pills at 1024 px, and the
 * gauge card's words that ran under Share on narrow phones. TEST DATA from app-data.ts, every /api answer mocked.
 */
import type { Page } from '@playwright/test';
import { TEST_WALLET, expect, test } from './fixtures';
import { exampleReport, partialReport, roundTrip, statesReport, tokenDetail, tokenInfo, walletReport, watchConfig } from './app-data';
import { mockCheck, mockToken, mockTokenInfo, mockWallet } from './app-mock';
import { mockWatchApi } from './watch-mock';

const WIDTHS = [320, 375, 390, 768, 1024, 1280, 1440, 1920];
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const DELIA = mintOf('DELIA');

/** How far the page scrolls sideways (0 when it fits). */
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const PAGES: [string, string, (page: Page) => Promise<void>, string][] = [
  ['wallet', `/w/${TEST_WALLET}`, (p) => mockWallet(p, TEST_WALLET, walletReport()), 'summary'],
  ['wallet, every status', `/w/${TEST_WALLET}`, (p) => mockWallet(p, TEST_WALLET, statesReport()), 'summary'],
  ['wallet, quotes still coming in', `/w/${TEST_WALLET}`, (p) => mockWallet(p, TEST_WALLET, partialReport(4)), 'summary'],
  ['holdings', `/w/${TEST_WALLET}/holdings`, (p) => mockWallet(p, TEST_WALLET, statesReport()), 'holding-row'],
  [
    'token',
    `/w/${TEST_WALLET}/t/${DELIA}`,
    async (p) => {
      const r = walletReport();
      await mockWallet(p, TEST_WALLET, r);
      await mockToken(p, DELIA, tokenDetail(r, 'DELIA'));
    },
    'exit-chart',
  ],
  ['check, amount', `/check?mint=${DELIA}`, (p) => mockTokenInfo(p, DELIA, tokenInfo('DELIA')).then(() => {}), 'review'],
  [
    'check, result',
    `/check?mint=${DELIA}&usd=500`,
    async (p) => {
      await mockTokenInfo(p, DELIA, tokenInfo('DELIA'));
      await mockCheck(p, (usd: number) => roundTrip(usd));
    },
    'round-trip',
  ],
  [
    'watch',
    '/watch',
    async (p) => {
      await mockWallet(p, TEST_WALLET, walletReport());
      await mockWatchApi(p, { config: watchConfig('not_configured') });
    },
    'empty-state',
  ],
];

test.describe('layout from 320 to 1920 px', () => {
  test.skip(({ isMobile }) => isMobile, 'one desktop window, resized through every width');

  for (const [name, path, mock, ready] of PAGES) {
    test(`${name}: the page never scrolls sideways`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await mock(page);
      await page.goto(path);
      await expect(page.getByTestId(ready).locator('visible=true').first()).toBeVisible();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        expect(await sideways(page), `${name} at ${width} px`).toBe(0);
      }
    });
  }

  test('wallet: the gauge card’s words never run under Share', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    for (const width of [320, 360, 375, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const share = page.getByRole('button', { name: /^Share \d+%$/ }).locator('visible=true').first();
      await expect(share).toBeVisible();
      // Where the words are drawn (their text, which can run past their own box), against where Share starts.
      const right = await page.getByText('of the screen price', { exact: true }).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return Math.max(...[...r.getClientRects()].map((b) => b.right));
      });
      expect(right, `${width} px`).toBeLessThanOrEqual((await share.boundingBox())!.x);
    }
  });

  test('token page at 1024 px: the list beside the panel shows every status pill whole', async ({ page }) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, DELIA, tokenDetail(r, 'DELIA'));
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
    const list = page.getByTestId('holdings-compact');
    await expect(list.getByRole('link')).toHaveCount(r.holdings.length);
    // Each row's logo, name, value and status pill fit in the row (nothing runs past it into the card's edge).
    const rows = await list.getByRole('link').evaluateAll((links) => links.map((a) => ({ text: a.textContent, over: a.scrollWidth - a.clientWidth })));
    expect(rows.filter((r) => r.over > 0)).toEqual([]);
  });

  test('holdings table from 1024 to 1279 px: it scrolls inside its card and keeps its Token column', async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    const scroller = page.getByTestId('holdings-table-scroll');
    await expect(scroller).toBeVisible();
    expect(await sideways(page)).toBe(0);
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    const name = page.getByTestId('holdings-table').getByRole('link', { name: 'Delia' });
    expect((await name.boundingBox())!.width).toBeGreaterThan(60);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect(await scroller.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });
});
