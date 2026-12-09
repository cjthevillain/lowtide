/**
 * Watch, built to the Watch API contracts: alerts not switched on, turning them on (permission only on tap, then
 * POST /api/watch), a watched wallet with its alerts, a test alert (202 with the watch), pause, rule changes, stop
 * watching, a watch the server no longer has (404: the device forgets it and says so), Watch's own 503s (alerts not
 * switched on, Watch full), and devices that cannot get alerts (iPhone outside the Home Screen, blocked
 * notifications, no push at all). The Watch API and the push stack are fakes (watch-mock.ts) checked against the
 * contracts; watch/real-api.spec.ts drives the real server. TEST DATA.
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from "../fixtures";
import {
  TEST_WATCH_ID,
  emptyReport,
  walletReport,
  watchAlerts,
  watchConfig,
  watchLeftAlerts,
  watchLeftState,
  watchState,
} from "../support/app-data";
import type { WatchAlert } from "../../src/contracts";
import { mockWallet } from "../support/app-mock";
import { hasCredit } from "../support/app-html";
import { createdFrom, fakePush, mockWatchApi, pushCounts, storeWatchIds, storedWatchIds } from "../support/watch-mock";
import { pctRealWhole } from "../../src/lib/format";

const nav = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).locator("visible=true").first();
const short = TEST_WALLET.slice(0, 4);

/** Open the wallet, then Watch (the wallet in view is kept in this tab only). */
async function watchFromWallet(page: Page) {
  await mockWallet(page, TEST_WALLET, walletReport());
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
  await nav(page, "Watch").click();
  await expect(page.getByTestId("watch-card")).toBeVisible();
}

/** Tap a control in the middle of the screen (the phone's tab bar covers the bottom edge Playwright scrolls to). */
async function tap(l: Locator) {
  await l.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await l.click();
}

const rulesOff = async (page: Page) => {
  const switches = await page.getByTestId("rules").getByRole("switch").all();
  expect(switches.length).toBeGreaterThan(0);
  for (const s of switches) await expect(s).toBeDisabled();
};

