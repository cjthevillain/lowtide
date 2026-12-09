/**
 * Check and Watch between 768 and 1279 px, and Watch's alert rows on a phone:
 * - Check from 1024 px gives the result half the row (not 240 px), and its table headers sit on their values' edges.
 * - Check below 1024 px puts the delta under the number, not across the row from it.
 * - Watch below 1280 px is one column (at most 640 px), the watched address stays on one line, and the sidebar shows
 *   the watched wallet.
 * - Watch on a phone always puts an alert's pill under its title.
 * TEST DATA (mocked API answers).
 */
import type { Locator } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { TEST_WATCH_ID, roundTrip, tokenInfo, walletReport, watchConfig, watchState } from "../support/app-data";
import { mockCheck, mockTokenInfo, mockWallet } from "../support/app-mock";
import { fakePush, mockWatchApi, storeWatchIds } from "../support/watch-mock";

const box = async (l: Locator) => (await l.boundingBox())!;

/** Where a cell's text starts and ends (inside its padding). */
const textEdges = (cell: Locator) =>
  cell.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      left: Math.round(r.left + parseFloat(cs.paddingLeft)),
      right: Math.round(r.right - parseFloat(cs.paddingRight)),
    };
  });

test.describe("Check between 768 and 1279 px (test data)", () => {
  test.skip(({ isMobile }) => isMobile, "desktop widths");

  test("the result takes half the row at 1024, headers on their values' edges; the delta goes under the number at 768", async ({
    page,
  }) => {
    const info = tokenInfo("DELIA");
    await mockTokenInfo(page, info.token.mint, info);
    await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/check?mint=${info.token.mint}&usd=100`);
    const result = page.getByTestId("round-trip");
    const table = result.getByTestId("round-trip-table");
    await expect(table).toBeVisible();
    // Half the row: the result card is about 348 px, its text about 300 (it was 240 px of card).
    expect((await box(result)).width, "1024 px: the result column").toBeGreaterThanOrEqual(296);
    const head = table.locator("thead th");
    const first = table.locator("tbody tr").first();
    expect((await textEdges(head.first())).left, "Put in over its amounts").toBe(
      (await textEdges(first.locator("th"))).left,
    );
    expect((await textEdges(head.last())).right, "Comes back over its shares").toBe(
      (await textEdges(first.locator("td").last())).right,
    );

    await page.setViewportSize({ width: 768, height: 900 });
    const hero = await box(result.getByTestId("hero-value"));
    const delta = await box(result.getByTestId("comes-back"));
    expect(delta.y, "768 px: the delta under the number").toBeGreaterThanOrEqual(hero.y + hero.height - 1);
    expect(Math.round(delta.x), "768 px: on the number's left edge").toBe(Math.round(hero.x));
  });
});

test.describe("Watch (test data)", () => {
  test.use({ timezoneId: "Asia/Tokyo" });

  test("one column below 1280 px with the address on one line; on a phone each alert's pill sits under its title", async ({
    page,
    isMobile,
  }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await mockWatchApi(page, { config: watchConfig(), watches: [watchState()] });
    await fakePush(page, { installed: true, permission: "granted" });
    await storeWatchIds(page, [TEST_WATCH_ID]);
    if (!isMobile) await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto("/watch");
    const card = page.getByTestId("watch-card");
    await expect(card).toContainText("Watching");
    const heading = card.locator("#watching-h");
    // One line: as tall as one line of its text.
    const lh = await heading.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
    expect((await box(heading)).height, "the address stays on one line").toBeLessThanOrEqual(lh + 1);

    if (isMobile) {
      const rows = page.getByTestId("alert-row");
      await expect(rows.first()).toBeVisible();
      for (const row of await rows.all()) {
        const title = await box(row.locator("span.truncate").first());
        const pill = await box(row.locator("span.truncate + *").first());
        expect(pill.y, "the pill under the title").toBeGreaterThanOrEqual(title.y + title.height - 1);
        expect(Math.round(pill.x), "on the title's left edge").toBe(Math.round(title.x));
      }
      return;
    }

    // The sidebar shows the watched wallet's switcher, as the phone header does, not "Check a wallet".
    const sidebar = page.getByRole("complementary", { name: "Sidebar" });
    await expect(sidebar).toContainText(TEST_WALLET.slice(0, 4));
    await expect(sidebar.getByRole("button", { name: "Check a wallet" })).toHaveCount(0);

    const rules = page.getByTestId("rules");
    const c = await box(card);
    expect(c.width, "1024 px: at most 640 px wide").toBeLessThanOrEqual(640);
    expect((await box(rules)).x, "1024 px: the rules under the cards, not beside them").toBe(c.x);
    await page.setViewportSize({ width: 1280, height: 900 });
    expect((await box(rules)).x, "1280 px: the rules beside the cards").toBeGreaterThan(c.x + 400);
  });
});
