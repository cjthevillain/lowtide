/**
 * Wallet connect: no wallet code loads until the first tap on "Connect wallet"; the sheet then lists wallets. On
 * iPhone (the mobile project's user agent) the wallets open Lowtide inside their own app by deep link; on a computer
 * without a wallet extension they link to the wallet's site. Nothing is signed.
 */
import type { Page } from '@playwright/test';
import { expect, expectNoSeriousA11y, test } from './fixtures';
import { mockLanding, settleIntro } from './landing-mock';

/** Same-origin scripts the page has loaded so far, with whether their code carries the wallet host. */
function trackScripts(page: Page) {
  const scripts = new Map<string, boolean>();
  page.on('response', async (res) => {
    const url = res.url();
    if (res.request().resourceType() !== 'script' || !url.startsWith(new URL(page.url() || 'http://127.0.0.1').origin)) return;
    const body = await res.text().catch(() => '');
    scripts.set(url, body.includes('Mobile Wallet Adapter'));
  });
  return scripts;
}

test('the wallet code loads on the first tap only, and the sheet reads the address only', async ({ page, errors }, info) => {
  const scripts = trackScripts(page);
  await page.goto('/w');
  await page.waitForLoadState('networkidle');
  expect(scripts.size).toBeGreaterThan(0);
  expect([...scripts.values()].some(Boolean), 'wallet code loaded before the tap').toBe(false);
  const before = scripts.size;

  await page.getByRole('button', { name: 'Connect wallet' }).click();
  const sheet = page.getByRole('dialog', { name: 'Connect wallet' });
  await expect(sheet).toBeVisible();
  await expect.poll(() => scripts.size).toBeGreaterThan(before);
  await expect.poll(() => [...scripts.values()].some(Boolean)).toBe(true);

  const wallets = sheet.getByRole('list', { name: 'Wallets' });
  for (const name of ['Phantom', 'Solflare', 'Backpack']) await expect(wallets.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  if (info.project.name === 'mobile') {
    // iPhone: each link opens this page inside the wallet's own browser.
    const phantom = wallets.getByRole('link', { name: /Phantom/ });
    await expect(phantom).toContainText('Open in app');
    const href = (await phantom.getAttribute('href'))!;
    expect(href.startsWith('https://phantom.app/ul/browse/')).toBe(true);
    expect(decodeURIComponent(href)).toContain('/w');
    await expect(sheet).toContainText('On iPhone, wallets connect inside their own app.');
  } else {
    await expect(wallets.getByRole('link', { name: /Phantom/ })).toHaveAttribute('href', 'https://phantom.app/');
    await expect(wallets.getByRole('link', { name: /Phantom/ })).toContainText('Not installed');
  }
  await expect(sheet).toContainText('Read-only until you sign. Nothing moves without your signature.');
  await expectNoSeriousA11y(page);

  await sheet.getByRole('button', { name: 'Paste an address instead' }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/w$/);
  expect(errors).toEqual([]);
});

test('the landing nav opens the same connect sheet, loading its code only on the tap', async ({ page, errors }) => {
  await mockLanding(page);
  const scripts = trackScripts(page);
  await page.goto('/');
  await settleIntro(page);
  await page.waitForLoadState('networkidle');
  expect([...scripts.values()].some(Boolean), 'wallet code loaded before the tap').toBe(false);
  const nav = page.getByRole('navigation', { name: 'Site' });
  await nav.getByRole('button', { name: 'Connect wallet' }).click();
  const sheet = page.getByRole('dialog', { name: 'Connect wallet' });
  await expect(sheet).toBeVisible();
  await expect.poll(() => [...scripts.values()].some(Boolean)).toBe(true);
  await expect(sheet.getByRole('list', { name: 'Wallets' }).getByRole('link', { name: /Phantom/ })).toBeVisible();
  await expect(sheet).toContainText('Read-only until you sign. Nothing moves without your signature.');
  await sheet.getByRole('button', { name: 'Paste an address instead' }).click();
  await expect(page).toHaveURL(/\/w$/);
  expect(errors).toEqual([]);
});
