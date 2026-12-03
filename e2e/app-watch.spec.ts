/**
 * Watch, built to watch-api-spec.md: alerts not switched on, turning them on (permission only on tap, then
 * POST /api/watch), a watched wallet with its alerts, a test alert, pause, rule changes, stop watching, and devices
 * that cannot get alerts (iPhone outside the Home Screen, blocked notifications, no push at all).
 * The Watch API and the push stack are fakes (watch-mock.ts) checked against the local mirror of the spec. TEST DATA.
 */
import type { Locator, Page } from '@playwright/test';
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from './fixtures';
import { TEST_WATCH_ID, walletReport, watchAlerts, watchConfig, watchState } from './app-data';
import { mockWallet } from './app-mock';
import { createdFrom, fakePush, mockWatchApi, pushCounts, storeWatchIds, storedWatchIds } from './watch-mock';
import { pctRealWhole } from '../src/lib/format';

const nav = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).locator('visible=true').first();
const short = TEST_WALLET.slice(0, 4);

/** Open the wallet, then Watch (the wallet in view is kept in this tab only). */
async function watchFromWallet(page: Page) {
  await mockWallet(page, TEST_WALLET, walletReport());
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(page.getByTestId('hero-value').locator('visible=true').first()).toBeVisible();
  await nav(page, 'Watch').click();
  await expect(page.getByTestId('watch-card')).toBeVisible();
}

/** Tap a control in the middle of the screen (the phone's tab bar covers the bottom edge Playwright scrolls to). */
async function tap(l: Locator) {
  await l.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await l.click();
}

const rulesOff = async (page: Page) => {
  const switches = await page.getByTestId('rules').getByRole('switch').all();
  expect(switches.length).toBeGreaterThan(0);
  for (const s of switches) await expect(s).toBeDisabled();
};

