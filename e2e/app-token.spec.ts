/**
 * Token screen (phone page, desktop side panel): the exit-door curve with its keyboard and pointer scrubbing, the
 * screen-reader table, Review sell, and the no buyers / lookalike / dead / not available / error states.
 * Every /api answer is a route mock with TEST DATA from app-data.ts (recorded quotes for the example basket).
 */
import type { Page } from '@playwright/test';
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from './fixtures';
import { apiError, exampleReport, partialReport, statesReport, tokenDetail, v2Report, walletReport } from './app-data';
import { mockToken, mockWallet } from './app-mock';
import { hasCredit } from './app-html';
import { acrossDesktopLine, framesSince, watchCountedNumbers } from './app-motion';
import { formatUsd } from '../src/lib/format';
import type { CurvePoint, TokenDetail, WalletReport } from '../src/contracts';
import { SCREEN_ABOVE_SMALL_SALE_LABEL } from '../src/contracts/labels';

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const pointsOf = (d: TokenDetail) => ('points' in d.curve ? d.curve.points : []) as CurvePoint[];

async function openToken(page: Page, report: WalletReport, symbol: string, detail: unknown = tokenDetail(report, symbol)) {
  await mockWallet(page, TEST_WALLET, report);
  await mockToken(page, mintOf(symbol), detail);
  await page.goto(`/w/${TEST_WALLET}/t/${mintOf(symbol)}`);
}

