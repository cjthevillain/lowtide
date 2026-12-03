/**
 * Check before you buy (pick a token, the amount, the round trip "if the price stays the same") and Watch (the
 * wallet in view, an example alert that says it is one, switches that are off and say why).
 * Every /api answer is a route mock with TEST DATA from app-data.ts. The round trip is synthetic test data.
 */
import type { Page } from '@playwright/test';
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from './fixtures';
import { apiError, exampleReport, roundTrip, walletReport } from './app-data';
import { mockCheck, mockWallet } from './app-mock';
import { formatUsd, pctRealWhole } from '../src/lib/format';

const DELIA = exampleReport().holdings.find((h) => h.token.symbol === 'DELIA')!.token.mint;
const nav = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).locator('visible=true').first();

/** Open the wallet first: Check and Watch use the wallet in view (kept in this tab only). */
async function walletInView(page: Page) {
  await mockWallet(page, TEST_WALLET, walletReport());
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(page.getByTestId('hero-value').locator('visible=true').first()).toBeVisible();
}

test.describe('check before you buy', () => {
  test('no token yet: a plain empty state, and a pasted address is checked before use', async ({ page, errors }) => {
    await page.goto('/check');
    await expect(page.getByTestId('empty-state')).toContainText('Pick a token to check');
    await page.getByRole('button', { name: 'Pick a token' }).click();
    const sheet = page.getByRole('dialog', { name: 'Pick a token' });
    const field = sheet.getByRole('textbox', { name: 'Token address' });
    await field.fill('not-a-token');
    await field.blur();
    await expect(sheet).toContainText('That is not a token address.');
    await expect(sheet.getByRole('button', { name: 'Check', exact: true })).toBeDisabled();
    await expectNoSeriousA11y(page);
    await field.fill(DELIA);
    await sheet.getByRole('button', { name: 'Check', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}$`));
    await expect(page.getByTestId('review')).toBeEnabled();
    expect(errors).toEqual([]);
  });

  test('pick a held token, set the amount and see the round trip', async ({ page, errors }, info) => {
    await walletInView(page);
    await mockCheck(page, (usd: number) => roundTrip(usd));
    await nav(page, 'Check').click();
    await page.getByRole('button', { name: 'Pick a token' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Delia/ }).click();
    await expect(page.getByTestId('token-card')).toContainText('Delia');
    const review = page.getByTestId('review');
    if (info.project.name === 'mobile') {
      const keypad = page.getByRole('group', { name: 'Keypad' });
      const amount = page.getByTestId('amount');
      for (let i = 0; i < 3; i++) await keypad.getByRole('button', { name: 'Delete' }).click();
      await expect(amount).toHaveText('$0');
      await expect(review).toBeDisabled();
      await keypad.getByRole('button', { name: '1', exact: true }).click();
      await keypad.getByRole('button', { name: '0', exact: true }).click();
      await keypad.getByRole('button', { name: 'Decimal point' }).click();
      await keypad.getByRole('button', { name: '5', exact: true }).click();
      await expect(amount).toHaveText('$10.5');
    } else {
      const input = page.getByRole('textbox', { name: 'You put in' });
      await input.fill('');
      await expect(review).toBeDisabled();
      await input.fill('10.5');
    }
    const chips = page.getByRole('group', { name: 'Quick amounts' });
    await chips.getByRole('button', { name: '$500' }).click();
    await expect(chips.getByRole('button', { name: '$500' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Quotes only. Nothing is bought or signed here.')).toBeVisible();
    await expectNoSeriousA11y(page);

    await review.click();
    await expect(page).toHaveURL(/usd=500/);
    const result = page.getByTestId('round-trip');
    const rt = roundTrip(500);
    const row = rt.rows.find((r) => r.putInUsd === 500)!;
    await expect(result.getByRole('heading', { level: 2 }).first()).toContainText('Put in $500');
    await expect(result.getByTestId('hero-value')).toContainText(formatUsd(row.backOutUsd.value!));
    await expect(result).toContainText('Buy, then sell straight back, if the price stays the same.');
    const table = result.getByTestId('round-trip-table');
    await expect(table.getByRole('row')).toHaveCount(1 + rt.rows.length);
    await expect(table.locator('tr[aria-current="true"]')).toContainText('$500');
    await expect(page.getByTestId('attribution').locator('visible=true').first()).toContainText('Powered by CoinGecko API');
    await expectNoSeriousA11y(page);
    if (info.project.name === 'mobile') {
      await page.getByRole('button', { name: 'Change the amount' }).click();
      await expect(page.getByTestId('amount')).toHaveText('$500');
    }
    expect(errors).toEqual([]);
  });

  test('a failed check says why, never a 0', async ({ page }) => {
    await mockCheck(page, apiError.notAToken);
    await page.goto(`/check?mint=${DELIA}&usd=500`);
    await expect(page.getByTestId('empty-state')).toContainText('That address is not a token.');
    await expect(page.getByTestId('round-trip')).toHaveCount(0);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await mockCheck(page, apiError.jupiterDown);
    await page.goto(`/check?mint=${DELIA}&usd=100`);
    await expect(page.getByTestId('empty-state')).toContainText('This is not the same as no buyers.');
  });

  test('a bad amount in the link falls back to the amount step', async ({ page }) => {
    await page.goto(`/check?mint=${DELIA}&usd=-4`);
    await expect(page.getByTestId('review')).toBeVisible();
    await expect(page.getByTestId('round-trip')).toHaveCount(0);
  });
});

test.describe('watch', () => {
  test('with no wallet in view it says so and links to the start', async ({ page }) => {
    await page.goto('/watch');
    await expect(page.getByTestId('empty-state')).toContainText('No wallet watched yet');
    await page.getByTestId('empty-state').getByRole('link', { name: 'Check a wallet' }).click();
    await expect(page).toHaveURL(/\/w$/);
  });

  test('the wallet in view, its % real, an example alert and switches that are off', async ({ page, errors }) => {
    await walletInView(page);
    await nav(page, 'Watch').click();
    const r = walletReport();
    const card = page.getByTestId('watch-card');
    await expect(card).toContainText(`Watching ${TEST_WALLET.slice(0, 4)}`);
    await expect(card).toContainText(`${pctRealWhole(r.totals.pctReal.value!)}% real right now`);
    await expect(card.getByRole('switch', { name: 'Watch this wallet' })).toBeDisabled();
    const example = page.getByTestId('example-alert');
    await expect(example).toContainText('Example alert');
    await expect(example).not.toContainText(/\d/);
    await expect(page.getByTestId('alert-row')).toHaveCount(0);
    await expect(page.getByTestId('watched-tokens').getByRole('listitem')).toHaveCount(r.holdings.length);
    const rules = page.getByTestId('rules');
    await expect(rules).toContainText('Coming soon');
    for (const s of await rules.getByRole('switch').all()) {
      await expect(s).toBeDisabled();
      await expect(s).toHaveAttribute('aria-checked', 'false');
    }
    await expect(page.getByTestId('attribution').locator('visible=true').first()).toContainText('Powered by CoinGecko API');
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });
});
