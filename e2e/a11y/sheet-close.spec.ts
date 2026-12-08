/**
 * Every sheet on a phone (390 wide) has its own Close button: 44 px, top-right of the header, reached with the keyboard
 * and announced by name, so a screen reader can always leave. Each sheet is opened the way a person opens it, on route
 * mocks with TEST DATA.
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, firstVisible, test } from "../fixtures";
import { exampleReport, tokenDetail, tokenInfo, walletReport } from "../support/app-data";
import { mockToken, mockTokenInfo, mockWallet } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";
import { messyLive } from "../support/messy-data";

const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;

/** The wallet page, with the test wallet's report. */
async function wallet(page: Page) {
  await mockWallet(page, TEST_WALLET, walletReport());
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(firstVisible(page.getByTestId("hero-value"))).toBeVisible();
}

/** The landing, with both example baskets answered (Check a wallet's cards ask for them). */
async function landing(page: Page) {
  await mockLanding(page);
  await mockWallet(page, "example-messy", messyLive());
}

/** How each sheet opens, and the dialog it opens. */
const SHEETS: { name: string; open: (page: Page) => Promise<Locator> }[] = [
  {
    name: "Clean up",
    open: async (page) => {
      await wallet(page);
      await page.getByTestId("cleanup-card").click();
      return page.getByRole("dialog", { name: "Clean up" });
    },
  },
  {
    name: "Share",
    open: async (page) => {
      await wallet(page);
      await firstVisible(page.getByRole("button", { name: /^Share/ })).click();
      return page.getByTestId("share-sheet");
    },
  },
  {
    name: "Where this data came from",
    open: async (page) => {
      await wallet(page);
      await firstVisible(page.getByRole("button", { name: /^Where this data came from\./ })).click();
      return page.getByRole("dialog", { name: "Where this data came from" });
    },
  },
  {
    name: "Wallet",
    open: async (page) => {
      await wallet(page);
      await firstVisible(page.getByTestId("wallet-chip")).click();
      return page.getByTestId("wallet-menu");
    },
  },
  {
    name: "Check a wallet",
    open: async (page) => {
      await landing(page);
      await page.goto("/w");
      return page.getByRole("dialog", { name: "Check a wallet" });
    },
  },
  {
    name: "Connect wallet",
    open: async (page) => {
      await landing(page);
      await page.goto("/");
      await page.getByRole("navigation", { name: "Site" }).getByRole("button", { name: "Connect wallet" }).click();
      return page.getByRole("dialog", { name: "Connect wallet" });
    },
  },
  {
    name: "Review sell",
    open: async (page) => {
      const r = walletReport();
      await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
      await wallet(page);
      await firstVisible(page.getByRole("link", { name: /Delia/ })).click();
      await page.getByTestId("sell-action").click();
      return page.getByRole("dialog", { name: "Review sell" });
    },
  },
  {
    name: "Pick a token",
    open: async (page) => {
      await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
      await page.goto(`/check?mint=${DELIA}&step=amount`);
      await page.getByTestId("token-card").click();
      return page.getByRole("dialog", { name: "Pick a token" });
    },
  },
];

test.describe("sheets on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone width");

  for (const s of SHEETS) {
    test(`${s.name}: a 44 px Close button top-right, reached by keyboard, closes the sheet`, async ({
      page,
      errors,
    }) => {
      const sheet = await s.open(page);
      await expect(sheet).toBeVisible();
      // Measure once the sheet has finished sliding in (loading shimmers repeat forever, and stop as their data comes).
      await sheet.evaluate((el) =>
        Promise.all(
          el
            .getAnimations({ subtree: true })
            .filter((a) => a.effect?.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => null)),
        ),
      );
      const close = sheet.getByRole("button", { name: "Close", exact: true });
      await expect(close).toBeVisible();
      const box = (await close.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      // Top-right of the header: level with the title, at the panel's right edge.
      const title = (await sheet.getByRole("heading").first().boundingBox())!;
      expect(box.x).toBeGreaterThan(title.x);
      expect(box.y).toBeLessThan(title.y + title.height);
      await expectNoSeriousA11y(page);

      // The keyboard reaches it inside the sheet, and Enter closes the sheet.
      let reached = false;
      for (let i = 0; i < 40 && !reached; i++) {
        reached = await close.evaluate((el) => el === document.activeElement);
        if (!reached) await page.keyboard.press("Tab");
      }
      expect(reached, "Tab reaches the Close button").toBe(true);
      await page.keyboard.press("Enter");
      await expect(sheet).toBeHidden();
      expect(errors).toEqual([]);
    });
  }
});
