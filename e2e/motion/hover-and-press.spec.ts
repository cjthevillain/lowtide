/**
 * The wallet report's hover and press details: a gap row and its Holdings row light up together (by mouse and by
 * keyboard focus, merged rows included, only from 1024 px on a device that can hover), and rows give way a little
 * when pressed while arrows nudge on hover (nothing moves under reduced motion). Every /api answer is a route mock
 * with TEST DATA from app-data.ts.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, test } from "../fixtures";
import { marketLists, walletReport } from "../support/app-data";
import { mockMarketLists, mockToken, mockWallet } from "../support/app-mock";
import { slider } from "../support/sell-slider-data";
import { gapRows } from "../../src/components/app/data/insights";

const lit = (page: Page, testId: string) => page.locator(`[data-testid="${testId}"][data-lit]`);

async function openWallet(page: Page, width: number) {
  const r = walletReport();
  await mockWallet(page, TEST_WALLET, r);
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(page.getByTestId("holdings-table").or(page.getByTestId("holdings-list"))).toBeVisible();
  await settled(page);
  return r;
}

test.describe("linked hover between the gap card and Holdings", () => {
  test.skip(({ isMobile }) => isMobile, "needs a device that can hover");

  test("hovering a gap row lights its Holdings row and dims the other gap rows; leaving puts it back", async ({
    page,
    errors,
  }) => {
    const r = await openWallet(page, 1440);
    const top = gapRows(r).rows[0]!;
    const mint = top.tokens[0]!.token.mint;
    const gap = page.getByTestId("gap-card").getByTestId("gap-row").first();
    const avatar = gap.locator(":scope > *").first();
    const before = await avatar.boundingBox();
    await page.evaluate(() => {
      const w = window as unknown as { __shifts: number };
      w.__shifts = 0;
      new PerformanceObserver((l) => void (w.__shifts += l.getEntries().length)).observe({ type: "layout-shift" });
    });
    await gap.hover();
    await expect(lit(page, "gap-row")).toHaveCount(1);
    await expect(lit(page, "holding-row")).toHaveCount(1);
    await expect(lit(page, "holding-row")).toHaveAttribute("data-mints", mint);
    // Nothing moves: the lit row's padding is taken back by its margin.
    const after = await avatar.boundingBox();
    expect(Math.abs(after!.x - before!.x)).toBeLessThan(0.5);
    // Read the lit box once it has faded in.
    await settled(page);
    // The lit box is drawn behind the row, 12 px past it on each side: the row's own box never changes.
    const style = await gap.evaluate((el) => {
      const s = getComputedStyle(el, "::before");
      return { opacity: s.opacity, shadow: s.boxShadow, radius: s.borderTopLeftRadius, left: s.left, right: s.right };
    });
    expect(style).toMatchObject({ opacity: "1", radius: "12px", left: "-12px", right: "-12px" });
    expect(style.shadow).toContain("2px 0px 0px 0px inset");
    expect(await gap.evaluate((el) => getComputedStyle(el).paddingLeft)).toBe("0px");
    const other = page.getByTestId("gap-card").getByTestId("gap-row").nth(1);
    await expect.poll(() => other.evaluate((el) => getComputedStyle(el).opacity)).toBe("0.55");
    await page.mouse.move(5, 5);
    await expect(page.locator("[data-lit]")).toHaveCount(0);
    // Lighting and unlighting move nothing: no layout shift at all (each reported after its frame, so read at rest).
    await settled(page);
    expect(await page.evaluate(() => (window as unknown as { __shifts: number }).__shifts)).toBe(0);
    await expect.poll(() => other.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    expect(errors).toEqual([]);
  });

  test("hovering a Holdings row lights its gap row, and a merged row lights with any of its tokens", async ({
    page,
  }) => {
    const r = await openWallet(page, 1440);
    const merged = gapRows(r).rows.find((x) => x.merged)!;
    expect(merged.tokens.length).toBeGreaterThan(1);
    for (const h of merged.tokens) {
      await page.locator(`[data-testid="holding-row"][data-mints="${h.token.mint}"]`).hover();
      await expect(lit(page, "gap-row")).toHaveCount(1);
      await expect(lit(page, "gap-row")).toHaveAttribute(
        "data-mints",
        merged.tokens.map((t) => t.token.mint).join(" "),
      );
    }
    // The merged gap row lights every one of its Holdings rows.
    await page.getByTestId("gap-card").getByTestId("gap-row").last().hover();
    await expect(lit(page, "holding-row")).toHaveCount(merged.tokens.length);
  });

  test("keyboard focus on a Holdings row lights the pair too", async ({ page }) => {
    const r = await openWallet(page, 1440);
    const first = gapRows(r).rows[0]!.tokens[0]!.token.mint;
    const link = page.locator(`[data-testid="holding-row"][data-mints="${first}"]`).getByTestId("token-name");
    await page.mouse.move(5, 5);
    await link.evaluate((el) => (el as HTMLElement).blur());
    // Focus by keyboard: Tab onto the row's link from the element before it.
    await link.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await expect(lit(page, "gap-row")).toHaveCount(1);
    await expect(lit(page, "holding-row")).toHaveCount(1);
    await page.keyboard.press("Shift+Tab");
    await expect(lit(page, "holding-row").and(page.locator(`[data-mints="${first}"]`))).toHaveCount(0);
  });

  test("nothing lights below 1024 px", async ({ page }) => {
    await openWallet(page, 1000);
    const rows = page.getByTestId("gap-card").getByTestId("gap-row");
    if (await rows.count()) await rows.first().hover();
    const holding = page.getByTestId("holding-row").first();
    await holding.hover();
    await expect(page.locator("[data-lit]")).toHaveCount(0);
  });
});

test.describe("linked hover on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone only");

  test("a tap lights nothing at 390", async ({ page }) => {
    await openWallet(page, 390);
    await page.getByTestId("gap-card").getByTestId("gap-row").first().tap();
    await expect(page.locator("[data-lit]")).toHaveCount(0);
  });
});

const SURFACE_3 = { dark: "rgb(34, 34, 38)", light: "rgb(225, 225, 220)" };

/** Press a row with the mouse and read its look while held. */
async function pressed(page: Page, row: ReturnType<Page["locator"]>) {
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Read the pressed look once its transition has ended.
  await settled(page);
  // A table row draws its fill on its cells (so the fill follows the card's rounded ends).
  const look = await row.evaluate((el) => ({
    bg: getComputedStyle(el instanceof HTMLTableRowElement ? el.cells[0]! : el).backgroundColor,
    scale: getComputedStyle(el).scale,
    filter: getComputedStyle(el).filter,
  }));
  // Off the row before letting go, so the press does not open the token.
  await page.mouse.move(2, 2);
  await page.mouse.up();
  return look;
}

