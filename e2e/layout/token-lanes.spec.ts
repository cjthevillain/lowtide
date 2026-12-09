/**
 * The token view's stacked cards share one text lane: the chart, receipt, tiles, pool activity and "What we see" each
 * start their text 20 px inside the card, and the "What we see" heading starts where the hero's text does. The chart's
 * end dot keeps 8 px clear of the % labels. Measured in the panel (1440), the one column (1024) and on a phone (390).
 * TEST DATA (mocked API answers).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { mockToken, mockWallet } from "../support/app-mock";
import { exampleReport, tokenDetail, walletReport } from "../support/app-data";

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

/** How far each card's first text sits inside its card, and the heading and hero lanes. */
function lanes(page: Page) {
  return page.evaluate(() => {
    const shown = (sel: string) =>
      [...document.querySelectorAll(sel)].find((e) => (e as HTMLElement).offsetParent !== null) ?? null;
    const inset = (card: string, text: string) => {
      const c = shown(card);
      const t = c?.querySelector(text);
      return c && t ? Math.round(t.getBoundingClientRect().left - c.getBoundingClientRect().left) : null;
    };
    const view = shown('[data-testid="token-view"]')!;
    const hero = view.querySelector('[data-testid="token-hero"]')!;
    const heading = view.querySelector("#wws-h")!;
    const chart = view.querySelector('[data-testid="exit-chart"] svg')!;
    const dot = [...chart.querySelectorAll("circle")].at(-1)!.getBoundingClientRect();
    const labels = [...chart.querySelectorAll("text")].filter((t) => /%$/.test(t.textContent ?? ""));
    return {
      chart: inset('[data-testid="exit-chart"]', "h2"),
      receipt: inset('[data-testid="receipt"]', "h2"),
      tile: inset('[data-testid="tiles"] > div', "dt"),
      pool: inset('[data-testid="pool-activity"]', "h2"),
      see: inset('[data-testid="what-we-see"]', "li > span"),
      headingVsHero: Math.round(heading.getBoundingClientRect().left - hero.getBoundingClientRect().left),
      dotToLabel: Math.round(Math.min(...labels.map((l) => l.getBoundingClientRect().left)) - dot.right),
      topLabel: labels[0]?.textContent ?? null,
      // Each "What we see" dot on the middle of its words' first line (20 px lines).
      dotsOnFirstLine: [...view.querySelectorAll('[data-testid="what-we-see"] li')].every((li) => {
        const [dot, words] = [...li.querySelectorAll("span > span")] as HTMLElement[];
        const d = dot!.getBoundingClientRect();
        return Math.abs(d.top + d.height / 2 - words!.getBoundingClientRect().top - 10) <= 1;
      }),
    };
  });
}

test("the token view's cards share one 20 px text lane, and the chart's end dot stays clear of its labels (test data)", async ({
  page,
  isMobile,
}) => {
  const r = walletReport();
  const mint = mintOf("DELIA");
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, mint, tokenDetail(r, "DELIA"));
  for (const width of isMobile ? [390] : [1440, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
    await expect(page.getByTestId("exit-chart").locator("visible=true").locator("svg text").first()).toBeVisible();
    const out = await lanes(page);
    for (const card of ["chart", "receipt", "tile", "pool", "see"] as const) {
      // Pool activity sits under the holdings list in the panel layout, so it is not in the token view there.
      if (out[card] === null && card === "pool") continue;
      expect(out[card], `${width} px: ${card} text 20 px inside its card`).toBe(20);
    }
    expect(out.headingVsHero, `${width} px: "What we see" starts on the hero's lane`).toBe(0);
    expect(out.dotToLabel, `${width} px: the end dot keeps 8 px from the % labels`).toBeGreaterThanOrEqual(8);
    expect(out.topLabel, `${width} px: the % axis tops out at 100%`).toBe("100%");
    expect(out.dotsOnFirstLine, `${width} px: dots on their first line`).toBe(true);
  }
});

test("the token skeleton starts on the hero's lane, in the panel and on a phone (test data)", async ({
  page,
  isMobile,
}) => {
  const r = walletReport();
  const mint = mintOf("DELIA");
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, mint, tokenDetail(r, "DELIA"));
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 900 });
  await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
  const hero = page.getByTestId("token-hero").locator("visible=true").first();
  await expect(hero).toBeVisible();
  const loaded = await hero.evaluate(
    (el) => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft),
  );
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, mint, "hang");
  await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
  const block = page.getByTestId("token-loading").locator("visible=true").first().locator(".lt-skeleton").first();
  await expect(block).toBeVisible();
  expect(Math.round((await block.boundingBox())!.x)).toBe(Math.round(loaded));
});

test("a long token name gets the room: the ticker takes at most 35%, and the panel gives the name two lines (test data)", async ({
  page,
  isMobile,
}) => {
  const r = walletReport();
  const mint = mintOf("INFINITE");
  const long = "Department of Extremely Long Token Names Official Wrapped";
  for (const h of r.holdings) if (h.token.mint === mint) h.token.name = long;
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, mint, tokenDetail(r, "INFINITE"));
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 900 });
  await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
  const h1 = page
    .getByRole("heading", { level: 1, name: new RegExp(long) })
    .locator("visible=true")
    .first();
  await expect(h1).toBeVisible();
  const out = await h1.evaluate((el) => {
    const [name, ticker] = [...el.children] as HTMLElement[];
    return {
      h1: el.getBoundingClientRect().width,
      name: name!.getBoundingClientRect(),
      ticker: ticker!.getBoundingClientRect().width,
      line: parseFloat(getComputedStyle(name!).lineHeight),
    };
  });
  expect(out.ticker, "the ticker takes at most 35%").toBeLessThanOrEqual(out.h1 * 0.35 + 1);
  expect(out.name.width, "the name takes the rest").toBeGreaterThanOrEqual(out.h1 * 0.55);
  if (!isMobile) expect(Math.round(out.name.height), "two lines in the panel").toBe(Math.round(out.line * 2));
});
