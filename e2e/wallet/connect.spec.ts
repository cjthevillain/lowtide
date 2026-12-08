/**
 * Wallet connect: no wallet code loads until the first tap on "Connect wallet"; the sheet then lists wallets. On
 * iPhone (the mobile project's user agent) the wallets open Lowtide inside their own app by deep link; on a computer
 * without a wallet extension they link to the wallet's site. Nothing is signed.
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from "../fixtures";
import { mockLanding } from "../support/landing-mock";
import { exampleReport, walletReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import { messyLive } from "../support/messy-data";
import { EXAMPLE_ADDRESS } from "../../src/contracts/constants";

/** Same-origin scripts the page has loaded so far, with whether their code carries the wallet host. */
function trackScripts(page: Page) {
  const scripts = new Map<string, boolean>();
  page.on("response", async (res) => {
    const url = res.url();
    if (res.request().resourceType() !== "script" || !url.startsWith(new URL(page.url() || "http://127.0.0.1").origin))
      return;
    const body = await res.text().catch(() => "");
    scripts.set(url, body.includes("Mobile Wallet Adapter"));
  });
  return scripts;
}

/** The landing, with both example baskets answered (Check a wallet's cards ask for them); returns the nav's Connect. */
async function landingConnect(page: Page) {
  await mockLanding(page);
  await mockWallet(page, "example-messy", messyLive());
  await page.goto("/");
  return page.getByRole("navigation", { name: "Site" }).getByRole("button", { name: "Connect wallet" });
}

/** The wallets the sheet names when they are not installed. */
const KNOWN = ["Phantom", "Solflare", "Backpack"];

/** A wallet's own icon, as a wallet hands it over (a data: URI). TEST DATA. */
const OWN_ICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#7a7a7a"/></svg>')}`;

/** The row has one image, 32 x 32 and loaded, and it is a file from this page's origin (not a data: URI). */
async function expectOwnLogo(page: Page, row: Locator) {
  const img = row.locator("img");
  await expect(img).toHaveCount(1);
  await expect(img).toHaveAttribute("alt", "");
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0))).toBeGreaterThan(0);
  const src = await img.evaluate((i: HTMLImageElement) => i.currentSrc);
  expect(new URL(src).origin).toBe(new URL(page.url()).origin);
  // Layout size (the sheet may still be sliding in, which scales its bounding box).
  expect(await img.evaluate((i: HTMLImageElement) => [i.offsetWidth, i.offsetHeight])).toEqual([32, 32]);
}

