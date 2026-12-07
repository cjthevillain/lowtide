/**
 * The tab says the answer: the wallet page's title goes from the route's own to "Checking… · …" while quotes come in
 * to "75% real · …", the token page's to "DELIA · 93% real · Lowtide"; "Not available" keeps the route's title. The
 * SVG favicon's water rises to the same level, and the route's title and the plain favicon come back when the page
 * goes. Every /api answer is a route mock with TEST DATA (app-data.ts, sell-slider-data.ts).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "./fixtures";
import { emptyReport, partialReport, walletReport } from "./app-data";
import { mockToken, mockWallet, mockWalletSequence } from "./app-mock";
import { slider } from "./sell-slider-data";
import { sharePctLabel, sharePctOf, shareSymbol, type PctRealOrUnknown } from "../src/contracts/client";
import { shortAddress } from "../src/lib/format";

const PLAIN = "/brand/favicon.svg?v=2";
const WALLET = `Wallet ${shortAddress(TEST_WALLET)} · Lowtide`;
const icon = (page: Page) => page.locator('link[rel="icon"][type="image/svg+xml"]');
const label = (p: PctRealOrUnknown) =>
  p.value === null ? "" : sharePctLabel({ pct: sharePctOf(p.value, p.priceLag), about: p.priceLag });

/** Every title the tab shows, from the first one. */
async function recordTitles(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __titles: string[] };
    w.__titles = [];
    const note = () => {
      if (document.title && w.__titles.at(-1) !== document.title) w.__titles.push(document.title);
    };
    new MutationObserver(note).observe(document, { subtree: true, childList: true, characterData: true });
  });
  return () => page.evaluate(() => (window as unknown as { __titles: string[] }).__titles);
}

test.describe("the tab says the answer", () => {
  test("wallet: the route's title, Checking… while quotes come in, then % real; the favicon fills and comes back", async ({
    page,
    errors,
  }) => {
    const titles = await recordTitles(page);
    const done = walletReport();
    await mockWalletSequence(page, TEST_WALLET, [partialReport(2), done], 300);
    await page.goto(`/w/${TEST_WALLET}`);
    const answer = `${label(done.totals.pctReal)}% real · ${WALLET}`;
    await expect(page).toHaveTitle(answer);
    expect(await titles()).toEqual([WALLET, `Checking… · ${WALLET}`, answer]);
    await expect(icon(page)).toHaveAttribute("href", /^data:image\/svg\+xml,/);
    const svg = decodeURIComponent((await icon(page).getAttribute("href"))!.slice("data:image/svg+xml,".length));
    expect(svg).toContain('fill="#5FD3BD"');
    // Leaving the page puts the route's title and the plain favicon back.
    await page.getByRole("link", { name: "Check" }).locator("visible=true").first().click();
    await expect(page).toHaveURL(/\/check/);
    await expect(page).not.toHaveTitle(/real/);
    await expect(icon(page)).toHaveAttribute("href", PLAIN);
    expect(errors).toEqual([]);
  });

  test("token: SYMBOL · % real · Lowtide once its quote is in", async ({ page }) => {
    const data = slider();
    await mockWallet(page, TEST_WALLET, data.report);
    await mockToken(page, data.detail.token.mint, data.detail);
    await page.goto(`/w/${TEST_WALLET}/t/${data.detail.token.mint}`);
    const sym = shareSymbol(data.detail.token.symbol)!;
    expect(sym).toBeTruthy();
    await expect(page).toHaveTitle(`${sym} · ${label(data.detail.holding.pctReal)}% real · Lowtide`);
    await expect(icon(page)).toHaveAttribute("href", /^data:image\/svg\+xml,/);
  });

  test("Not available keeps the route's title and the plain favicon", async ({ page }) => {
    const r = emptyReport();
    expect(r.progress.complete).toBe(true);
    expect(r.totals.pctReal.value).toBeNull();
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByText("No tokens to price here")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveTitle(WALLET);
    await expect(icon(page)).toHaveAttribute("href", PLAIN);
  });
});
