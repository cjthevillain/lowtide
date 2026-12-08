/**
 * Phones: at the bottom of the wallet page and the token page, the last thing on the page clears the fixed tab bar.
 * Measured at 390 x 844 on both example baskets and the test wallet. Every /api answer is a route mock with TEST DATA
 * (app-data.ts, messy-data.ts). The messy token pages put a recorded messy row on a recorded token page's shape
 * (curve, tiles): test data for the layout, not market data.
 *
 * Chromium reports no safe area, so the inset is 0 here. The page's clearance adds the inset in full, and the tab bar
 * moves up by at most the inset, so the room measured here is the least there is on a device with one.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, scrollToY, settled, stableLayout, test } from "../fixtures";
import { exampleReport, tokenDetail, walletReport } from "../support/app-data";
import { mockToken, mockWallet } from "../support/app-mock";
import { messyLive } from "../support/messy-data";
import type { TokenDetail, WalletReport } from "../../src/contracts";

test.skip(({ isMobile }) => !isMobile, "the tab bar is the phone's");

const SIMPLE = "example-basket";
const MESSY = "example-messy";

/** The lowest bottom edge of anything drawn in the page's flow, against the tab bar's top, at the foot of the page. */
async function footRoom(page: Page): Promise<{ lowest: number; bar: number; label: string }> {
  await settled(page);
  // At the foot, once nothing moves: the page's height and every box the same for a few frames.
  await scrollToY(page, "end");
  await stableLayout(page);
  await settled(page);
  return page.evaluate(() => {
    const bar = document.querySelector('nav[aria-label="Tabs"]')!.getBoundingClientRect().top;
    let lowest = 0;
    let label = "";
    // Every drawn box with nothing drawn inside it (text, an icon, a bar, a skeleton): the page's content, leaf by leaf.
    for (const el of document.querySelectorAll<Element>(".app-page *")) {
      if (el.children.length && el.tagName.toLowerCase() !== "svg") continue;
      if (el.closest("svg") && el.tagName.toLowerCase() !== "svg") continue;
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || s.display === "none" || el.closest('[role="dialog"]')) continue;
      const r = el.getBoundingClientRect();
      // Screen-reader-only text is a 1 px box; it draws nothing.
      if (r.width <= 1 || r.height <= 1) continue;
      if (r.bottom > lowest) {
        lowest = r.bottom;
        const id = el.getAttribute("data-testid");
        label = `${el.tagName.toLowerCase()}${id ? `[${id}]` : ""} ${(el.textContent ?? "").trim().slice(0, 40)}`;
      }
    }
    return { lowest, bar, label };
  });
}

/** A messy row on the simple DELIA page's shape (test data, for the layout only). */
function messyDetail(r: WalletReport, symbol: string): TokenDetail {
  const base = tokenDetail(exampleReport(), "DELIA");
  const h = r.holdings.find((x) => x.token.symbol === symbol)!;
  return {
    ...base,
    snapshotId: r.snapshotId,
    snapshotAt: r.snapshotAt,
    address: r.address,
    example: r.example,
    token: h.token,
    holding: { ...h, snapshotId: r.snapshotId },
    price: { usd: h.priceUsd, change24hPct: h.change24hPct },
    curve: "snapshotId" in base.curve ? { ...base.curve, snapshotId: r.snapshotId } : base.curve,
    reasons: h.reasons,
    freshness: r.freshness,
  };
}

const cases: { name: string; address: string; report: () => WalletReport; tokens: string[] }[] = [
  { name: "the simple basket", address: SIMPLE, report: () => exampleReport(), tokens: ["DELIA", "TED"] },
  { name: "the messy basket", address: MESSY, report: () => messyLive(), tokens: ["PEPE", "DEV"] },
  { name: "the test wallet", address: TEST_WALLET, report: () => walletReport(), tokens: ["DELIA", "TED"] },
];

for (const c of cases) {
  test(`${c.name}: the wallet page and its token pages end above the tab bar`, async ({ page }) => {
    const r = c.report();
    await mockWallet(page, c.address, r);
    await page.goto(`/w/${c.address}`);
    await expect(page.getByTestId("holding-row").locator("visible=true").first()).toBeVisible();
    const w = await footRoom(page);
    expect(w.lowest, `wallet page: ${w.label}`).toBeLessThanOrEqual(w.bar);
    for (const symbol of c.tokens) {
      const mint = r.holdings.find((h) => h.token.symbol === symbol)!.token.mint;
      await mockToken(page, mint, c.address === MESSY ? messyDetail(r, symbol) : tokenDetail(r, symbol));
      await page.goto(`/w/${c.address}/t/${mint}`);
      await expect(page.getByTestId("token-hero").locator("visible=true").first()).toBeVisible();
      const t = await footRoom(page);
      expect(t.lowest, `${symbol} page: ${t.label}`).toBeLessThanOrEqual(t.bar);
    }
  });
}