test.describe("press feedback and arrow nudge", () => {
  test.skip(({ isMobile }) => isMobile, "pressed with a mouse and hovered");

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`a Holdings row and a Check row darken while pressed${reducedMotion === "reduce" ? ", without moving under reduced motion" : " and give way a little"}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "dark", reducedMotion });
      await openWallet(page, 1440);
      const row = page.locator('[data-testid="holding-row"]').first();
      const look = await pressed(page, row);
      expect(look.bg).toBe(SURFACE_3.dark);
      expect(look.scale).toBe(reducedMotion === "reduce" ? "none" : "0.995");
      await expect.poll(() => row.evaluate((el) => getComputedStyle(el).scale)).toBe("none");
      await mockMarketLists(page, marketLists());
      await page.goto("/check");
      const market = page.getByTestId("market-row").first();
      await expect(market).toBeVisible();
      const m = await pressed(page, market);
      expect(m.bg).toBe(SURFACE_3.dark);
      expect(m.scale).toBe(reducedMotion === "reduce" ? "none" : "0.995");
    });

    test(`pill and tab buttons show a pressed look at 390, where there is no hover${reducedMotion === "reduce" ? " (reduced motion)" : ""}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "dark", reducedMotion });
      await openWallet(page, 390);
      const share = page.getByTestId("share-phone");
      expect(await share.evaluate((el) => getComputedStyle(el).filter)).toBe("none");
      expect((await pressed(page, share)).filter, "the press darkens the pill").toBe("brightness(0.9)");
      const tab = page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first();
      expect((await pressed(page, tab)).bg, "a tab steps up while pressed").toBe(SURFACE_3.dark);
    });

    test(`arrows move 2 px on hover: → right, ↗ up and right${reducedMotion === "reduce" ? "; not under reduced motion" : ""}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: "dark", reducedMotion });
      const moved = async (link: ReturnType<Page["locator"]>, arrow: ReturnType<Page["locator"]>) => {
        await link.hover();
        await settled(page);
        return arrow.evaluate((el) => getComputedStyle(el).translate);
      };
      await page.goto("/how");
      const guide = page.getByRole("link", { name: "Show me on a wallet" }).first();
      expect(await moved(guide, guide.locator(".lt-nudge"))).toBe(reducedMotion === "reduce" ? "none" : "2px");
      const data = slider();
      await mockWallet(page, TEST_WALLET, data.report);
      await mockToken(page, data.detail.token.mint, data.detail);
      await page.goto(`/w/${TEST_WALLET}/t/${data.detail.token.mint}`);
      await page.getByTestId("sell-action").locator("visible=true").first().click();
      const sell = page.getByRole("dialog", { name: "Review sale" }).getByTestId("sell-on-jupiter");
      expect(await moved(sell, sell.locator(".lt-nudge-up"))).toBe(reducedMotion === "reduce" ? "none" : "2px -2px");
    });
  }
});
