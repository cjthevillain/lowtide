/**
 * The Watch screen against the real Watch API, on the real production server (a second instance that `npm run e2e`
 * starts with a VAPID pair made in memory, a temporary data folder and the push test hook): turn on alerts, send a
 * test alert, pause, change the rules, stop watching; and a subscription the push service says is gone. After each
 * step the screen, the server's state and what the mock push service received are checked; each push is decrypted
 * with the browser keys made here and checked against the WatchPushPayload contract and its VAPID signature.
 *
 * Nothing reaches a real push service: in the browser, PushManager.subscribe/getSubscription and
 * PushSubscription.unsubscribe are stubbed (a fake subscription with these keys and an fcm.googleapis.com endpoint,
 * which the server's allowlist takes); on the server, every push goes to the local mock push service
 * (scripts/ci/push-sink.mjs). The server is offline (LOWTIDE_OFFLINE=1), so the watcher is off. Notification
 * permission is granted to the browser context; the real service worker (public/sw.js) registers. TEST DATA.
 */
import { randomUUID } from "node:crypto";
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { WATCH_PUSH_TITLE, WATCH_TEST_TEXT, WatchConfig, WatchPushPayload, WatchState } from "../../src/contracts";
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from "../fixtures";
import { browserKeys, decryptPush, vapidClaims, type BrowserKeys } from "../support/push-kit";
import { storedWatchIds } from "../support/watch-mock";

const WATCH_BASE = process.env.E2E_WATCH_BASE_URL;
const SINK = process.env.E2E_PUSH_SINK_URL;
const short = TEST_WALLET.slice(0, 4);

type Delivery = { endpoint: string; headers: Record<string, string>; body: string };

/** What the mock push service received for this device. */
async function deliveries(request: APIRequestContext, endpoint: string): Promise<Delivery[]> {
  const r = await request.get(`${SINK}/deliveries?endpoint=${encodeURIComponent(endpoint)}`);
  expect(r.status()).toBe(200);
  return (await r.json()) as Delivery[];
}

/** The watch as the server has it (null once it is gone), checked against the contract. */
async function serverWatch(request: APIRequestContext, id: string): Promise<WatchState | null> {
  const r = await request.get(`/api/watch/${id}`, { failOnStatusCode: false });
  if (r.status() === 404) return null;
  expect(r.status()).toBe(200);
  return WatchState.parse(await r.json());
}

/**
 * Stub the browser's push subscription: subscribe hands out a subscription with this endpoint and these keys, made
 * in memory by the test; nothing calls a push service. Counts in window.__e2ePush.
 */
async function stubPushManager(page: Page, endpoint: string, keys: BrowserKeys) {
  await page.addInitScript(
    ({ endpoint, p256dh, auth }) => {
      const counts = { subscribed: 0, unsubscribed: 0 };
      (window as unknown as { __e2ePush: typeof counts }).__e2ePush = counts;
      let current: unknown = null;
      const make = (applicationServerKey: ArrayBuffer | null) => ({
        endpoint,
        expirationTime: null,
        options: { userVisibleOnly: true, applicationServerKey },
        toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
        unsubscribe: async () => {
          counts.unsubscribed += 1;
          current = null;
          return true;
        },
      });
      PushManager.prototype.subscribe = async function (opts?: PushSubscriptionOptionsInit) {
        counts.subscribed += 1;
        const k = opts?.applicationServerKey;
        const key =
          !k || typeof k === "string"
            ? null
            : k instanceof ArrayBuffer
              ? k
              : (k.buffer.slice(k.byteOffset, k.byteOffset + k.byteLength) as ArrayBuffer);
        current = make(key);
        return current as PushSubscription;
      };
      PushManager.prototype.getSubscription = async function () {
        return current as PushSubscription | null;
      };
      PushManager.prototype.permissionState = async function () {
        return "granted";
      };
      PushSubscription.prototype.unsubscribe = async function () {
        return true;
      };
      // Headless Chromium reports Notification.permission as "denied" even when the context grants notifications
      // (navigator.permissions.query and Notification.requestPermission both say "granted"), so the page reads the
      // context's grant from the Permissions API instead.
      let perm: NotificationPermission | null = null;
      void navigator.permissions
        .query({ name: "notifications" })
        .then((s) => (perm = s.state === "prompt" ? "default" : s.state));
      const real = Object.getOwnPropertyDescriptor(Notification, "permission");
      Object.defineProperty(Notification, "permission", {
        configurable: true,
        get: () => perm ?? (real?.get?.call(Notification) as NotificationPermission),
      });
    },
    { endpoint, p256dh: keys.p256dh, auth: keys.authB64 },
  );
}

