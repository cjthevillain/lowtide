/**
 * Check a wallet: pasting an address happens in a sheet, over the page it was opened from, and nobody sees the app's
 * shell until there is a wallet to show. /w with no address sends the visit to the landing with the sheet open. The
 * connect sheet's "Paste an address instead" and the sheet's "Connect a wallet instead" swap one for the other in
 * place. Route mocks with TEST DATA.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, firstVisible, test, visible } from "../fixtures";
import { exampleReport, marketLists, roundTrip, tokenInfo, walletReport } from "../support/app-data";
import { mockCheck, mockMarketLists, mockTokenInfo, mockWallet } from "../support/app-mock";
import { mockMintLookup } from "../support/mint-lookup";
import { mockLanding } from "../support/landing-mock";
import { messyLive } from "../support/messy-data";

const SIMPLE = "example-basket";
const MESSY = "example-messy";

/** The landing, with both example baskets answered (the sheet's cards ask for them). */
async function landing(page: Page) {
  await mockLanding(page);
  await mockWallet(page, MESSY, messyLive());
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "Check a wallet" });
const connectSheet = (page: Page) => page.getByRole("dialog", { name: "Connect wallet" });
const field = (page: Page) => dialog(page).getByRole("textbox", { name: "Solana address" });
const sidebar = (page: Page) => page.getByRole("complementary", { name: "Sidebar" });

test.describe("Check a wallet", () => {
  test("/w opens the landing with the sheet open and the field focused; the address bar says /", async ({
    page,
    errors,
  }) => {
    await landing(page);
    await page.goto("/w");
    await expect(dialog(page)).toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("s1")).toBeAttached();
    await expect(sidebar(page)).toHaveCount(0);
    await expect(dialog(page)).toContainText("Read-only, nothing to sign.");
    await expect(dialog(page).getByTestId("attribution")).toContainText("Powered by CoinGecko API");
    await expectNoSeriousA11y(page);
    // Esc closes it, and it does not come back on its own.
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await page.reload();
    await expect(page.getByTestId("s1")).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("the landing footer's Check a wallet opens it, and closing it gives the focus back", async ({
    page,
    errors,
  }) => {
    await landing(page);
    await page.goto("/");
    const opener = page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Check a wallet" });
    // Without JavaScript (or in a new tab) it is a link to /w.
    await expect(opener).toHaveAttribute("href", "/w");
    await opener.click();
    await expect(dialog(page)).toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    await dialog(page).getByRole("button", { name: "Close" }).click();
    await expect(dialog(page)).toBeHidden();
    await expect(opener).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("Connect, then Paste an address instead: the sheet, with no page change and no sidebar; and back", async ({
    page,
    errors,
  }) => {
    await landing(page);
    await page.goto("/");
    const connect = page.getByRole("navigation", { name: "Site" }).getByRole("button", { name: "Connect wallet" });
    await connect.click();
    await expect(connectSheet(page)).toBeVisible();
    await connectSheet(page).getByRole("button", { name: "Paste an address instead" }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(connectSheet(page)).toBeHidden();
    await expect(field(page)).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
    await expect(sidebar(page)).toHaveCount(0);
    // Opened in place of the connect sheet: already there, no slide-in.
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await expect(page.locator("dialog[open]")).toHaveAttribute("data-swap", "");
    await expectNoSeriousA11y(page);

    await dialog(page).getByRole("button", { name: "Connect a wallet instead" }).click();
    await expect(connectSheet(page)).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await expect(page.locator("dialog[open]")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(connectSheet(page)).toBeHidden();
    await expect(connect).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("a bad address turns the field red and keeps Check off; a good one opens the report", async ({
    page,
    errors,
  }) => {
    await landing(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto("/w");
    const go = dialog(page).getByRole("button", { name: "Check wallet" });
    await expect(field(page)).toBeFocused();
    await expect(go).toBeDisabled();
    // Enter on an empty field says what is missing instead of doing nothing.
    await field(page).press("Enter");
    await expect(dialog(page).getByRole("alert")).toHaveText("Paste a Solana address first.");
    await field(page).fill("0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl");
    await expect(dialog(page).getByRole("alert")).toHaveText(/That isn’t a Solana address/);
    await expect(field(page)).toHaveAttribute("aria-invalid", "true");
    await expect(go).toBeDisabled();
    await expectNoSeriousA11y(page);
    // An explorer link works as well as the bare address.
    await field(page).fill(`https://solscan.io/account/${TEST_WALLET}`);
    await expect(dialog(page).getByRole("alert")).toHaveCount(0);
    await go.click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    await expect(visible(page, "hero-value")).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("a token address opens Check with that token, with no wallet page on the way (test data)", async ({
    page,
    errors,
  }) => {
    await landing(page);
    const delia = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
    await mockMintLookup(page, [delia]);
    await mockTokenInfo(page, delia, tokenInfo("DELIA"));
    await mockMarketLists(page, marketLists());
    await mockCheck(page, (usd: number) => roundTrip(usd));
    const walletAsks: string[] = [];
    page.on("request", (r) => r.url().includes(`/api/wallet/${delia}`) && walletAsks.push(r.url()));
    await page.goto("/w");
    await field(page).fill(delia);
    await dialog(page).getByRole("button", { name: "Check wallet" }).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${delia}&usd=100$`));
    await expect(page.getByTestId("mint-note")).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    expect(walletAsks).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("with no wallet in view, the Wallet tab opens it over the page", async ({ page, errors }, info) => {
    await mockMarketLists(page, marketLists());
    await mockWallet(page, SIMPLE, exampleReport());
    await mockWallet(page, MESSY, messyLive());
    await page.goto("/check");
    await expect(page.getByTestId("ask-card")).toBeVisible();
    const tab = firstVisible(page.getByRole("button", { name: "Wallet", exact: true }));
    await expect(tab).toHaveAttribute("aria-haspopup", "dialog");
    const h = (await tab.boundingBox())!.height;
    expect(h).toBeGreaterThanOrEqual(44);
    await tab.click();
    await expect(dialog(page)).toBeVisible();
    await expect(page).toHaveURL(/\/check$/);
    await page.keyboard.press("Escape");
    await expect(tab).toBeFocused();
    if (info.project.name === "desktop") {
      await sidebar(page).getByRole("button", { name: "Check a wallet" }).click();
      await expect(dialog(page)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("the wallet menu's Check another wallet opens it in place of the menu, over the report", async ({
    page,
    errors,
  }, info) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await mockWallet(page, SIMPLE, exampleReport());
    await mockWallet(page, MESSY, messyLive());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "hero-value")).toBeVisible();
    const opener = visible(page, info.project.name === "desktop" ? "sidebar-wallet" : "wallet-chip");
    await opener.click();
    await page.getByTestId("wallet-menu").getByRole("button", { name: "Check another wallet" }).click();
    await expect(dialog(page)).toBeVisible();
    await expect(page.getByTestId("wallet-menu")).toBeHidden();
    await expect(page.locator("dialog[open]")).toHaveAttribute("data-swap", "");
    await expect(field(page)).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    await expectNoSeriousA11y(page);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await expect(opener).toBeFocused();
    expect(errors).toEqual([]);
  });
});

test.describe("/w without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("lands on the landing, with no app shell", async ({ page }) => {
    const res = await page.goto("/w");
    expect(res?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/");
    await expect(page.getByTestId("s1")).toBeVisible();
    await expect(sidebar(page)).toHaveCount(0);
  });
});