test.describe('token: a token that sells', () => {
  test('the hero follows the size picked: All, then half', async ({ page, errors }) => {
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    await openToken(page, r, 'DELIA', d);
    const hero = page.getByTestId('token-hero');
    await expect(hero.getByRole('heading')).toHaveText('If you sold all of it now');
    await expect(hero.getByTestId('hero-value')).toContainText(formatUsd(d.holding.sellNowUsd.value!));
    await expect(page.getByRole('radio', { name: 'All' })).toBeChecked();
    await page.getByRole('radio', { name: '50%' }).click();
    await expect(page.getByRole('radio', { name: '50%' })).toBeChecked();
    await expect(hero.getByRole('heading')).toHaveText('If you sold half of it now');
    const half = pointsOf(d).find((p) => p.pctOfBag === 50)!;
    await expect(hero.getByTestId('hero-value')).toContainText(formatUsd(half.receivedUsd!));
    await expect(hero).toContainText(`On screen ${formatUsd(half.sizeUsd)}`);
    await expect(page.getByTestId('tiles')).toContainText('Pool size');
    await expect(page.getByTestId('what-we-see')).toContainText('of the whole pool');
    await expect(page.getByTestId('ai-line')).toHaveCount(0);
    await expect(page.getByTestId('attribution').locator('visible=true').first()).toContainText('Powered by CoinGecko API');
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test('If you sold all of it now counts up once, not again when a resize swaps the page and the panel', async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    const all = formatUsd(d.holding.sellNowUsd.value!);
    await watchCountedNumbers(page);
    await openToken(page, r, 'DELIA', d);
    const hero = () => page.getByTestId('token-hero').getByTestId('hero-value').locator('[aria-hidden]');
    await expect(hero()).toHaveText(all);
    expect((await framesSince(page, 'token-hero')).hero.length, 'the first time, it counts up').toBeGreaterThan(1);
    const size = page.viewportSize()!;
    for (const width of [acrossDesktopLine(size.width), size.width]) {
      // Phone page on one side, desktop panel on the other: the token view is mounted again.
      await page.setViewportSize({ width, height: size.height });
      await expect(hero()).toHaveText(all);
      await page.waitForTimeout(700);
      expect((await framesSince(page, 'token-hero')).hero, `after a resize to ${width} px`).toEqual([all]);
    }
    // A new size still glides to its own value.
    await page.getByRole('radio', { name: '50%' }).click();
    const half = formatUsd(pointsOf(d).find((p) => p.pctOfBag === 50)!.receivedUsd!);
    await expect(hero()).toHaveText(half);
    expect((await framesSince(page, 'token-hero')).hero.length, 'a new value moves').toBeGreaterThan(1);
  });

  test('no chart label is cut off, runs past the chart or covers another, at any width from 320 to 1920 px (test data)', async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    // A quote a little above the screen price puts "102.5%" at the top of the axis (as on the preview, 3 Dec), and a
    // big bag puts a long sale size at the end of the x axis.
    const pts = pointsOf(d);
    const pcts = [101.2, 100.4, 99.1, 97.0, 96.1, 95.3, 94.6, 94.2].slice(0, pts.length - 1).concat(93.1);
    const scale = 12_345_678 / pts[pts.length - 1]!.sizeUsd;
    d.curve = {
      ...(d.curve as Extract<TokenDetail['curve'], { points: unknown }>),
      points: pts.map((p, i) => {
        const pct = pcts[i]!;
        const sizeUsd = p.sizeUsd * scale;
        return p.outcome === 'quoted' ? { ...p, sizeUsd, pctReceived: pct, receivedUsd: (sizeUsd * pct) / 100 } : { ...p, sizeUsd };
      }),
    };
    await openToken(page, r, 'DELIA', d);
    await expect(page.getByTestId('exit-chart').locator('svg text').first()).toBeVisible();
    await expect(page.getByTestId('exit-chart')).toContainText('102.5%');
    for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const out = await page.getByTestId('exit-chart').evaluate((chart) => {
        const svg = chart.querySelector('svg')!;
        const box = svg.getBoundingClientRect();
        const texts = [...svg.querySelectorAll('text')].map((t) => ({ text: t.textContent ?? '', r: t.getBoundingClientRect() }));
        const yLabels = texts.filter((t) => /%$/.test(t.text));
        const lines = [...svg.querySelectorAll('line')].map((l) => l.getBoundingClientRect());
        const gridRight = Math.max(...lines.map((l) => l.right));
        const xLabels = texts.filter((t) => /^\$/.test(t.text)).sort((a, b) => a.r.left - b.r.left);
        return {
          overlapping: xLabels.slice(1).filter((t, i) => t.r.left < xLabels[i]!.r.right).map((t, i) => `${xLabels[i]!.text} / ${t.text}`),
          svg: Math.round(box.width),
          clipped: texts.filter((t) => t.r.left < box.left - 0.5 || t.r.right > box.right + 0.5).map((t) => `${t.text} (${Math.round(t.r.left - box.left)} to ${Math.round(t.r.right - box.left)} of ${Math.round(box.width)})`),
          overGrid: yLabels.filter((t) => t.r.left < gridRight).map((t) => t.text),
          yLabels: yLabels.length,
        };
      });
      expect(out.yLabels, `${width} px: five axis labels`).toBe(5);
      expect(out.clipped, `${width} px: labels inside the chart (${out.svg} px wide)`).toEqual([]);
      expect(out.overGrid, `${width} px: axis labels clear of the grid lines`).toEqual([]);
      expect(out.overlapping, `${width} px: sale sizes apart`).toEqual([]);
    }
  });

  test('the curve is a keyboard slider with a table for screen readers', async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    await openToken(page, r, 'DELIA', d);
    const slider = page.getByRole('slider', { name: 'What you keep as you sell more' });
    await expect(slider).toHaveAttribute('aria-valuenow', '4');
    await slider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuenow', '3');
    await expect(slider).toHaveAttribute('aria-valuetext', /^Sell \$[\d,]+ of your DELIA: keep \d+\.\d%$/);
    await expect(page.getByTestId('token-hero').getByRole('heading')).toHaveText('If you sold half of it now');
    await page.keyboard.press('Home');
    await expect(slider).toHaveAttribute('aria-valuenow', '0');
    await expect(page.getByTestId('token-hero').getByRole('heading')).toHaveText('If you sold 1% of it now');
    await page.keyboard.press('End');
    await expect(slider).toHaveAttribute('aria-valuenow', '4');
    const table = page.getByRole('table', { name: 'Sell quotes for your DELIA, by sale size' });
    await expect(table.getByRole('row')).toHaveCount(1 + pointsOf(d).length);
    await expect(table.getByRole('row').nth(1)).toContainText('1%');
  });

  test('a mouse previews on hover and a click keeps the size', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'mouse');
    await openToken(page, walletReport(), 'DELIA');
    const heading = page.getByTestId('token-hero').getByRole('heading');
    const box = (await page.getByRole('slider').locator('svg').boundingBox())!;
    await page.mouse.move(box.x + 4, box.y + box.height / 2);
    await expect(heading).toHaveText('If you sold 1% of it now');
    await page.mouse.move(box.x + box.width / 2, box.y - 60);
    await expect(heading).toHaveText('If you sold all of it now');
    await page.mouse.move(box.x + 4, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(box.x + box.width / 2, box.y - 60);
    await expect(heading).toHaveText('If you sold 1% of it now');
  });

  test('a finger tap on the curve picks the nearest quote', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'touch');
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    await openToken(page, r, 'DELIA', d);
    const svg = page.getByRole('slider').locator('svg');
    await svg.scrollIntoViewIfNeeded();
    const box = (await svg.boundingBox())!;
    // Tap near the left edge: the 1% quote is the closest point.
    await page.touchscreen.tap(box.x + 6, box.y + box.height / 2);
    await expect(page.getByTestId('token-hero').getByRole('heading')).toHaveText('If you sold 1% of it now');
  });

  test('Review sell is built from the live quote; a pasted wallet gets Connect to sell and nothing sends', async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf('DELIA'), d);
    // From the wallet, so the network fee estimate of the report is known.
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByRole('link', { name: /Delia/ }).locator('visible=true').first().click();
    const action = page.getByTestId('sell-action');
    await expect(action).toHaveText('Connect to sell');
    await action.click();
    const sheet = page.getByRole('dialog', { name: 'Review sell' });
    await expect(sheet).toContainText('You sell');
    await expect(sheet).toContainText('DELIA');
    await expect(sheet).toContainText(`You get about${formatUsd(d.holding.sellNowUsd.value!)}`);
    // "At least" and the route are the whole-bag quote's own (Jupiter's minimum out and route plan).
    const all = pointsOf(d).at(-1)!;
    await expect(sheet).toContainText(`At least, if the price moves 0.5%${formatUsd(all.minReceived!.usd)} USDC`);
    await expect(sheet).toContainText(`RouteJupiter · ${all.route!.length} steps`);
    await expect(sheet.getByTestId('route-steps').getByRole('listitem')).toHaveCount(all.route!.length);
    await expect(sheet.getByTestId('route-steps')).toContainText('DELIA → SOL');
    // Fees already inside the quote are shown (not taken off again); an unlisted pool fee is Not available, never 0.
    await expect(sheet).toContainText('Pool fees, inside the quoteNot available');
    await expect(sheet).not.toContainText('Transfer fee');
    await expect(sheet).toContainText('Network feeAbout 0.000005 SOL');
    await expect(sheet).toContainText('Lowtide feeNone');
    await expect(sheet.getByRole('button', { name: 'Connect to sell' })).toBeVisible();
    await expect(sheet.getByTestId('continue-in-wallet')).toHaveCount(0);
    await expect(sheet).toContainText('Sign for you');
    await expectNoSeriousA11y(page);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});

