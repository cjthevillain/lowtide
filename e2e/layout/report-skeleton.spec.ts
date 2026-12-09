/**
 * The wallet report's loading blocks take the size of what replaces them, so the report lands without anything moving:
 * the summary, "Where the gap comes from" and "What we see" keep their top and height, and the holdings start where
 * their block started. Measured on a phone (390), at 1024 and at 1440, for a wallet and for the example basket. The
 * answer is held until the loading blocks are measured. TEST DATA (mocked API answers).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, test } from "../fixtures";
import { exampleReport, walletReport } from "../support/app-data";

type Box = { y: number; h: number } | null;

/** Each block's top and height: the loading block (data-skel) or, once loaded, the block that replaced it. */
function blocks(page: Page) {
  return page.evaluate(() => {
    const box = (...sels: string[]) => {
      for (const sel of sels) {
        const el = [...document.querySelectorAll(sel)].find((e) => (e as HTMLElement).offsetParent !== null);
        if (el) {
          const r = el.getBoundingClientRect();
          return { y: Math.round(r.y + window.scrollY), h: Math.round(r.height) };
        }
      }
      return null;
    };
    return {
      summary: box('[data-testid="summary"]', '[data-skel="summary"]'),
      gap: box('[data-testid="gap-card"]', '[data-skel="gap"]'),
      see: box('[data-testid="what-we-see"]', '[data-skel="see"]'),
      holdings: box(
        '[data-testid="holdings-table"]',
        'section[aria-labelledby="holdings-h"]',
        '[data-skel="holdings"]',
      ),
    };
  });
}

const CASES = [
  { name: "a wallet", address: TEST_WALLET, report: walletReport },
  { name: "the example basket", address: "example-basket", report: exampleReport },
];

for (const c of CASES) {
  test(`${c.name}: the loading blocks hold the place and size of the report's blocks`, async ({
    page,
    isMobile,
    errors,
  }) => {
    const widths = isMobile ? [390] : [1440, 1024];
    for (const width of widths) {
      await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      const body = JSON.stringify(c.report());
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.route(new RegExp(`/api/wallet/${c.address}(\\?.*)?$`), async (route) => {
        await held;
        await route.fulfill({ status: 200, contentType: "application/json", body });
      });
      await page.goto(`/w/${c.address}`);
      await expect(page.getByTestId("report-loading")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const loading = await blocks(page);
      release();
      await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
      await settled(page);
      const loaded = await blocks(page);
      const near = (a: Box, b: Box, what: string, height = true) => {
        expect(a, `${what} has a loading block at ${width}`).not.toBeNull();
        expect(Math.abs(a!.y - b!.y), `${what}: same top at ${width} (${a!.y} → ${b!.y})`).toBeLessThanOrEqual(1);
        if (height)
          expect(Math.abs(a!.h - b!.h), `${what}: same height at ${width} (${a!.h} → ${b!.h})`).toBeLessThanOrEqual(1);
      };
      near(loading.summary, loaded.summary, "the summary");
      near(loading.gap, loaded.gap, "Where the gap comes from");
      near(loading.see, loaded.see, "What we see");
      near(loading.holdings, loaded.holdings, "the holdings", false);
    }
    expect(errors).toEqual([]);
  });
}

test("phones: the loading words are title-sized from 360 px, inside the summary's column, and a headline at 320", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phone widths");
  await page.route(new RegExp(`/api/wallet/${TEST_WALLET}(\\?.*)?$`), () => new Promise(() => {}));
  for (const width of [412, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/w/${TEST_WALLET}`);
    const words = page.getByTestId("report-loading-words");
    await expect(words).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const m = await words.evaluate((e) => {
      const col = e.parentElement!.parentElement!.getBoundingClientRect();
      return { size: getComputedStyle(e).fontSize, bottom: e.getBoundingClientRect().bottom, colBottom: col.bottom };
    });
    expect(m.size, `size at ${width}`).toBe(width >= 360 ? "28px" : "20px");
    expect(m.bottom, `the words stay inside the summary's column at ${width}`).toBeLessThanOrEqual(m.colBottom);
  }
});
