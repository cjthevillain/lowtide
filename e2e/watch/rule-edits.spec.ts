/**
 * Watch rule edits belong to the watch they were made on: picking another watch, or leaving the page, before the edit
 * has settled still saves it, onto that watch and no other. The Watch API is the contract-checked fake of
 * watch-mock.ts; both watches are TEST DATA on generated keys.
 */
import bs58 from "bs58";
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { TEST_WATCH_ID, walletReport, watchConfig, watchState } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import { fakePush, mockWatchApi, storeWatchIds } from "../support/watch-mock";
import { SAVE_AFTER_MS } from "../../src/components/app/watch/useRuleEdits";

const OTHER_WALLET = bs58.encode(new Uint8Array(32).fill(9));
const OTHER_WATCH_ID = "testwatch-0000000000000002";

/** Two watches on this device: the test wallet's (shown first) and another wallet's, with different rules. */
async function twoWatches(page: Page) {
  const first = watchState();
  const other = watchState({
    watchId: OTHER_WATCH_ID,
    alerts: [],
    subscription: {
      ...first.subscription,
      address: OTHER_WALLET,
      rules: { ...first.subscription.rules, poolDropsByHalf: false, pctRealBelow: 40 },
    },
  });
  await mockWallet(page, TEST_WALLET, walletReport());
  await mockWallet(page, OTHER_WALLET, { ...walletReport(), address: OTHER_WALLET });
  const api = await mockWatchApi(page, { config: watchConfig(), watches: [first, other] });
  await fakePush(page, { installed: true, permission: "granted" });
  await storeWatchIds(page, [TEST_WATCH_ID, OTHER_WATCH_ID]);
  // The page's own clock, so a test can run the save delay forward rather than wait it out. Time flows as usual.
  await page.clock.install();
  await page.goto("/watch");
  await expect(page.getByTestId("watch-status")).toHaveText("On · we check every 5 minutes");
  const patches = () => api.calls.filter((c) => c.method === "PATCH");
  return { first, patches, api };
}

/** Tap a control in the middle of the screen (the phone's tab bar covers the bottom edge). */
async function tap(l: Locator) {
  await l.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await l.click();
}

const dropSwitch = (page: Page) => page.getByTestId("rules").getByRole("switch", { name: "Pool drops by half" });

test.describe("watch rule edits", () => {
  test("picking another watch before an edit settles saves it onto the watch it was made on", async ({
    page,
    errors,
  }) => {
    const { first, patches, api } = await twoWatches(page);
    await expect(dropSwitch(page)).toBeChecked();
    await tap(dropSwitch(page));
    await tap(page.getByTestId("other-watches").getByRole("button", { name: new RegExp(OTHER_WALLET.slice(0, 4)) }));
    // The other watch shows its own rules at once, never the edit.
    await expect(dropSwitch(page)).not.toBeChecked();
    await expect.poll(() => patches().length).toBe(1);
    expect(patches()[0]).toEqual({
      method: "PATCH",
      path: `/api/watch/${TEST_WATCH_ID}`,
      body: { rules: { ...first.subscription.rules, poolDropsByHalf: false } },
    });
    // Nothing more is saved, onto either watch. Run the page's clock past the save delay, so a save still waiting goes
    // now, then ask the fake API once more: that request reaches it after any save sent before it.
    await page.clock.runFor(SAVE_AFTER_MS);
    await page.evaluate((id) => fetch(`/api/watch/${id}`).then((r) => r.status), OTHER_WATCH_ID);
    await expect.poll(() => api.calls.at(-1)).toMatchObject({ method: "GET", path: `/api/watch/${OTHER_WATCH_ID}` });
    expect(patches()).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("leaving the page before an edit settles still saves it", async ({ page, errors }) => {
    const { first, patches } = await twoWatches(page);
    await tap(dropSwitch(page));
    await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
    await expect(page).toHaveURL(/\/check/);
    await expect.poll(() => patches().length).toBe(1);
    expect(patches()[0]).toEqual({
      method: "PATCH",
      path: `/api/watch/${TEST_WATCH_ID}`,
      body: { rules: { ...first.subscription.rules, poolDropsByHalf: false } },
    });
    expect(errors).toEqual([]);
  });
});