test.describe("watch", () => {
  test("with no wallet in view and nothing watched on this device it offers to pick one, and asks the server nothing", async ({
    page,
  }) => {
    const api = await mockWatchApi(page, { config: watchConfig() });
    await page.goto("/watch");
    await expect(page.getByTestId("watch-pick")).toContainText("Pick a wallet to watch");
    // The same 24 px padding as the cards under it, phones included.
    await expect(page.getByTestId("watch-pick")).toHaveCSS("padding-left", "24px");
    await expect(page.getByTestId("example-alert")).toHaveCount(3);
    await rulesOff(page);
    expect(api.calls).toEqual([]);
  });

  test("the CoinGecko credit is in the server HTML and on screen while this device’s watches load", async ({
    page,
    request,
  }) => {
    // The server cannot see the device's watches, so it renders the loading state: the credit must be in it.
    const html = await (await request.get("/watch")).text();
    expect(html).toContain('data-testid="watch-loading"');
    expect(hasCredit(html), "credit in the server HTML").toBe(true);
    // In the browser: a stored watch whose state has not arrived yet keeps the loading state on screen.
    await page.route(/\/api\/watch\/(?!config)/, () => {});
    await storeWatchIds(page, [TEST_WATCH_ID]);
    await page.goto("/watch");
    await expect(page.getByTestId("watch-loading")).toBeVisible();
    const credit = page.getByTestId("attribution").locator("visible=true").first();
    await expect(credit).toContainText("Powered by CoinGecko API");
    await expect(credit.getByRole("link", { name: "CoinGecko API" })).toHaveAttribute(
      "href",
      "https://www.coingecko.com/en/api",
    );
    await expectNoSeriousA11y(page);
  });

  test("alerts not switched on: it says so, offers no button, the rules stay off and the example says it is one", async ({
    page,
    errors,
  }) => {
    const api = await mockWatchApi(page, { config: watchConfig("not_configured") });
    await fakePush(page, { installed: true });
    await watchFromWallet(page);
    const r = walletReport();
    const card = page.getByTestId("watch-card");
    await expect(card).toContainText(`Watch ${short}`);
    await expect(card).toContainText(`${pctRealWhole(r.totals.pctReal.value!)}% real right now`);
    await expect(page.getByTestId("watch-not-configured")).toContainText("Alerts aren’t switched on yet");
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
    await rulesOff(page);
    const example = page.getByTestId("example-alert");
    await expect(example).toHaveCount(3);
    await expect(example.first()).toContainText("Example · Pool down");
    for (const row of await example.all()) await expect(row).not.toContainText(/\d/);
    await expect(page.getByTestId("alert-row")).toHaveCount(0);
    await expect(page.getByTestId("watched-tokens").getByRole("listitem")).toHaveCount(r.holdings.length);
    await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
      "Powered by CoinGecko API",
    );
    await expectNoSeriousA11y(page);
    expect(api.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /api/watch/config"]);
    expect((await pushCounts(page)).asked).toBe(0);
    expect(errors).toEqual([]);
  });

  // Unknown API paths answer a JSON 404 (not_found): a build without the Watch API has no alerts switched on either.
  test("a server without the Watch API (404) reads as alerts not switched on", async ({ page }) => {
    await mockWatchApi(page, {
      config: { status: 404, body: { error: { code: "not_found", message: "There is no API route at this path." } } },
    });
    await fakePush(page, { installed: true });
    await watchFromWallet(page);
    await expect(page.getByTestId("watch-not-configured")).toBeVisible();
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
  });

  test("turn on alerts: permission is asked only on the tap, then the watch is created with the rules set here", async ({
    page,
    errors,
  }) => {
    const api = await mockWatchApi(page, { config: watchConfig(), create: createdFrom() });
    await fakePush(page, { installed: true, answer: "granted" });
    await watchFromWallet(page);
    const turnOn = page.getByRole("button", { name: "Turn on alerts" });
    await expect(turnOn).toBeVisible();
    expect((await pushCounts(page)).asked).toBe(0);
    const rules = page.getByTestId("rules");
    // Tokens leaving the wallet: on for a new watch, like the pool rules.
    await expect(rules.getByRole("switch", { name: "Tokens leave this wallet" })).toBeChecked();
    await tap(rules.getByRole("switch", { name: "My % real falls below a line" }));
    await rules.getByLabel("Alert below").selectOption("50");
    await expect(rules).toContainText("My % real falls below 50%");
    await expectNoSeriousA11y(page);

    await turnOn.click();
    await expect(page.getByTestId("watch-status")).toHaveText("On · we check every 5 minutes");
    await expect(page.getByTestId("watch-card")).toContainText(`Watching ${short}`);
    expect(await pushCounts(page)).toMatchObject({ asked: 1, subscribed: 1 });
    const post = api.calls.find((c) => c.method === "POST" && c.path === "/api/watch");
    expect(post?.body).toMatchObject({
      address: TEST_WALLET,
      rules: { noBuyers: true, poolDropsByHalf: true, tokensLeave: true, pctRealBelow: 50, quietHours: null },
      push: {
        endpoint: "https://push.example.test/send/e2e-device",
        keys: { p256dh: expect.any(String), auth: expect.any(String) },
      },
    });
    expect(await storedWatchIds(page)).toEqual([TEST_WATCH_ID]);
    await expect(page.getByTestId("last-checked")).toHaveText("Not checked yet");
    await expect(page.getByTestId("example-alert").first()).toContainText("Example · Pool down");
    await expect(page.getByTestId("watch-note")).toContainText("Alerts are on for this wallet.");
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("the prompt dismissed, then blocked: nothing is created", async ({ page }) => {
    const api = await mockWatchApi(page, { config: watchConfig(), create: createdFrom() });
    await fakePush(page, { installed: true, answer: "default" });
    await watchFromWallet(page);
    await page.getByRole("button", { name: "Turn on alerts" }).click();
    await expect(page.getByTestId("watch-note")).toHaveText(
      "Alerts stay off until you allow notifications for Lowtide.",
    );
    await page.evaluate(() => {
      // The next prompt is answered "Block".
      const N = window.Notification as unknown as { requestPermission: () => Promise<string> };
      N.requestPermission = async () => {
        Object.defineProperty(window.Notification, "permission", { get: () => "denied", configurable: true });
        return "denied";
      };
    });
    await page.getByRole("button", { name: "Turn on alerts" }).click();
    await expect(page.getByTestId("device-denied")).toContainText("Notifications are blocked");
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
    expect(api.calls.filter((c) => c.method === "POST")).toEqual([]);
    expect(await storedWatchIds(page)).toEqual([]);
  });

  test("the server says alerts are off after all (503 push): alerts not switched on, no button, nothing stored", async ({
    page,
    errors,
  }) => {
    await mockWatchApi(page, {
      config: watchConfig(),
      fail: {
        create: {
          status: 503,
          body: {
            error: {
              code: "service_unavailable",
              feature: "push",
              message: "Alerts aren’t switched on yet on this server.",
              retryAfterSec: null,
            },
          },
        },
      },
    });
    await fakePush(page, { installed: true, answer: "granted" });
    await watchFromWallet(page);
    await page.getByRole("button", { name: "Turn on alerts" }).click();
    await expect(page.getByTestId("watch-not-configured")).toContainText("Alerts aren’t switched on yet");
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
    await rulesOff(page);
    expect(await storedWatchIds(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const retryAfterSec of [null, 300] as const) {
    test(`Watch is full (503 watch, retry after ${retryAfterSec ?? "unknown"}): it says so in plain words, and when only if the server says`, async ({
      page,
      errors,
    }) => {
      await mockWatchApi(page, {
        config: watchConfig(),
        fail: {
          create: {
            status: 503,
            body: {
              error: {
                code: "service_unavailable",
                feature: "watch",
                message: "Watch is full right now.",
                retryAfterSec,
              },
            },
          },
        },
      });
      await fakePush(page, { installed: true, answer: "granted" });
      await watchFromWallet(page);
      await page.getByRole("button", { name: "Turn on alerts" }).click();
      const full = page.getByTestId("watch-full");
      await expect(full).toContainText("Watch is full right now");
      if (retryAfterSec === null) await expect(full).not.toContainText("Try again in");
      else await expect(full).toContainText("Try again in 5 minutes.");
      await expect(page.getByTestId("watch-note")).toHaveText("");
      expect(await storedWatchIds(page)).toEqual([]);
      await expectNoSeriousA11y(page);
      expect(errors).toEqual([]);
    });
  }

  test("a device that cannot get alerts says why (iPhone: the Home Screen and iOS 16.4; elsewhere: no push)", async ({
    page,
  }, info) => {
    await mockWatchApi(page, { config: watchConfig() });
    if (info.project.name.startsWith("mobile")) await fakePush(page, { installed: false });
    else await fakePush(page, { noPush: true });
    await watchFromWallet(page);
    if (info.project.name.startsWith("mobile")) {
      const hint = page.getByTestId("ios-hint");
      await expect(hint).toContainText("Add Lowtide to your Home Screen first");
      await expect(hint).toContainText("iOS 16.4 or later");
      await expect(hint.getByRole("listitem")).toHaveCount(3);
    } else {
      await expect(page.getByTestId("device-unsupported")).toContainText("This browser can’t get alerts");
    }
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
    await rulesOff(page);
    await expectNoSeriousA11y(page);
  });

  test("notifications already blocked: it says how to allow them and offers no button", async ({ page }) => {
    await mockWatchApi(page, { config: watchConfig() });
    await fakePush(page, { installed: true, permission: "denied" });
    await watchFromWallet(page);
    await expect(page.getByTestId("device-denied")).toContainText("Allow them in the site settings");
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toHaveCount(0);
  });

  test.describe("a watched wallet (in Tokyo time)", () => {
    test.use({ timezoneId: "Asia/Tokyo" });

    test("opened from an alert in a fresh tab: the stored watch, alerts newest first, last checked, quiet hours in local time", async ({
      page,
      errors,
    }) => {
      await mockWallet(page, TEST_WALLET, walletReport());
      await mockWatchApi(page, { config: watchConfig(), watches: [watchState()] });
      await fakePush(page, { installed: true, permission: "granted" });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto("/watch");
      await expect(page.getByTestId("watch-card")).toContainText(`Watching ${short}`);
      await expect(page.getByTestId("watch-status")).toHaveText("On · we check every 5 minutes");
      const rows = page.getByTestId("alert-row");
      const alerts = watchAlerts();
      await expect(rows).toHaveCount(alerts.length);
      const pill = (a: WatchAlert) =>
        a.kind === "pool_down"
          ? `Pool down ${Math.abs(Math.round(a.changePct!))}%`
          : a.kind === "pool_emptied"
            ? "Pool emptied"
            : "No buyers";
      for (const [i, a] of alerts.entries()) {
        await expect(rows.nth(i)).toContainText(a.token!.name);
        await expect(rows.nth(i)).toContainText(a.text);
        await expect(rows.nth(i)).toContainText(pill(a));
      }
      await expect(rows.first()).toContainText("its pools are almost empty, from $21,476 to $63.40 in 40 minutes");
      await expect(rows.nth(1)).toContainText("Pool down 52%");
      await expect(page.getByTestId("example-alert")).toHaveCount(0);
      await expect(page.getByTestId("last-checked")).toContainText("Last checked 3 Dec, 19:38 (3 Dec 2026, 10:38 UTC)");
      // Stored as 21:00 to 06:00 UTC; Tokyo is UTC+9.
      await expect(page.getByTestId("quiet-hours")).toHaveText("06:00 to 15:00 your time (Asia/Tokyo)");
      await expect(page.getByTestId("quiet-hours-utc")).toHaveText("21:00 to 06:00 UTC");
      // The pickers read 24 h like the lines above them, in half-hour steps, with the app's own chevron.
      const from = page.getByTestId("rules").getByLabel("From (your time)");
      await expect(from).toHaveValue("06:00");
      expect(await from.locator("option").allTextContents()).toContain("23:30");
      expect(await from.evaluate((el) => getComputedStyle(el).appearance)).toBe("none");
      await expect(page.getByTestId("rules")).toContainText("My % real falls below 60%");
      await expectNoSeriousA11y(page);
      expect(errors).toEqual([]);
    });

    test("a test alert (one a minute), pause and resume, rule changes saved, then stop watching", async ({
      page,
      errors,
    }) => {
      await mockWallet(page, TEST_WALLET, walletReport());
      const api = await mockWatchApi(page, { config: watchConfig(), watches: [watchState()], testLimit: true });
      await fakePush(page, { installed: true, permission: "granted" });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto("/watch");
      const note = page.getByTestId("watch-note");
      const status = page.getByTestId("watch-status");
      await expect(status).toHaveText("On · we check every 5 minutes");

      await page.getByRole("button", { name: "Send a test alert" }).click();
      await expect(note).toContainText("Test alert sent.");
      // 202 with the watch: the screen keeps it as the server answered.
      await expect(status).toHaveText("On · we check every 5 minutes");
      await expect(page.getByTestId("alert-row")).toHaveCount(watchAlerts().length);
      await page.getByRole("button", { name: "Send a test alert" }).click();
      await expect(note).toHaveText("One test alert a minute. Try again shortly.");
      expect(api.calls.filter((c) => c.path === `/api/watch/${TEST_WATCH_ID}/test`)).toHaveLength(2);

      await tap(page.getByRole("switch", { name: "Alerts for this wallet" }));
      await expect(status).toHaveText("Paused");
      await expect(page.getByRole("button", { name: "Send a test alert" })).toBeDisabled();
      // Paused: the rule switches read as inactive, like the other states where alerts are off, but still change.
      const ruleSwitch = page.getByTestId("rules").getByRole("switch", { name: "No buyers for a token I hold" });
      await expect(ruleSwitch).toBeEnabled();
      await expect(ruleSwitch).toHaveCSS("opacity", "0.55");
      await tap(page.getByRole("switch", { name: "Alerts for this wallet" }));
      await expect(ruleSwitch).toHaveCSS("opacity", "1");
      await expect(status).toHaveText("On · we check every 5 minutes");
      const patches = () => api.calls.filter((c) => c.method === "PATCH").map((c) => c.body);
      expect(patches()).toEqual([{ enabled: false }, { enabled: true }]);

      const rules = page.getByTestId("rules");
      await tap(rules.getByRole("switch", { name: "Pool drops by half" }));
      await rules.getByLabel("From (your time)").selectOption("23:00");
      // Edits settle, then one PATCH carries them all; quiet hours go back to UTC (23:00 in Tokyo is 14:00 UTC).
      await expect.poll(() => patches().length).toBe(3);
      expect(patches()[2]).toEqual({
        rules: {
          noBuyers: true,
          poolDropsByHalf: false,
          tokensLeave: true,
          pctRealBelow: 60,
          quietHours: { from: "14:00", to: "06:00", timeZone: "UTC" },
        },
      });
      await expect(note).toHaveText("Rules saved.");
      await expect(page.getByTestId("quiet-hours")).toHaveText("23:00 to 15:00 your time (Asia/Tokyo)");
      await expect(page.getByTestId("quiet-hours-utc")).toHaveText("14:00 to 06:00 UTC");

      await page.getByRole("button", { name: "Stop watching" }).click();
      await expect(page.getByTestId("confirm-delete")).toContainText(
        "This deletes the watch, its rules and its alerts.",
      );
      await page.getByRole("button", { name: "Keep watching" }).click();
      await page.getByRole("button", { name: "Stop watching" }).click();
      await page.getByRole("button", { name: "Delete the watch" }).click();
      await expect(note).toHaveText("Stopped watching. The watch and its alerts are deleted.");
      expect(api.calls.filter((c) => c.method === "DELETE").map((c) => c.path)).toEqual([
        `/api/watch/${TEST_WATCH_ID}`,
      ]);
      expect(await storedWatchIds(page)).toEqual([]);
      await expect(page.getByRole("button", { name: "Turn on alerts" })).toBeVisible();
      await expect(page.getByTestId("alert-row")).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test("tokens left the wallet: a Left wallet row and one Wallet empty row, in the accent colour; the rule switches off and on", async ({
      page,
      errors,
    }) => {
      // TEST DATA: the wallet as it reads after the test alerts (no tokens left), and the two alerts the watcher's rules
      // would send for it (replayed in src/server/watch/test-alerts.test.ts). A dark device, so the theme is Midnight.
      await page.emulateMedia({ colorScheme: "dark" });
      await mockWallet(page, TEST_WALLET, emptyReport());
      const api = await mockWatchApi(page, { config: watchConfig(), watches: [watchLeftState()] });
      await fakePush(page, { installed: true, permission: "granted" });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto("/watch");
      await expect(page.getByTestId("watch-status")).toHaveText("On · we check every 5 minutes");
      const rows = page.getByTestId("alert-row");
      const [empty, left] = watchLeftAlerts() as [WatchAlert, WatchAlert];
      await expect(rows).toHaveCount(2);
      await expect(rows.nth(0)).toHaveAttribute("data-kind", "wallet_emptied");
      await expect(rows.nth(0)).toContainText("Your wallet");
      await expect(rows.nth(0)).toContainText("Wallet empty");
      await expect(rows.nth(0)).toContainText(empty.text);
      // In Tokyo time, with the full UTC time after it for screen readers.
      await expect(rows.nth(0)).toContainText("3 Dec, 03:42 (2 Dec 2026, 18:42 UTC)");
      await expect(rows.nth(1)).toHaveAttribute("data-kind", "token_left");
      await expect(rows.nth(1)).toContainText(left.token!.name);
      await expect(rows.nth(1)).toContainText("Left wallet");
      await expect(rows.nth(1)).toContainText(
        "DELIA left this wallet. The last check that saw it found 13M DELIA, about $1,520 on screen; now there is none.",
      );
      await expect(rows.nth(1)).toContainText("3 Dec, 03:22 (2 Dec 2026, 18:22 UTC)");
      // Their own pill colour: accent text on the accent tint (design tokens, 10% of the accent over whatever is
      // behind), not the market alerts' up, down or warn.
      for (const r of [rows.nth(0), rows.nth(1)]) {
        const pill = r.locator("span.rounded-pill").filter({ hasText: /Left wallet|Wallet empty/ });
        await expect(pill).toHaveCSS("color", "rgb(98, 224, 255)");
        await expect(pill).toHaveCSS("background-color", "rgba(98, 224, 255, 0.1)");
      }
      await expect(page.getByTestId("example-alert")).toHaveCount(0);
      await expectNoSeriousA11y(page);

      // The rule: off, then on again; each change saved with every other rule as it was.
      const rules = page.getByTestId("rules");
      const sw = rules.getByRole("switch", { name: "Tokens leave this wallet" });
      await expect(sw).toBeChecked();
      const patches = () => api.calls.filter((c) => c.method === "PATCH").map((c) => c.body);
      const before = watchLeftState().subscription.rules;
      await tap(sw);
      await expect(sw).not.toBeChecked();
      await expect.poll(() => patches().length).toBe(1);
      expect(patches()[0]).toEqual({ rules: { ...before, tokensLeave: false } });
      await expect(page.getByTestId("watch-note")).toHaveText("Rules saved.");
      await tap(sw);
      await expect.poll(() => patches().length).toBe(2);
      expect(patches()[1]).toEqual({ rules: { ...before, tokensLeave: true } });
      await expect(sw).toBeChecked();
      expect(errors).toEqual([]);
    });

    test("a stored watch the server no longer has (404) is dropped from this device, and the screen says why", async ({
      page,
      errors,
    }) => {
      await mockWatchApi(page, { config: watchConfig(), watches: [] });
      await fakePush(page, { installed: true, permission: "granted" });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto("/watch");
      // No wallet to show: the pick card says why alerts stopped, in its note line.
      const pick = page.getByTestId("watch-pick");
      await expect(pick.getByTestId("watch-note")).toHaveText(
        "Alerts stopped on this device: its notifications were switched off or expired, so the watch and its alerts were deleted. You can start watching again any time.",
      );
      await expect(pick).not.toContainText(/404|not_found|error/i);
      expect(await storedWatchIds(page)).toEqual([]);
      await expectNoSeriousA11y(page);
      expect(errors).toEqual([]);
    });

    test("the push service says the subscription is gone (test alert, 404): the device forgets the watch and can start again", async ({
      page,
      errors,
    }) => {
      await mockWallet(page, TEST_WALLET, walletReport());
      const api = await mockWatchApi(page, {
        config: watchConfig(),
        watches: [watchState()],
        goneOnTest: true,
        create: createdFrom("testwatch-0000000000000002"),
      });
      await fakePush(page, { installed: true, permission: "granted" });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto("/watch");
      await expect(page.getByTestId("watch-status")).toHaveText("On · we check every 5 minutes");
      await page.getByRole("button", { name: "Send a test alert" }).click();
      const note = page.getByTestId("watch-note");
      await expect(note).toHaveText(
        "Alerts stopped on this device: its notifications were switched off or expired, so the watch and its alerts were deleted. You can start watching again any time.",
      );
      expect(await storedWatchIds(page)).toEqual([]);
      // The wallet stays on screen, not watched, with the button to start again.
      await expect(page.getByTestId("watch-card")).toContainText(`Watch ${short}`);
      await expect(page.getByTestId("alert-row")).toHaveCount(0);
      await page.getByRole("button", { name: "Turn on alerts" }).click();
      await expect(page.getByTestId("watch-status")).toHaveText("On · we check every 5 minutes");
      await expect(note).toContainText("Alerts are on for this wallet.");
      expect(await storedWatchIds(page)).toEqual(["testwatch-0000000000000002"]);
      expect(api.calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual([
        `/api/watch/${TEST_WATCH_ID}/test`,
        "/api/watch",
      ]);
      expect(errors).toEqual([]);
    });

    test("the push service did not take the test alert (503 push with a wait): it says when to try again", async ({
      page,
    }) => {
      await mockWallet(page, TEST_WALLET, walletReport());
      await mockWatchApi(page, {
        config: watchConfig(),
        watches: [watchState()],
        fail: {
          test: {
            status: 503,
            body: {
              error: {
                code: "service_unavailable",
                feature: "push",
                message: "The push service did not take the test alert.",
                retryAfterSec: 60,
              },
            },
          },
        },
      });
      await fakePush(page, { installed: true, permission: "granted" });
      await storeWatchIds(page, [TEST_WATCH_ID]);
      await page.goto("/watch");
      await page.getByRole("button", { name: "Send a test alert" }).click();
      await expect(page.getByTestId("watch-note")).toHaveText(
        "The push service did not take the test alert. Try again in a minute.",
      );
      expect(await storedWatchIds(page)).toEqual([TEST_WATCH_ID]);
    });
  });
});