test.describe('token: engine v2 lines (test data)', () => {
  test('the hero shows "At least" and the route for the size picked, from that quote', async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    await openToken(page, r, 'DELIA', d);
    const all = pointsOf(d).at(-1)!;
    await expect(page.getByTestId('at-least')).toHaveText(`At least ${formatUsd(all.minReceived!.usd)} if the price moves 0.5%`);
    const route = page.getByTestId('route-details');
    await expect(route.locator('summary')).toHaveText(`Route for this sizeJupiter · ${all.route!.length} steps`);
    await route.locator('summary').click();
    await expect(route.getByRole('listitem')).toHaveCount(all.route!.length);
    await page.getByRole('radio', { name: '10%' }).click();
    const tenth = pointsOf(d).find((p) => p.pctOfBag === 10)!;
    await expect(page.getByTestId('at-least')).toHaveText(`At least ${formatUsd(tenth.minReceived!.usd)} if the price moves 0.5%`);
    await expect(route.locator('summary')).toHaveText(`Route for this sizeJupiter · ${tenth.route!.length} ${tenth.route!.length === 1 ? 'step' : 'steps'}`);
    await expectNoSeriousA11y(page);
  });

  test('a flagged row shows the flag and its own line once', async ({ page, errors }) => {
    await openToken(page, v2Report(), 'INFINITE');
    const flag = page.getByTestId('cross-check-flag');
    await expect(flag).toContainText(SCREEN_ABOVE_SMALL_SALE_LABEL);
    await expect(flag).toContainText('The screen price is 45% higher than what even a $1 sale gets right now.');
    await expect(page.getByTestId('what-we-see')).not.toContainText('45% higher');
    await expect(page.getByText('lower one')).toHaveCount(0);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test('a lookalike of a coin with no Solana address uses the row’s own words', async ({ page }) => {
    await openToken(page, v2Report(), 'Bonk');
    const card = page.getByTestId('status-card');
    await expect(card).toContainText('Same symbol as Bitcoin (BTC), a bigger coin that CoinGecko lists with no Solana address.');
    await expect(card).not.toContainText('different address');
  });

  test('the network fee comes with the token, so a token page opened on its own has it', async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, 'DELIA');
    // A report that knows no network fee: the fee in the sheet can only come from the token's own estimate.
    const noFee = structuredClone(r);
    delete noFee.totals.fees.networkFeePerSaleLamports;
    delete noFee.totals.fees.networkFeePerSaleUsd;
    noFee.totals.fees.networkFeeLamports = { value: null, reason: 'source_error', source: 'solana_rpc' };
    noFee.totals.fees.networkFeeUsd = { value: null, reason: 'source_error', source: 'solana_rpc' };
    await openToken(page, noFee, 'DELIA', d);
    await page.getByTestId('sell-action').click();
    await expect(page.getByRole('dialog', { name: 'Review sell' })).toContainText('Network feeAbout 0.000005 SOL');
  });
});

