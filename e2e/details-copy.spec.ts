/**
 * Copy details on the served pages: typographic apostrophes in what people read (the landing, the wallet report and
 * its error states, How we calculate, Check and Watch), a number kept on one line with its unit, the receipt's
 * balanced labels and Review sell's order, and no sideways scroll at any width in either theme. Every /api
 * answer is a route mock with TEST DATA (app-data.ts, landing-mock.ts).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, test } from "./fixtures";
import { apiError, marketLists, walletReport } from "./app-data";
import { mockMarketLists, mockToken, mockWallet } from "./app-mock";
import { mockLanding } from "./landing-mock";
import { slider } from "./sell-slider-data";

/** Straight apostrophes inside words in the page's visible text. */
const straight = (page: Page) =>
  page.evaluate(() => (document.body.innerText.match(/[A-Za-z]'[a-z]+/g) ?? []).slice(0, 5));

test.describe("typographic apostrophes", () => {
  test("the landing, How we calculate, Check and Watch", async ({ page }) => {
    await mockLanding(page, "ready");
    await mockMarketLists(page, marketLists());
    for (const path of ["/", "/how", "/check", "/watch"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      expect(await straight(page), path).toEqual([]);
    }
  });

  test("the landing without a key, and the wallet's error states", async ({ page }) => {
    const box = { reply: apiError.keyMissing as unknown };
    await page.route(new RegExp(`/api/wallet/${TEST_WALLET}(\\?.*)?$`), (route) => {
      const r = box.reply as { status: number; body: unknown };
      return route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    });
    await mockLanding(page, "no-key");
    await page.goto("/");
    await expect(page.getByText("No CoinGecko API key is set, so prices can’t load.").first()).toBeVisible();
    expect(await straight(page)).toEqual([]);
    for (const reply of [apiError.keyMissing, apiError.keyRejected, apiError.notAWallet, apiError.tooManyAccounts]) {
      box.reply = reply;
      await page.goto(`/w/${TEST_WALLET}`);
      await page.waitForLoadState("networkidle");
      expect(await straight(page), JSON.stringify(reply.body).slice(0, 60)).toEqual([]);
    }
  });

  test("the wallet report", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("gap-card")).toBeVisible();
    await settled(page);
    expect(await straight(page)).toEqual([]);
  });
});

test.describe("a number keeps its unit", () => {
  test("the freshness label's age is joined to its unit by a no-break space", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport(600));
    await page.goto(`/w/${TEST_WALLET}`);
    const label = page.getByTestId("freshness").locator("visible=true").first();
    await expect(label).toContainText("10");
    expect(await label.evaluate((el) => (el as HTMLElement).innerText)).toMatch(/10\u00a0min ago/);
  });
});

/** The elements matching `selector` whose last line holds a single word: their text. */
const loneLastWords = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) =>
    els
      .map((el) => {
        const text = el.textContent ?? "";
        const range = document.createRange();
        const tops: number[] = [];
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          for (const m of (n.textContent ?? "").matchAll(/\S+/g)) {
            range.setStart(n, m.index!);
            range.setEnd(n, m.index! + m[0].length);
            const r = range.getClientRects()[0];
            if (r) tops.push(Math.round(r.top));
          }
        }
        const lines = [...new Set(tops)];
        const last = tops.filter((t) => t === lines[lines.length - 1]).length;
        return lines.length > 1 && last === 1 ? text : null;
      })
      .filter(Boolean),
  );

test.describe("receipt polish", () => {
  test("at 320 the receipt's labels and the route keep no word alone on a line", async ({ page }) => {
    const data = slider();
    await mockWallet(page, TEST_WALLET, data.report);
    await mockToken(page, data.detail.token.mint, data.detail);
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(`/w/${TEST_WALLET}/t/${data.detail.token.mint}`);
    const receipt = page.getByRole("region", { name: "Receipt for this sale" });
    await expect(receipt).toBeVisible();
    expect(
      await receipt
        .locator("dt")
        .first()
        .evaluate((el) => getComputedStyle(el).textWrapStyle),
    ).toBe("balance");
    expect(await receipt.getByTestId("receipt-route-value").evaluate((el) => getComputedStyle(el).textWrapStyle)).toBe(
      "balance",
    );
    const sel = '[aria-label="Receipt for this sale"] dt, [data-testid="receipt-route-value"]';
    expect(await loneLastWords(page, sel)).toEqual([]);
  });

  test("Review sell: the priority fee line sits above the credit, which ends the receipt", async ({ page }) => {
    const data = slider();
    await mockWallet(page, TEST_WALLET, data.report);
    await mockToken(page, data.detail.token.mint, data.detail);
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}/t/${data.detail.token.mint}`);
      await page.getByTestId("sell-action").locator("visible=true").first().click();
      const sheet = page.getByRole("dialog", { name: "Review sell" });
      const fee = sheet.getByTestId("priority-fee");
      const foot = sheet.getByTestId("receipt-foot");
      await expect(fee).toHaveText("Plus any priority fee your wallet adds.");
      // Read in one go once the sheet has stopped moving.
      await expect.poll(() => sheet.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
      const gap = await sheet.evaluate((el) => {
        const f = el.querySelector("[data-testid=priority-fee]")!.getBoundingClientRect();
        const c = el.querySelector("[data-testid=receipt-foot]")!.getBoundingClientRect();
        return c.top - f.bottom;
      });
      expect(gap, `${width} px`).toBeGreaterThanOrEqual(-0.5);
      // The credit is the receipt block's last line.
      expect(await foot.evaluate((el) => el.nextElementSibling)).toBeNull();
      expect(
        await loneLastWords(page, '[role="dialog"] dt, [role="dialog"] [data-testid="receipt-route-value"]'),
      ).toEqual([]);
    }
  });
});

test.describe("no sideways scroll", () => {
  test.skip(({ isMobile }) => isMobile, "one run over every width");

  test("from 320 to 1920, light and dark: the landing, a wallet and a token page", async ({ page }) => {
    const data = slider();
    await mockLanding(page, "ready");
    await mockWallet(page, TEST_WALLET, data.report);
    await mockToken(page, data.detail.token.mint, data.detail);
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      for (const path of ["/", `/w/${TEST_WALLET}`, `/w/${TEST_WALLET}/t/${data.detail.token.mint}`]) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        for (const width of [320, 390, 768, 1024, 1440, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          // Measured once the page has laid itself out for the new width (a few parts follow the width in script).
          await expect
            .poll(
              () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
              { message: `${theme} ${path} at ${width}`, timeout: 3000 },
            )
            .toBeLessThanOrEqual(0);
        }
      }
    }
  });
});
