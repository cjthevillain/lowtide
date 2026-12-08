/**
 * The first seconds stay clean: the first-visit guide opens only once the tide reveal has settled and its numbers are
 * drawn (never a ring around an empty box), and the pages touched here never scroll sideways from 320 to 1920 px in
 * light and dark. Every /api answer is a route mock with TEST DATA (app-data.ts) or the recorded example basket
 * (landing-mock.ts).
 */
import type { Page } from "@playwright/test";
import { expect, settled, sideways, startWithPick, test } from "../fixtures";
import { exampleReport, roundTrip, tokenDetail, tokenInfo, walletReport } from "../support/app-data";
import { mockCheck, mockToken, mockTokenInfo, mockWallet } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

type GuideOpen = {
  tide: string | null;
  ring: { w: number; h: number };
  line: { visibility: string; opacity: string } | null;
  sinceMoving: number | null;
};

/** Watch every frame from the first one: when the guide's card first shows, what the page looked like. */
const watchGuide = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __open?: GuideOpen; __moving?: number };
    const tick = () => {
      const summary = document.querySelector('[data-testid="summary"]');
      if (summary?.getAttribute("data-tide") === "moving") w.__moving = performance.now();
      if (!w.__open && document.querySelector('[data-testid="guide-card"]')) {
        const ring = document.querySelector('[data-testid="guide-ring"]')!.getBoundingClientRect();
        const line = [...document.querySelectorAll('[data-guide="on-screen"]')].find((e) => e.getClientRects().length);
        const css = line ? getComputedStyle(line) : null;
        w.__open = {
          tide: summary?.getAttribute("data-tide") ?? null,
          ring: { w: ring.width, h: ring.height },
          line: css ? { visibility: css.visibility, opacity: css.opacity } : null,
          sinceMoving: w.__moving === undefined ? null : performance.now() - w.__moving,
        };
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

/** What the page looked like when the guide's card first showed: read once the frame watcher has seen it. */
const guideOpen = async (page: Page) =>
  (
    await page.waitForFunction(() => (window as unknown as { __open?: GuideOpen }).__open)
  ).jsonValue() as Promise<GuideOpen>;

test.describe("the first-visit guide waits for the tide", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  for (const theme of ["dark", "light"] as const) {
    test(`opens after the reveal settles, around numbers that are drawn · ${theme}`, async ({ page, errors }) => {
      await startWithPick(page, theme);
      await page.emulateMedia({ colorScheme: theme });
      await watchGuide(page);
      const r = walletReport();
      await mockWallet(page, r.address, r);
      await page.goto(`/w/${r.address}`);
      await expect(page.getByRole("dialog", { name: /^Guide, 1 of 3/ })).toBeVisible({ timeout: 10_000 });
      const open = await guideOpen(page);
      expect(open.tide).toBe("rest");
      expect(open.sinceMoving, "the reveal played, then the page rested about 300 ms").not.toBeNull();
      expect(open.sinceMoving!).toBeGreaterThanOrEqual(250);
      expect(open.ring.w).toBeGreaterThan(0);
      expect(open.ring.h).toBeGreaterThan(0);
      expect(open.line).toEqual({ visibility: "visible", opacity: "1" });
      expect(errors).toEqual([]);
    });
  }

  test("with reduced motion it opens once the numbers are there", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await watchGuide(page);
    const r = walletReport();
    await mockWallet(page, r.address, r);
    await page.goto(`/w/${r.address}`);
    await expect(page.getByRole("dialog", { name: /^Guide, 1 of 3/ })).toBeVisible();
    const open = await guideOpen(page);
    expect(open.ring.w).toBeGreaterThan(0);
    expect(open.line).toEqual({ visibility: "visible", opacity: "1" });
  });
});

test("no sideways scroll on the pages touched here, 320 to 1920 px, light and dark", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "sizes set here");
  test.setTimeout(120_000);
  const r = walletReport();
  const delia = mintOf("DELIA");
  await mockLanding(page);
  await mockWallet(page, r.address, r);
  await mockToken(page, delia, tokenDetail(r, "DELIA"));
  await mockTokenInfo(page, delia, tokenInfo("DELIA"));
  await mockCheck(page, (usd: number) => roundTrip(usd));
  await startWithPick(page, "auto");
  for (const theme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: theme });
    for (const path of ["/", `/w/${r.address}`, `/w/${r.address}/t/${delia}`, `/check?mint=${delia}&usd=100`]) {
      for (const width of [320, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        await page.locator("#main").waitFor();
        if (path !== "/") await settled(page);
        expect(await sideways(page), `${path} at ${width} · ${theme}`).toBe(0);
      }
    }
  }
});
