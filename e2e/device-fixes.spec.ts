/**
 * Fixes found on real device sizes, each pinned here:
 *  - Pool activity on phones: the "Buys against sells" head wraps inside its row and never runs into the first row or
 *    the Price head, and at 320 its column keeps room for the bars.
 *  - Tap targets reach 44 px for a finger without changing the look: the segmented controls (Appearance, sell sizes),
 *    the Check list tabs, the landing's hero chip and address field, and the share page's logo and footer links.
 *  - The share page's footer "Questions" goes to the landing's questions.
 *  - The share sheet's square card: "Check yours" stays one line, and the sentence never leaves "is" alone on a line.
 * TEST DATA: app-data.ts and the landing fixture; every /api answer mocked.
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "./fixtures";
import { exampleReport, marketLists, tokenDetail, walletReport } from "./app-data";
import { mockMarketLists, mockToken, mockWallet } from "./app-mock";
import { mockLanding } from "./landing-mock";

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

test.describe("device QA fixes", () => {
  test.skip(({ isMobile }) => !isMobile, "phone sizes, touch");

  for (const width of [320, 360, 390]) {
    test(`pool activity at ${width}: the head wraps inside its row, clear of the rows and of Price`, async ({
      page,
    }) => {
      await openToken(page, width);
      const table = page.getByTestId("pool-activity").getByRole("table");
      const m = await table.evaluate((t) => {
        const head = t.querySelector("[role=row]")!;
        const [, , , bars, price] = [...head.children] as HTMLElement[];
        const range = document.createRange();
        range.selectNodeContents(bars!);
        const words = [...range.getClientRects()];
        const priceText = document.createRange();
        priceText.selectNodeContents(price!);
        const firstRow = t.querySelectorAll("[role=row]")[1]!.getBoundingClientRect();
        return {
          wordsBottom: Math.max(...words.map((w) => w.bottom)),
          wordsRight: Math.max(...words.map((w) => w.right)),
          headBottom: head.getBoundingClientRect().bottom,
          firstRowTop: firstRow.top,
          priceLeft: Math.min(...[...priceText.getClientRects()].map((w) => w.left)),
          barsWidth: bars!.getBoundingClientRect().width,
        };
      });
      expect(m.wordsBottom, "the head words stay in the head row").toBeLessThanOrEqual(m.headBottom + 0.5);
      expect(m.headBottom).toBeLessThanOrEqual(m.firstRowTop + 0.5);
      expect(m.wordsRight, "the head words stop before Price").toBeLessThanOrEqual(m.priceLeft);
      expect(m.barsWidth, "the bars keep room").toBeGreaterThanOrEqual(36);
    });
  }

  test("segmented controls and the Check tabs: 44 px for a finger, as drawn", async ({ page }) => {
    await openToken(page, 320);
    for (const name of ["10%", "All"]) {
      const b = page.getByRole("radio", { name, exact: true });
      expect((await b.boundingBox())!.height, `${name} is drawn 36 tall`).toBe(36);
      expect((await hitArea(b)).height, `${name} hit area`).toBeGreaterThanOrEqual(44);
    }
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

  test("landing at 320: the hero chip and the address field reach 44 for a finger, and nothing moves", async ({
    page,
  }) => {
    await mockLanding(page);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    const chip = page.getByTestId("example-chip");
    expect((await chip.boundingBox())!.height).toBe(32);
    expect((await hitArea(chip)).height).toBeGreaterThanOrEqual(44);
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

  test("share sheet, square card: “Check yours” stays on one line and the sentence leaves no word alone on a line", async ({
    page,
  }) => {
    await mockWallet(page, "example-basket", exampleReport());
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/w/example-basket");
    await page
      .getByRole("button", { name: /^Share \d+%$/ })
      .locator("visible=true")
      .first()
      .click();
    const card = page.getByRole("dialog").getByTestId("share-card");
    await expect(card).toHaveAttribute("data-shape", "square");
    const m = await card.evaluate((c) => {
      // The line boxes of a text node (the CTA's arrow icon is left out).
      const lines = (n: Node) => {
        const r = document.createRange();
        r.selectNodeContents(n);
        return [...r.getClientRects()].filter((x) => x.width > 1);
      };
      const cta = [...c.querySelectorAll("span")].find((s) => s.textContent?.trim() === "Check yours")!;
      const ctaText = [...cta.childNodes].find((n) => n.nodeType === 3)!;
      const lead = [...c.querySelector("p")!.childNodes].find((n) => n.nodeType === 3)!;
      return {
        ctaTops: new Set(lines(ctaText).map((x) => Math.round(x.top))).size,
        leadLines: lines(lead).map((x) => x.width),
      };
    });
    expect(m.ctaTops, "“Check yours” is one line").toBe(1);
    expect(Math.min(...m.leadLines), "no line is one short word").toBeGreaterThan(Math.max(...m.leadLines) * 0.4);
  });

  test("share page: the logo and the footer links reach 44 for a finger; Questions opens the landing’s questions", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/s/72");
    expect((await hitArea(page.getByRole("link", { name: "Lowtide home" }))).height).toBeGreaterThanOrEqual(44);
    const foot = page.getByRole("navigation", { name: "Footer" });
    for (const name of ["How we calculate", "Questions"])
      expect((await hitArea(foot.getByRole("link", { name }))).height, name).toBeGreaterThanOrEqual(44);
    await expect(foot.getByRole("link", { name: "Questions" })).toHaveAttribute("href", "/#faq");
  });
});

test.describe("device QA fixes, wide screens", () => {
  test.skip(({ isMobile }) => isMobile, "one desktop window, resized");

  test("How we calculate from 1024 to 1440: the number table stays inside its card and readable", async ({ page }) => {
    await page.goto("/how");
    const card = page.locator("#numbers");
    for (const width of [1024, 1180, 1279, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const m = await card.evaluate((c) => {
        const box = c.getBoundingClientRect();
        const cells = [...c.querySelectorAll("dt, dd")].map((el) => el.getBoundingClientRect());
        const means = [...c.querySelectorAll("dd:first-of-type")].map((el) => el.getBoundingClientRect().width);
        return {
          right: box.right,
          cells: cells.length,
          over: cells.filter((r) => r.right > box.right + 0.5).length,
          narrowest: Math.min(...means),
        };
      });
      expect(m.cells).toBe(15);
      expect(m.over, `${width}: nothing runs past the card`).toBe(0);
      expect(m.narrowest, `${width}: the meanings have room`).toBeGreaterThanOrEqual(160);
      // Each source shows as a chip on its row from 1024 (15 in qa-calls.spec.ts).
      await expect(card.locator(".hw-src-chip")).toHaveCount(5);
      for (const chip of await card.locator(".hw-src-chip").all()) await expect(chip).toBeVisible();
    }
  });
});
