/**
 * Tap targets reach 44 px for a finger without changing the look: the sell slider, the segmented controls (Appearance,
 * sell sizes), the Check list tabs, the landing's address field, and the share page's logo and footer links (whose
 * "Questions" goes to the landing's questions). TEST DATA: app-data.ts and the landing fixture; every /api answer
 * mocked.
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { exampleReport, marketLists, tokenDetail, walletReport } from "../support/app-data";
import { mockMarketLists, mockToken, mockWallet } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";

const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;

/** The hit area a finger meets: probed from the control's centre outwards (elementFromPoint), so ::before counts. */
async function hitArea(l: Locator) {
  await l.evaluate((el) => el.scrollIntoView({ block: "center" }));
  return l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const hits = (x: number, y: number) => {
      const t = document.elementFromPoint(x, y);
      return !!t && (t === el || el.contains(t));
    };
    let up = 0;
    let down = 0;
    while (up < 40 && hits(cx, cy - up - 1)) up++;
    while (down < 40 && hits(cx, cy + down + 1)) down++;
    return { height: up + down + 1, width: Math.round(r.width) };
  });
}

async function openToken(page: Page, width: number) {
  const r = walletReport();
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
  await expect(page.getByTestId("pool-activity")).toBeVisible();
}

test.describe("44 px for a finger", () => {
  test.skip(({ isMobile }) => !isMobile, "phone sizes, touch");

  test("the sell slider, the segmented controls and the Check tabs, as drawn", async ({ page }) => {
    await openToken(page, 320);
    const sale = page.getByRole("slider", { name: "How much of your DELIA to sell" });
    expect((await sale.boundingBox())!.height, "the sell slider is 60 tall").toBe(60);
    expect((await hitArea(sale)).height, "sell slider hit area").toBeGreaterThanOrEqual(44);
    const dark = page
      .getByRole("radiogroup", { name: "Appearance" })
      .locator("visible=true")
      .first()
      .getByRole("radio", { name: "Dark" });
    expect((await hitArea(dark)).height, "Appearance hit area").toBeGreaterThanOrEqual(44);

    await mockMarketLists(page, marketLists());
    await page.goto("/check");
    for (const name of ["Trading now", "New pools"]) {
      const tab = page.getByRole("tab", { name });
      expect((await tab.boundingBox())!.height).toBe(40);
      expect((await hitArea(tab)).height, `${name} hit area`).toBeGreaterThanOrEqual(44);
    }
  });

  test("the landing's address field at 320, and nothing moves", async ({ page }) => {
    await mockLanding(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    const field = page.locator("#sg-ask-hero");
    const box = (await field.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    // The text line sits where it was drawn, right under the box's top border and padding, as when the field had none.
    const m = await field.evaluate((el) => {
      const form = el.closest(".sg-ask")!;
      const f = getComputedStyle(form);
      return {
        line: el.getBoundingClientRect().top + parseFloat(getComputedStyle(el).paddingTop),
        drawn: form.getBoundingClientRect().top + parseFloat(f.borderTopWidth) + parseFloat(f.paddingTop),
      };
    });
    expect(Math.abs(m.line - m.drawn)).toBeLessThan(0.5);
    await page.mouse.click(box.x + 40, box.y + 3);
    await expect(field).toBeFocused();
  });

  test("the share page's logo and footer links; Questions opens the landing’s questions", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/s/72");
    expect((await hitArea(page.getByRole("link", { name: "Lowtide home" }))).height).toBeGreaterThanOrEqual(44);
    const foot = page.getByRole("navigation", { name: "Footer" });
    for (const name of ["How we calculate", "Questions"])
      expect((await hitArea(foot.getByRole("link", { name }))).height, name).toBeGreaterThanOrEqual(44);
    await expect(foot.getByRole("link", { name: "Questions" })).toHaveAttribute("href", "/#faq");
  });
});