test.describe('watch', () => {
  test('with no wallet in view and nothing watched on this device it says so and links to the start', async ({ page }) => {
    const api = await mockWatchApi(page, { config: watchConfig() });
    await page.goto('/watch');
    await expect(page.getByTestId('empty-state')).toContainText('No wallet watched yet');
    await page.getByTestId('empty-state').getByRole('link', { name: 'Check a wallet' }).click();
    await expect(page).toHaveURL(/\/w$/);
    expect(api.calls).toEqual([]);
  });

  test('alerts not switched on: it says so, offers no button, the rules stay off and the example says it is one', async ({ page, errors }) => {
    const api = await mockWatchApi(page, { config: watchConfig('not_configured') });
    await fakePush(page, { installed: true });
    await watchFromWallet(page);
    const r = walletReport();
    const card = page.getByTestId('watch-card');
    await expect(card).toContainText(`Watch ${short}`);
    await expect(card).toContainText(`${pctRealWhole(r.totals.pctReal.value!)}% real right now`);
    await expect(page.getByTestId('watch-not-configured')).toContainText('Alerts aren’t switched on yet'.replace('’', "'"));
    await expect(page.getByRole('button', { name: 'Turn on alerts' })).toHaveCount(0);
    await rulesOff(page);
    const example = page.getByTestId('example-alert');
    await expect(example).toContainText('Example alert');
    await expect(example).not.toContainText(/\d/);
    await expect(page.getByTestId('alert-row')).toHaveCount(0);
    await expect(page.getByTestId('watched-tokens').getByRole('listitem')).toHaveCount(r.holdings.length);
    await expect(page.getByTestId('attribution').locator('visible=true').first()).toContainText('Powered by CoinGecko API');
    await expectNoSeriousA11y(page);
    expect(api.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['GET /api/watch/config']);
    expect((await pushCounts(page)).asked).toBe(0);
    expect(errors).toEqual([]);
  });

  // A 404, or the app server's 406 for a path with no API route (what a build without the Watch API answers).
  for (const [status, body] of [
    [404, { error: { code: 'not_found', message: 'Not found.' } }],
    [406, { error: 'Only HTML requests are supported here' }],
  ] as const) {
    test(`a server without the Watch API (${status}) reads as alerts not switched on`, async ({ page }) => {
      await mockWatchApi(page, { config: { status, body } });
      await fakePush(page, { installed: true });
      await watchFromWallet(page);
      await expect(page.getByTestId('watch-not-configured')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Turn on alerts' })).toHaveCount(0);
    });
  }

  test('turn on alerts: permission is asked only on the tap, then the watch is created with the rules set here', async ({ page, errors }) => {
    const api = await mockWatchApi(page, { config: watchConfig(), create: createdFrom() });
    await fakePush(page, { installed: true, answer: 'granted' });
    await watchFromWallet(page);
    const turnOn = page.getByRole('button', { name: 'Turn on alerts' });
    await expect(turnOn).toBeVisible();
    expect((await pushCounts(page)).asked).toBe(0);
    const rules = page.getByTestId('rules');
    await tap(rules.getByRole('switch', { name: 'My % real falls below a line' }));
    await rules.getByLabel('Alert below').selectOption('50');
    await expect(rules).toContainText('My % real falls below 50%');
    await expectNoSeriousA11y(page);

    await turnOn.click();
    await expect(page.getByTestId('watch-status')).toHaveText('On · we check every 5 minutes');
    await expect(page.getByTestId('watch-card')).toContainText(`Watching ${short}`);
    expect(await pushCounts(page)).toMatchObject({ asked: 1, subscribed: 1 });
    const post = api.calls.find((c) => c.method === 'POST' && c.path === '/api/watch');
    expect(post?.body).toMatchObject({
      address: TEST_WALLET,
      rules: { noBuyers: true, poolDropsByHalf: true, pctRealBelow: 50, quietHours: null },
      push: { endpoint: 'https://push.example.test/send/e2e-device', keys: { p256dh: expect.any(String), auth: expect.any(String) } },
    });
    expect(await storedWatchIds(page)).toEqual([TEST_WATCH_ID]);
    await expect(page.getByTestId('last-checked')).toHaveText('Not checked yet');
    await expect(page.getByTestId('example-alert')).toContainText('Example alert');
    await expect(page.getByTestId('watch-note')).toContainText('Alerts are on for this wallet.');
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test('the prompt dismissed, then blocked: nothing is created', async ({ page }) => {
    const api = await mockWatchApi(page, { config: watchConfig(), create: createdFrom() });
    await fakePush(page, { installed: true, answer: 'default' });
    await watchFromWallet(page);
    await page.getByRole('button', { name: 'Turn on alerts' }).click();
    await expect(page.getByTestId('watch-note')).toHaveText('Alerts stay off until you allow notifications for Lowtide.');
    await page.evaluate(() => {
      // The next prompt is answered "Block".
      const N = window.Notification as unknown as { requestPermission: () => Promise<string> };
      N.requestPermission = async () => {
        Object.defineProperty(window.Notification, 'permission', { get: () => 'denied', configurable: true });
        return 'denied';
      };
    });
    await page.getByRole('button', { name: 'Turn on alerts' }).click();
    await expect(page.getByTestId('device-denied')).toContainText('Notifications are blocked');
    await expect(page.getByRole('button', { name: 'Turn on alerts' })).toHaveCount(0);
    expect(api.calls.filter((c) => c.method === 'POST')).toEqual([]);
    expect(await storedWatchIds(page)).toEqual([]);
  });

  test('the server says alerts are off after all (503): nothing is stored', async ({ page }) => {
    await mockWatchApi(page, {
      config: watchConfig(),
      fail: { create: { status: 503, body: { error: { code: 'not_implemented', message: 'Alerts are not switched on.', route: '/api/watch' } } } },
    });
    await fakePush(page, { installed: true, answer: 'granted' });
    await watchFromWallet(page);
    await page.getByRole('button', { name: 'Turn on alerts' }).click();
    await expect(page.getByTestId('watch-note')).toContainText('nothing was turned on');
    expect(await storedWatchIds(page)).toEqual([]);
  });

  test('a device that cannot get alerts says why (iPhone: the Home Screen and iOS 16.4; elsewhere: no push)', async ({ page }, info) => {
    await mockWatchApi(page, { config: watchConfig() });
    if (info.project.name === 'mobile') await fakePush(page, { installed: false });
    else await fakePush(page, { noPush: true });
    await watchFromWallet(page);
    if (info.project.name === 'mobile') {
      const hint = page.getByTestId('ios-hint');
      await expect(hint).toContainText('Add Lowtide to your Home Screen first');
      await expect(hint).toContainText('iOS 16.4 or later');
      await expect(hint.getByRole('listitem')).toHaveCount(3);
    } else {
      await expect(page.getByTestId('device-unsupported')).toContainText('This browser can’t get alerts'.replace('’', "'"));
    }
    await expect(page.getByRole('button', { name: 'Turn on alerts' })).toHaveCount(0);
    await rulesOff(page);
    await expectNoSeriousA11y(page);
  });

  test('notifications already blocked: it says how to allow them and offers no button', async ({ page }) => {
    await mockWatchApi(page, { config: watchConfig() });
    await fakePush(page, { installed: true, permission: 'denied' });
    await watchFromWallet(page);
    await expect(page.getByTestId('device-denied')).toContainText('Allow them in the site settings');
    await expect(page.getByRole('button', { name: 'Turn on alerts' })).toHaveCount(0);
  });

  test.describe('a watched wallet (in Tokyo time)', () => {
    test.use({ timezoneId: 'Asia/Tokyo' });

    test('opened from an alert in a fresh tab: the stored watch, alerts newest first, last checked, quiet hours in local time', async ({ page, errors }) => {
      await mockWallet(page, TEST_WALLET, walletReport());
      await mockWatchApi(page, { config: watchConfig(), watches: [watchState()] });
      await fakePush(page, { installed: true, permission: 'granted' });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto('/watch');
      await expect(page.getByTestId('watch-card')).toContainText(`Watching ${short}`);
      await expect(page.getByTestId('watch-status')).toHaveText('On · we check every 5 minutes');
      const rows = page.getByTestId('alert-row');
      const alerts = watchAlerts();
      await expect(rows).toHaveCount(alerts.length);
      for (const [i, a] of alerts.entries()) {
        await expect(rows.nth(i)).toContainText(a.token!.name);
        await expect(rows.nth(i)).toContainText(a.text);
        await expect(rows.nth(i)).toContainText(`Pool down ${Math.abs(Math.round(a.changePct!))}%`);
      }
      await expect(rows.first()).toContainText('$14,091 to $9,728 in 16 hours');
      await expect(page.getByTestId('example-alert')).toHaveCount(0);
      await expect(page.getByTestId('last-checked')).toContainText('Last checked 3 Dec, 10:38 UTC');
      // Stored as 21:00 to 06:00 UTC; Tokyo is UTC+9.
      await expect(page.getByTestId('quiet-hours')).toHaveText('06:00 to 15:00 your time (Asia/Tokyo) · 21:00 to 06:00 UTC');
      await expect(page.getByTestId('rules')).toContainText('My % real falls below 60%');
      await expectNoSeriousA11y(page);
      expect(errors).toEqual([]);
    });

    test('a test alert (one a minute), pause and resume, rule changes saved, then stop watching', async ({ page, errors }) => {
      await mockWallet(page, TEST_WALLET, walletReport());
      const api = await mockWatchApi(page, { config: watchConfig(), watches: [watchState()], testLimit: true });
      await fakePush(page, { installed: true, permission: 'granted' });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto('/watch');
      const note = page.getByTestId('watch-note');
      const status = page.getByTestId('watch-status');
      await expect(status).toHaveText('On · we check every 5 minutes');

      await page.getByRole('button', { name: 'Send a test alert' }).click();
      await expect(note).toContainText('Test alert sent.');
      await page.getByRole('button', { name: 'Send a test alert' }).click();
      await expect(note).toHaveText('One test alert a minute. Try again shortly.');
      expect(api.calls.filter((c) => c.path === `/api/watch/${TEST_WATCH_ID}/test`)).toHaveLength(2);

      await tap(page.getByRole('switch', { name: 'Alerts for this wallet' }));
      await expect(status).toHaveText('Paused');
      await expect(page.getByRole('button', { name: 'Send a test alert' })).toBeDisabled();
      await tap(page.getByRole('switch', { name: 'Alerts for this wallet' }));
      await expect(status).toHaveText('On · we check every 5 minutes');
      const patches = () => api.calls.filter((c) => c.method === 'PATCH').map((c) => c.body);
      expect(patches()).toEqual([{ enabled: false }, { enabled: true }]);

      const rules = page.getByTestId('rules');
      await tap(rules.getByRole('switch', { name: 'Pool drops by half' }));
      await rules.getByLabel('From (your time)').fill('23:00');
      // Edits settle, then one PATCH carries them all; quiet hours go back to UTC (23:00 in Tokyo is 14:00 UTC).
      await expect.poll(() => patches().length).toBe(3);
      expect(patches()[2]).toEqual({
        rules: { noBuyers: true, poolDropsByHalf: false, pctRealBelow: 60, quietHours: { from: '14:00', to: '06:00', timeZone: 'UTC' } },
      });
      await expect(note).toHaveText('Rules saved.');
      await expect(page.getByTestId('quiet-hours')).toHaveText('23:00 to 15:00 your time (Asia/Tokyo) · 14:00 to 06:00 UTC');

      await page.getByRole('button', { name: 'Stop watching' }).click();
      await expect(page.getByTestId('confirm-delete')).toContainText('This deletes the watch, its rules and its alerts.');
      await page.getByRole('button', { name: 'Keep watching' }).click();
      await page.getByRole('button', { name: 'Stop watching' }).click();
      await page.getByRole('button', { name: 'Delete the watch' }).click();
      await expect(note).toHaveText('Stopped watching. The watch and its alerts are deleted.');
      expect(api.calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([`/api/watch/${TEST_WATCH_ID}`]);
      expect(await storedWatchIds(page)).toEqual([]);
      await expect(page.getByRole('button', { name: 'Turn on alerts' })).toBeVisible();
      await expect(page.getByTestId('alert-row')).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test('a stored watch the server no longer knows (404) is dropped from this device', async ({ page }) => {
      await mockWatchApi(page, { config: watchConfig(), watches: [] });
      await fakePush(page, { installed: true, permission: 'granted' });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto('/watch');
      await expect(page.getByTestId('empty-state')).toContainText('No wallet watched yet');
      expect(await storedWatchIds(page)).toEqual([]);
    });
  });
});