test.describe('token: when a sale would not work', () => {
  test('no buyers: no curve, no sell button, and an alert link', async ({ page }) => {
    const r = walletReport();
    await openToken(page, r, 'TED');
    await expect(page.getByTestId('status-card')).toContainText('No buyers right now');
    await expect(page.getByTestId('status-card')).toContainText('The price on screen is the last trade, not an offer.');
    await expect(page.getByTestId('exit-chart')).toHaveCount(0);
    await expect(page.getByTestId('sell-action')).toHaveCount(0);
    await expect(page.getByTestId('alert-buyers')).toHaveText('Alert me if buyers return');
    await expectNoSeriousA11y(page);
    await page.getByTestId('alert-buyers').click();
    await expect(page).toHaveURL(/\/watch$/);
  });

  test('lookalike: named, with the token it copies (test data)', async ({ page }) => {
    const r = statesReport();
    await openToken(page, r, 'INFINITE');
    const card = page.getByTestId('status-card');
    await expect(card).toContainText('Lookalike');
    await expect(card).toContainText('Same name as Jupiter (JUP)');
    await expect(page.getByTestId('token-view')).toHaveAttribute('data-status', 'lookalike');
    await expectNoSeriousA11y(page);
  });

  test('dead pool: says the pool is empty, no sell and no alert button (test data)', async ({ page }) => {
    await openToken(page, statesReport(), 'TED');
    await expect(page.getByTestId('status-card')).toContainText('The pool is empty');
    await expect(page.getByTestId('sell-action')).toHaveCount(0);
    await expect(page.getByTestId('alert-buyers')).toHaveCount(0);
  });

  test('a failed quote is Not available, never 0 and never no buyers (test data)', async ({ page }) => {
    await openToken(page, statesReport(), 'JUP');
    const card = page.getByTestId('status-card');
    await expect(card).toContainText('Not available');
    await expect(card.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByTestId('token-hero')).toContainText('Not available');
    await expect(page.getByTestId('token-hero')).not.toContainText('$0');
    await expect(page.getByText('No buyers right now')).toHaveCount(0);
    await expect(page.getByTestId('sell-action')).toHaveCount(0);
    await expectNoSeriousA11y(page);
  });

  test('busy (429) and loading are their own states', async ({ page, errors }) => {
    await openToken(page, walletReport(), 'DELIA', apiError.rateLimited);
    await expect(page.getByTestId('empty-state')).toContainText('Busy right now');
    await expect(page.getByTestId('token-view')).toHaveCount(0);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await openToken(page, walletReport(), 'DELIA', 'hang');
    await expect(page.getByTestId('token-loading')).toBeVisible();
  });

  test('the CoinGecko credit is in the server HTML and on screen while the token loads', async ({ page, request }) => {
    const mint = mintOf('DELIA');
    // The server renders the loading state (the token's numbers arrive in the browser).
    const html = await (await request.get(`/w/${TEST_WALLET}/t/${mint}`)).text();
    expect(html).toContain('data-testid="token-loading"');
    expect(hasCredit(html), 'credit in the server HTML').toBe(true);
    await openToken(page, walletReport(), 'DELIA', 'hang');
    await expect(page.getByTestId('token-loading')).toBeVisible();
    const credit = page.getByTestId('attribution').locator('visible=true').first();
    await expect(credit).toContainText('Powered by CoinGecko API');
    await expect(credit.getByRole('link', { name: 'CoinGecko API' })).toHaveAttribute('href', 'https://www.coingecko.com/en/api');
    await expectNoSeriousA11y(page);
  });

  test('a token whose quote is still on its way says so, then fills in by itself (test data)', async ({ page }) => {
    const partial = partialReport(2);
    // JUP is not among the two biggest, so its quote is still on its way in this partial report.
    const sym = 'JUP';
    expect(partial.holdings.find((h) => h.token.symbol === sym)!.status).toBe('checking');
    const waiting = tokenDetail(partial, sym);
    waiting.curve = { value: null, reason: 'pending', note: 'Sell quotes are still coming in.' };
    const full = walletReport();
    let calls = 0;
    await mockWallet(page, TEST_WALLET, partial);
    await page.route(`**/api/token/${mintOf(sym)}?*`, (route) => {
      calls += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(calls === 1 ? waiting : tokenDetail(full, sym)) });
    });
    await page.goto(`/w/${TEST_WALLET}/t/${mintOf(sym)}`);
    const card = page.getByTestId('status-card');
    await expect(card).toContainText('Still checking');
    await expect(page.getByTestId('token-hero')).not.toContainText('$0');
    await expect(page.getByTestId('sell-action')).toHaveCount(0);
    await expectNoSeriousA11y(page);
    await expect(page.getByTestId('exit-chart')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('status-card')).toHaveCount(0);
    expect(calls).toBe(2);
  });

  test('a token the wallet does not hold (404) says what the server found', async ({ page }) => {
    await openToken(page, walletReport(), 'DELIA', apiError.tokenNotHeld);
    await expect(page.getByTestId('empty-state')).toContainText('This wallet does not hold this token right now, or it has no price.');
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });

  test('a bad token address shows the plain error', async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}/t/not-a-mint`);
    await expect(page.getByTestId('empty-state')).toContainText('not a');
  });
});
