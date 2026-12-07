/**
 * Server-rendered app pages are laid out by CSS, so a desktop visitor's first paint is already the desktop page: the
 * page does not paint the phone layout and swap after the scripts run. Measured at 1440 px on Check (its starting
 * screen and a result opened by URL) and on a token page: the layout shift score while it loads and fills in, and where
 * the page's parts sit in the server's HTML (no JavaScript) against where they sit once the page is running.
 * TEST DATA (mocked API answers).
 */
import type { Browser, Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "./fixtures";
import { exampleReport, marketLists, roundTrip, tokenDetail, tokenInfo, walletReport } from "./app-data";
import { mockCheck, mockMarketLists, mockToken, mockTokenInfo, mockWallet } from "./app-mock";
import { MINT_LINE } from "../src/engine/token-checks";
import type { TokenInfo } from "../src/contracts";

test.skip(({ isMobile }) => isMobile, "desktop width");

/** The most a page may shift while it loads (Lighthouse's "good" is 0.1; these pages hold far tighter). */
const MAX_CLS = 0.02;
const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;

/**
 * DELIA's token info with one thing standing out, its mint still on (TEST DATA). The verdict's loading card is drawn
 * for the usual case, one line or more, so the round trip under it holds still for that case.
 */
function withOneLine(info: TokenInfo): TokenInfo {
  const at = info.freshness.solana_rpc.fetchedAt ?? info.at;
  return {
    ...info,
    reasons: [{ code: "mint_authority", tone: "warn", text: MINT_LINE, source: "solana_rpc", at }],
    verdict: {
      checks: info.verdict!.checks.map((c) =>
        c.id === "authorities" ? { ...c, value: "Mint still on", standsOut: true } : c,
      ),
      standsOut: 1,
    },
  };
}

/** Sum every layout shift the page reports from its first paint (none of them follow a tap or a key). */
async function trackShifts(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number };
    w.__cls = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
        if (!e.hadRecentInput) w.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  return () => page.evaluate(() => (window as unknown as { __cls: number }).__cls);
}

/** Where each part sits: its box, rounded to the pixel, or null when it is not shown. */
function boxesOf(page: Page, selectors: string[]) {
  return page.evaluate(
    (sels) =>
      sels.map((sel) => {
        const el = [...document.querySelectorAll(sel)].find((e) => (e as HTMLElement).offsetParent !== null);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) };
      }),
    selectors,
  );
}

/** The same parts in the server's HTML, read with JavaScript off. */
async function serverBoxes(browser: Browser, baseURL: string, path: string, selectors: string[]) {
  const ctx = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 }, baseURL });
  const page = await ctx.newPage();
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => route.abort());
  await page.goto(path);
  const boxes = await boxesOf(page, selectors);
  await ctx.close();
  return boxes;
}

const CASES = [
  {
    name: "Check, starting screen",
    path: "/check",
    parts: [
      "h1",
      '[data-testid="ask-card"]',
      '[data-testid="market-card-trending"]',
      '[data-testid="market-card-new"]',
    ],
    ready: (page: Page) => expect(page.getByTestId("market-trending")).toBeVisible(),
    mock: async (page: Page) => {
      await mockMarketLists(page, marketLists());
    },
  },
  {
    name: "Check, a result opened by its link",
    path: `/check?mint=${DELIA}&usd=500`,
    parts: ["h1", 'section[aria-label="Amount"]', 'section[aria-label="Round trip"]'],
    ready: (page: Page) => expect(page.getByTestId("round-trip")).toBeVisible(),
    mock: async (page: Page) => {
      await mockTokenInfo(page, DELIA, withOneLine(tokenInfo("DELIA")));
      await mockCheck(page, roundTrip(500));
    },
  },
  {
    name: "a token page",
    path: `/w/${TEST_WALLET}/t/${DELIA}`,
    parts: ["main header", '[aria-label="Token"]'],
    ready: (page: Page) => expect(page.getByTestId("exit-chart")).toBeVisible(),
    mock: async (page: Page) => {
      const r = walletReport();
      await mockWallet(page, TEST_WALLET, r);
      await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
    },
  },
];

for (const c of CASES) {
  test(`${c.name} at 1440: the server's page is the desktop page, and it shifts at most ${MAX_CLS}`, async ({
    page,
    browser,
    baseURL,
    errors,
  }) => {
    await c.mock(page);
    const shifts = await trackShifts(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(c.path);
    await c.ready(page);
    await page.waitForLoadState("networkidle");
    const cls = await shifts();
    test.info().annotations.push({ type: "CLS at 1440", description: cls.toFixed(4) });
    console.log(`CLS at 1440, ${c.name}: ${cls.toFixed(4)}`);
    expect(cls).toBeLessThanOrEqual(MAX_CLS);

    // Each part sits where the server's HTML put it: no phone layout first, no swap once the scripts run. Heights may
    // grow as data fills in; the left edge, the top and the width stay.
    const before = await serverBoxes(browser, baseURL!, c.path, c.parts);
    const after = await boxesOf(page, c.parts);
    for (const [i, sel] of c.parts.entries()) {
      expect(before[i], `${sel} is in the server's page`).not.toBeNull();
      expect(after[i], `${sel} stays where the server put it`).toEqual(before[i]);
    }
    expect(errors).toEqual([]);
  });
}

for (const path of [`/check?mint=${DELIA}`, `/check?mint=${DELIA}&usd=500`]) {
  test(`${path.includes("usd") ? "a Check result" : "Check"} opened by its link at 390 shifts at most ${MAX_CLS}: the credit waits for the content`, async ({
    page,
    errors,
  }) => {
    await mockTokenInfo(page, DELIA, withOneLine(tokenInfo("DELIA")));
    await mockCheck(page, roundTrip(500));
    const shifts = await trackShifts(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(path);
    await expect(page.getByTestId(path.includes("usd") ? "round-trip" : "token-info")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const cls = await shifts();
    console.log(`CLS at 390, ${path}: ${cls.toFixed(4)}`);
    expect(cls).toBeLessThanOrEqual(MAX_CLS);
    await expect(page.locator("footer").getByText("CoinGecko", { exact: false }).first()).toBeAttached();
    expect(errors).toEqual([]);
  });
}
