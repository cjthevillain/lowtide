/**
 * Three layout fixes for real device sizes:
 *  - 12: the wallet summary under 390 wide: Share takes its own full row, so the words beside the gauge keep two lines.
 *  - 14: the iPhone Home Screen hint is at most 420 wide and centred; on a phone held sideways it shows only while the
 *    footer is in view, so it never covers the hero.
 *  - 15: How we calculate from 1024 to 1279: one column of cards, the number table and the status rows in their columns.
 * TEST DATA: app-data.ts and the landing fixture; every /api answer mocked.
 */
import type { Locator, Page } from '@playwright/test';
import { TEST_WALLET, expect, test } from './fixtures';
import { walletReport } from './app-data';
import { mockWallet } from './app-mock';
import { mockLanding } from './landing-mock';

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** The number of lines a block of text takes. */
const lines = (l: Locator) =>
  l.evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return new Set([...r.getClientRects()].filter((c) => c.width > 0).map((c) => Math.round(c.top))).size;
  });

test.describe('12 · the wallet summary under 390', () => {
  test.skip(({ isMobile }) => !isMobile, 'phone sizes, touch');

  test('Share takes its own 44 px row 16 under the gauge; the words beside the gauge keep one line each; 390 and 430 unchanged', async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    for (const width of [320, 360, 375, 390, 430]) {
      for (const colorScheme of ['light', 'dark'] as const) {
        const at = `${width} ${colorScheme}`;
        await page.setViewportSize({ width, height: 844 });
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await page.goto(`/w/${TEST_WALLET}`);
        const row = page.getByTestId('score-row');
        const share = row.getByRole('button', { name: /^Share \d+%$/ });
        await expect(share, at).toBeVisible();
        const [r, b] = [(await row.boundingBox())!, (await share.boundingBox())!];
        const words = row.locator('p').first();
        expect(await sideways(page), at).toBe(0);
        if (width < 390) {
          expect(Math.round(b.width), `${at}: Share takes the row`).toBe(Math.round(r.width));
          expect(Math.round(b.height), `${at}: 44 tall`).toBe(44);
          expect(Math.round(b.y - (r.y + 64)), `${at}: 16 under the gauge row`).toBe(16);
          expect((await words.boundingBox())!.y, at).toBeLessThan(b.y);
          expect(await lines(words), `${at}: "{word} real" on one line`).toBe(1);
          expect(await lines(row.locator('p').nth(1)), `${at}: "of the screen price" on one line`).toBe(1);
          expect(await share.evaluate((e) => getComputedStyle(e).justifyContent), at).toBe('center');
        } else {
          // As before: Share beside the gauge, on the same row.
          expect(b.width, at).toBeLessThan(r.width / 2);
          expect(Math.abs(b.y + b.height / 2 - (r.y + r.height / 2)), at).toBeLessThanOrEqual(1);
        }
        // The label never wraps.
        expect(await lines(page.locator('#sold-now')), at).toBe(1);
      }
    }
  });
});

test.describe('14 · the Home Screen hint', () => {
  test.skip(({ isMobile }) => !isMobile, 'an iPhone agent, touch');

  test('at most 420 wide and centred; held sideways it shows only while the footer is in view; dismiss is kept', async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const hint = page.getByTestId('install-hint');
    const toEnd = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const pastHero = () => page.evaluate(() => window.scrollTo(0, Math.round(window.innerHeight * 1.5)));
    // The hint's code is running once the theme button has its pressed state.
    const ready = () => expect(page.getByRole('button', { name: 'Dark mode' }).first()).toHaveAttribute('aria-pressed', /^(true|false)$/);

    // iPad upright: past the hero, as today, now 420 wide and centred.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    await ready();
    await pastHero();
    await expect(hint).toBeVisible();
    let b = (await hint.boundingBox())!;
    expect(Math.round(b.width)).toBe(420);
    expect(Math.round(b.x)).toBe(174);

    // A phone upright looks as it did: 12 from each side.
    await page.setViewportSize({ width: 390, height: 844 });
    b = (await hint.boundingBox())!;
    expect([Math.round(b.x), Math.round(b.width)]).toEqual([12, 366]);

    // A phone held sideways: nothing past the hero, the hint with the footer, gone again above it.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/');
    await ready();
    await pastHero();
    await page.waitForTimeout(400);
    await expect(hint).toBeHidden();
    await toEnd();
    await expect(hint).toBeVisible();
    b = (await hint.boundingBox())!;
    expect([Math.round(b.x), Math.round(b.width)]).toEqual([212, 420]);
    // A jump straight to the end: the footer's last line is already clear of it (its room was there before it showed).
    const last = page.getByTestId('s11').getByText('Estimates only. Not advice.');
    const lb = (await last.boundingBox())!;
    expect(lb.y + lb.height).toBeLessThanOrEqual(b.y);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(hint).toBeHidden();

    // Dismiss is kept: not again at the end, nor after a reload.
    await toEnd();
    await hint.getByRole('button', { name: 'Dismiss' }).click();
    await expect(hint).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 0));
    await toEnd();
    await page.waitForTimeout(400);
    await expect(hint).toBeHidden();
    await page.reload();
    await ready();
    await toEnd();
    await page.waitForTimeout(400);
    await expect(hint).toBeHidden();
  });
});

test.describe('15 · How we calculate from 1024 to 1279', () => {
  test.skip(({ isMobile }) => isMobile, 'one desktop window, resized');

  test('one column of cards with the table in three columns from 1024; two columns from 1280, as before', async ({ page }) => {
    const card = (id: string) => page.locator(`section[aria-labelledby="${id}"]`);
    for (const width of [1024, 1180, 1279, 1280, 1440]) {
      const at = `${width}`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/how');
      await expect(card('numbers'), at).toBeVisible();
      expect(await sideways(page), at).toBe(0);
      // The table: three columns, the source right-aligned on the term's line.
      const head = card('numbers').locator('dl > div').first();
      expect(await head.evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length), at).toBe(3);
      const row = card('numbers').locator('dl > div').nth(1);
      const [term, source] = [(await row.locator('dt').boundingBox())!, (await row.locator('dd').nth(1).boundingBox())!];
      expect(Math.abs(term.y - source.y), `${at}: source on the term's line`).toBeLessThanOrEqual(4);
      expect(await row.locator('dd').nth(1).evaluate((e) => getComputedStyle(e).textAlign), at).toBe('right');
      // Status rows side by side.
      const status = card('status-words').locator('li').first();
      expect(await status.evaluate((e) => getComputedStyle(e).flexDirection), at).toBe('row');
      // Columns of cards.
      const [numbers, freshness] = [(await card('numbers').boundingBox())!, (await card('freshness').boundingBox())!];
      if (width >= 1280) {
        expect(freshness.x, `${at}: two columns`).toBeGreaterThan(numbers.x + numbers.width);
      } else {
        expect(Math.round(freshness.x), `${at}: one column`).toBe(Math.round(numbers.x));
        expect(freshness.y, `${at}: Freshness under Status words`).toBeGreaterThan((await card('status-words').boundingBox())!.y);
      }
    }
  });
});