const pushCounts = (page: Page) =>
  page.evaluate(() => (window as unknown as { __e2ePush: { subscribed: number; unsubscribed: number } }).__e2ePush);

/** Tap a control in the middle of the screen. */
async function tap(l: Locator) {
  await l.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await l.click();
}

/** Open the wallet (offline: its sources are down), then Watch, and turn on alerts. Returns the new watchId. */
async function turnOn(page: Page, request: APIRequestContext, endpoint: string): Promise<string> {
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(page.getByTestId("empty-state")).toBeVisible();
  await page.getByRole("link", { name: "Watch", exact: true }).locator("visible=true").first().click();
  await expect(page.getByTestId("watch-card")).toContainText(`Watch ${short}`);
  await page.getByRole("button", { name: "Turn on alerts" }).click();
  await expect(page.getByTestId("watch-status")).toHaveText("On · we check every 5 minutes");
  await expect(page.getByTestId("watch-note")).toContainText("Alerts are on for this wallet.");
  const ids = await storedWatchIds(page);
  expect(ids).toHaveLength(1);
  const w = await serverWatch(request, ids[0]!);
  expect(w).toMatchObject({
    subscription: {
      address: TEST_WALLET,
      enabled: true,
      push: "on",
      rules: { noBuyers: true, poolDropsByHalf: true, tokensLeave: true, pctRealBelow: null, quietHours: null },
    },
    alerts: [],
    lastCheckedAt: null,
  });
  expect(await pushCounts(page)).toEqual({ subscribed: 1, unsubscribed: 0 });
  expect(await deliveries(request, endpoint)).toEqual([]);
  return ids[0]!;
}