/** CSP violations from the start of the document, and CSP lines in the console. */
async function watchCsp(page: Page) {
  const console: string[] = [];
  page.on("console", (m) => {
    if (/content.security.policy/i.test(m.text())) console.push(m.text());
  });
  await page.addInitScript(() => {
    const list: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = list;
    document.addEventListener("securitypolicyviolation", (e) => list.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return { console, violations: () => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp) };
}

/**
 * Wallet Standard wallets announced before the page's own code runs, as a browser extension does. TEST DATA: they
 * never sign; one with `connectsAs` hands over that address (a generated key whose 32 bytes are all `byte`) when asked
 * to connect, the others have no accounts.
 */
async function stubWallets(
  page: Page,
  wallets: { name: string; icon: string; connectsAs?: { address: string; byte: number } }[],
) {
  await page.addInitScript((list) => {
    for (const { name, icon, connectsAs } of list) {
      const accounts: unknown[] = [];
      const wallet = {
        version: "1.0.0",
        name,
        icon,
        chains: ["solana:mainnet"],
        get accounts() {
          return accounts;
        },
        features: {
          "standard:connect": {
            version: "1.0.0",
            connect: async () => {
              if (connectsAs && !accounts.length)
                accounts.push({
                  address: connectsAs.address,
                  publicKey: new Uint8Array(32).fill(connectsAs.byte),
                  chains: ["solana:mainnet"],
                  features: [],
                });
              return { accounts };
            },
          },
          "standard:events": { version: "1.0.0", on: () => () => {} },
          "solana:signTransaction": {
            version: "1.0.0",
            supportedTransactionVersions: ["legacy", 0],
            signTransaction: async () => [],
          },
        },
      };
      const register = (api: { register: (w: unknown) => void }) => api.register(wallet);
      window.addEventListener("wallet-standard:app-ready", (e) => register((e as CustomEvent).detail));
      window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
    }
  }, wallets);
}

/** How far the page, and the sheet itself, scroll sideways (0 when they do not). */
const sideways = (page: Page, sheet: Locator) =>
  Promise.all([
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    sheet.evaluate((d) => d.scrollWidth - d.clientWidth),
  ]);

test("the wallet code loads on the first tap only, and the sheet reads the address only", async ({
  page,
  errors,
}, info) => {
  const scripts = trackScripts(page);
  const connect = await landingConnect(page);
  await page.waitForLoadState("networkidle");
  expect(scripts.size).toBeGreaterThan(0);
  expect([...scripts.values()].some(Boolean), "wallet code loaded before the tap").toBe(false);
  const before = scripts.size;

  await connect.click();
  const sheet = page.getByRole("dialog", { name: "Connect wallet" });
  await expect(sheet).toBeVisible();
  await expect.poll(() => scripts.size).toBeGreaterThan(before);
  await expect.poll(() => [...scripts.values()].some(Boolean)).toBe(true);

  const wallets = sheet.getByRole("list", { name: "Wallets" });
  for (const name of ["Phantom", "Solflare", "Backpack"])
    await expect(wallets.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  if (info.project.name.startsWith("mobile")) {
    // iPhone: each link opens this page inside the wallet's own browser.
    const phantom = wallets.getByRole("link", { name: /Phantom/ });
    await expect(phantom).toContainText("Open in app");
    const href = (await phantom.getAttribute("href"))!;
    expect(href.startsWith("https://phantom.app/ul/browse/")).toBe(true);
    expect(decodeURIComponent(href)).toContain(`${new URL(page.url()).origin}/`);
    await expect(sheet).toContainText("On iPhone, wallets connect inside their own app.");
  } else {
    await expect(wallets.getByRole("link", { name: /Phantom/ })).toHaveAttribute("href", "https://phantom.app/");
    await expect(wallets.getByRole("link", { name: /Phantom/ })).toContainText("Not installed");
  }
  await expect(sheet).toContainText("Connecting reads your address only. Lowtide never asks you to sign.");
  await expectNoSeriousA11y(page);

  // Pasting happens in Check a wallet, in place of this sheet, on the same page.
  await sheet.getByRole("button", { name: "Paste an address instead" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Check a wallet" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});

test("the landing nav opens the same connect sheet, loading its code only on the tap", async ({ page, errors }) => {
  await mockLanding(page);
  await mockWallet(page, "example-messy", messyLive());
  const scripts = trackScripts(page);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  expect([...scripts.values()].some(Boolean), "wallet code loaded before the tap").toBe(false);
  const nav = page.getByRole("navigation", { name: "Site" });
  await nav.getByRole("button", { name: "Connect wallet" }).click();
  const sheet = page.getByRole("dialog", { name: "Connect wallet" });
  await expect(sheet).toBeVisible();
  await expect.poll(() => [...scripts.values()].some(Boolean)).toBe(true);
  await expect(sheet.getByRole("list", { name: "Wallets" }).getByRole("link", { name: /Phantom/ })).toBeVisible();
  for (const name of KNOWN)
    await expectOwnLogo(
      page,
      sheet.getByRole("list", { name: "Wallets" }).getByRole("link", { name: new RegExp(name) }),
    );
  await expect(sheet).toContainText("Connecting reads your address only. Lowtide never asks you to sign.");
  await sheet.getByRole("button", { name: "Paste an address instead" }).click();
  await expect(page.getByRole("dialog", { name: "Check a wallet" })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});

test("each wallet we name shows its own logo, a file from this origin, not a letter", async ({
  page,
  errors,
}, info) => {
  const csp = await watchCsp(page);
  await (await landingConnect(page)).click();
  const sheet = page.getByRole("dialog", { name: "Connect wallet" });
  const wallets = sheet.getByRole("list", { name: "Wallets" });
  // iPhone (the mobile project's user agent): "Open in app". A computer without a wallet: "Not installed".
  const state = info.project.name.startsWith("mobile") ? "Open in app" : "Not installed";
  for (const name of KNOWN) {
    const row = wallets.getByRole("link", { name: new RegExp(name) });
    await expectOwnLogo(page, row);
    // The logo, the name and the state, and no letter tile.
    await expect(row).toHaveText(new RegExp(`^\\s*${name}\\s*${state}\\s*$`));
  }
  expect(await sideways(page, sheet)).toEqual([0, 0]);
  await expectNoSeriousA11y(page);
  expect(await csp.violations()).toEqual([]);
  expect(csp.console).toEqual([]);
  expect(errors).toEqual([]);
});

test("a detected wallet keeps its own icon; one without an icon gets our logo, or a letter when we do not know it", async ({
  page,
  errors,
}) => {
  await stubWallets(page, [
    { name: "Test Wallet", icon: OWN_ICON },
    { name: "Solflare", icon: "" },
    { name: "Other Wallet", icon: "" },
  ]);
  const csp = await watchCsp(page);
  await (await landingConnect(page)).click();
  const sheet = page.getByRole("dialog", { name: "Connect wallet" });
  const wallets = sheet.getByRole("list", { name: "Wallets" });

  const own = wallets.getByRole("button", { name: /Test Wallet/ });
  await expect(own).toContainText("Detected");
  await expect(own.locator("img")).toHaveAttribute("src", OWN_ICON);
  await expect
    .poll(() => own.locator("img").evaluate((i: HTMLImageElement) => (i.complete ? i.naturalWidth : 0)))
    .toBeGreaterThan(0);

  const solflare = wallets.getByRole("button", { name: /Solflare/ });
  await expect(solflare).toContainText("Detected");
  await expectOwnLogo(page, solflare);
  await expect(wallets.getByRole("link", { name: /Solflare/ })).toHaveCount(0);

  const other = wallets.getByRole("button", { name: /Other Wallet/ });
  await expect(other.locator("img")).toHaveCount(0);
  await expect(other).toHaveText(/^\s*O\s*Other Wallet\s*Detected\s*$/);

  for (const name of ["Phantom", "Backpack"])
    await expectOwnLogo(page, wallets.getByRole("link", { name: new RegExp(name) }));
  expect(await sideways(page, sheet)).toEqual([0, 0]);
  await expectNoSeriousA11y(page);
  expect(await csp.violations()).toEqual([]);
  expect(errors).toEqual([]);
});

test("connecting again with the wallet that is already connected resolves at once (test data)", async ({
  page,
  errors,
}, info) => {
  await stubWallets(page, [{ name: "Test Wallet", icon: OWN_ICON, connectsAs: { address: TEST_WALLET, byte: 7 } }]);
  await mockWallet(page, TEST_WALLET, walletReport());
  await mockWallet(page, EXAMPLE_ADDRESS, exampleReport());
  await (await landingConnect(page)).click();
  const sheet = page.getByRole("dialog", { name: "Connect wallet" });
  await sheet.getByRole("button", { name: /Test Wallet/ }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
  await expect(sheet).toBeHidden();

  // Another wallet in view; Connect again from its menu, and the same wallet: the sheet hands back the address.
  await page.goto(`/w/${EXAMPLE_ADDRESS}`);
  const opener = page.getByTestId(info.project.name.startsWith("mobile") ? "wallet-chip" : "sidebar-wallet");
  await opener.locator("visible=true").first().click();
  await page.getByTestId("wallet-menu").getByRole("button", { name: "Connect wallet" }).click();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: /Test Wallet/ }).click();
  await expect(sheet).toBeHidden({ timeout: 5000 });
  await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
  expect(errors).toEqual([]);
});
