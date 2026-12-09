/**
 * On a phone the wallet hero's status line ends on the hero's right lane in every state: "Live · updated ⓘ" (its info
 * icon), "Updated … Refresh" (the Refresh word) and the "Checking sell quotes" progress. TEST DATA (mocked API answers).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { partialReport, walletReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";

test.skip(({ isMobile }) => !isMobile, "phone sizes");

/** How far the last thing drawn in the status line ends from the hero's right lane (0 = on it). */
function endGap(page: Page) {
  return page.evaluate(() => {
    const shown = (sel: string) =>
      [...document.querySelectorAll(sel)].find((e) => (e as HTMLElement).offsetParent !== null) ?? null;
    const status = (shown('[data-testid="freshness"]') ?? shown('[data-testid="progress"]'))!;
    const row = status.parentElement!;
    const cs = getComputedStyle(row);
    const lane = row.getBoundingClientRect().right - parseFloat(cs.paddingRight);
    // The last glyph: an icon, or the end of a text (not a button's padded box, which reaches past the lane on purpose).
    const texts: DOMRect[] = [];
    const walk = document.createTreeWalker(status, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const range = document.createRange();
      range.selectNodeContents(n);
      texts.push(...range.getClientRects());
    }
    const rects = [...texts, ...[...status.querySelectorAll("svg")].map((s) => s.getBoundingClientRect())];
    return Math.round(lane - Math.max(...rects.map((r) => r.right)));
  });
}

for (const [name, report] of [
  ["live", () => walletReport()],
  ["an old report with Refresh", () => walletReport(60 * 60)],
  ["still checking", () => partialReport(2)],
] as const) {
  test(`${name}: the status line ends on the hero's lane (test data)`, async ({ page }) => {
    await mockWallet(page, TEST_WALLET, report());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(
      page.locator('[data-testid="freshness"], [data-testid="progress"]').locator("visible=true").first(),
    ).toBeVisible();
    expect(Math.abs(await endGap(page))).toBeLessThanOrEqual(1);
  });
}