test.describe("Watch against the real API (mock push service)", () => {
  test.skip(!WATCH_BASE || !SINK, "needs the Watch server and the mock push service that npm run e2e starts");
  // One browser is enough, and the phone project is an iPhone, where alerts need Lowtide on the Home Screen.
  test.skip(({ isMobile }) => isMobile, "desktop browser only");
  test.use({ baseURL: WATCH_BASE, serviceWorkers: "allow", permissions: ["notifications"] });

  let config: WatchConfig;
  test.beforeEach(async ({ request }) => {
    const r = await request.get("/api/watch/config");
    config = WatchConfig.parse(await r.json());
    expect(config).toMatchObject({ push: "ready", checkEveryMinutes: 5 });
  });

  test("turn on alerts, send a test alert, pause, change the rules, stop watching", async ({
    page,
    request,
    errors,
  }) => {
    const keys = browserKeys();
    const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${randomUUID()}`;
    await stubPushManager(page, endpoint, keys);
    const id = await turnOn(page, request, endpoint);
    const note = page.getByTestId("watch-note");
    const status = page.getByTestId("watch-status");

    // A test alert: 202 with the watch; exactly one push, to this device, that decrypts to the test text.
    await page.getByRole("button", { name: "Send a test alert" }).click();
    await expect(note).toContainText("Test alert sent.");
    const sent = await deliveries(request, endpoint);
    expect(sent).toHaveLength(1);
    const d = sent[0]!;
    const payload = WatchPushPayload.parse(decryptPush(Buffer.from(d.body, "base64"), keys.ua, keys.auth));
    expect(payload).toEqual({
      title: WATCH_PUSH_TITLE,
      body: WATCH_TEST_TEXT,
      url: "/watch",
      tag: expect.stringMatching(/^test_/),
    });
    const claims = vapidClaims(d.headers.authorization, endpoint, config.vapidPublicKey!);
    expect(claims).toMatchObject({ aud: "https://fcm.googleapis.com", sub: "https://lowtide.test/e2e" });
    expect(d.headers["content-encoding"]).toBe("aes128gcm");
    expect(d.headers.ttl).toBe("300");
    expect(await serverWatch(request, id)).toMatchObject({ subscription: { enabled: true }, alerts: [] });
    // A second one within the minute is refused by the server, and nothing more is sent.
    await page.getByRole("button", { name: "Send a test alert" }).click();
    await expect(note).toHaveText("One test alert a minute. Try again shortly.");
    expect(await deliveries(request, endpoint)).toHaveLength(1);

    // Pause.
    await tap(page.getByRole("switch", { name: "Alerts for this wallet" }));
    await expect(status).toHaveText("Paused");
    await expect(note).toHaveText("Alerts are paused. Your rules stay as they are.");
    expect(await serverWatch(request, id)).toMatchObject({ subscription: { enabled: false } });
    await expect(page.getByRole("button", { name: "Send a test alert" })).toBeDisabled();

    // Change the rules (saved once the edits settle).
    const rules = page.getByTestId("rules");
    await tap(rules.getByRole("switch", { name: "Pool drops by half" }));
    await tap(rules.getByRole("switch", { name: "Tokens leave this wallet" }));
    await tap(rules.getByRole("switch", { name: "My % real falls below a line" }));
    await rules.getByLabel("Alert below").selectOption("50");
    await expect
      .poll(async () => (await serverWatch(request, id))?.subscription.rules)
      .toEqual({ noBuyers: true, poolDropsByHalf: false, tokensLeave: false, pctRealBelow: 50, quietHours: null });
    await expect(note).toHaveText("Rules saved.");
    expect(await serverWatch(request, id)).toMatchObject({ subscription: { enabled: false } });
    await expectNoSeriousA11y(page);

    // Stop watching: the watch is gone on the server, the id and the push subscription on the device.
    await page.getByRole("button", { name: "Stop watching" }).click();
    await page.getByRole("button", { name: "Delete the watch" }).click();
    await expect(note).toHaveText("Stopped watching. The watch and its alerts are deleted.");
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toBeVisible();
    expect(await serverWatch(request, id)).toBeNull();
    expect(await storedWatchIds(page)).toEqual([]);
    await expect.poll(async () => (await pushCounts(page)).unsubscribed).toBe(1);
    // Exactly the one test push, the whole way through.
    expect(await deliveries(request, endpoint)).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("the push service says the subscription is gone: the server deletes the watch, the device forgets it and says so", async ({
    page,
    request,
    errors,
  }) => {
    const keys = browserKeys();
    const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${randomUUID()}`;
    await stubPushManager(page, endpoint, keys);
    const id = await turnOn(page, request, endpoint);
    // From now on the mock push service answers 410 Gone for this device.
    expect((await request.post(`${SINK}/status`, { data: { endpoint, status: 410 } })).status()).toBe(204);

    await page.getByRole("button", { name: "Send a test alert" }).click();
    await expect(page.getByTestId("watch-note")).toHaveText(
      "Alerts stopped on this device: its notifications were switched off or expired, so the watch and its alerts were deleted. You can start watching again any time.",
    );
    await expect(page.getByTestId("watch-card")).toContainText(`Watch ${short}`);
    await expect(page.getByRole("button", { name: "Turn on alerts" })).toBeVisible();
    expect(await serverWatch(request, id)).toBeNull();
    expect(await storedWatchIds(page)).toEqual([]);
    await expect.poll(async () => (await pushCounts(page)).unsubscribed).toBe(1);
    // The one push the server tried (the mock answered 410): still a valid, signed push for this device.
    const sent = await deliveries(request, endpoint);
    expect(sent).toHaveLength(1);
    expect(WatchPushPayload.parse(decryptPush(Buffer.from(sent[0]!.body, "base64"), keys.ua, keys.auth)).body).toBe(
      WATCH_TEST_TEXT,
    );
    vapidClaims(sent[0]!.headers.authorization, endpoint, config.vapidPublicKey!);

    // A fresh tab: nothing stored, so nothing is asked of the server about the old watch.
    await page.goto("/watch");
    await expect(page.getByTestId("watch-pick")).toContainText("Pick a wallet to watch");
    expect(errors).toEqual([]);
  });
});
