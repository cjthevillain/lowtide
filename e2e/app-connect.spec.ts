/**
 * Wallet connect: no wallet code loads until the first tap on "Connect wallet"; the sheet then lists wallets. On
 * iPhone (the mobile project's user agent) the wallets open Lowtide inside their own app by deep link; on a computer
 * without a wallet extension they link to the wallet's site. Nothing is signed.
 */
import type { Locator, Page } from "@playwright/test";
import { expect, expectNoSeriousA11y, test } from "./fixtures";
import { mockLanding } from "./landing-mock";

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
 * have no accounts and never sign.
 */
async function stubWallets(page: Page, wallets: { name: string; icon: string }[]) {
  await page.addInitScript((list) => {
    for (const { name, icon } of list) {
      const wallet = {
        version: "1.0.0",
        name,
        icon,
        chains: ["solana:mainnet"],
        accounts: [],
        features: {
          "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [] }) },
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
  await page.goto("/w");
  await page.waitForLoadState("networkidle");
  expect(scripts.size).toBeGreaterThan(0);
  expect([...scripts.values()].some(Boolean), "wallet code loaded before the tap").toBe(false);
  const before = scripts.size;

  await page.getByRole("button", { name: "Connect wallet" }).click();
  const sheet = page.getByRole("dialog", { name: "Connect wallet" });
  await expect(sheet).toBeVisible();
  await expect.poll(() => scripts.size).toBeGreaterThan(before);
  await expect.poll(() => [...scripts.values()].some(Boolean)).toBe(true);

  const wallets = sheet.getByRole("list", { name: "Wallets" });
  for (const name of ["Phantom", "Solflare", "Backpack"])
    await expect(wallets.getByRole("link", { name: new RegExp(name) })).toBeVisible();
  if (info.project.name === "mobile") {
    // iPhone: each link opens this page inside the wallet's own browser.
    const phantom = wallets.getByRole("link", { name: /Phantom/ });
    await expect(phantom).toContainText("Open in app");
    const href = (await phantom.getAttribute("href"))!;
    expect(href.startsWith("https://phantom.app/ul/browse/")).toBe(true);
    expect(decodeURIComponent(href)).toContain("/w");
    await expect(sheet).toContainText("On iPhone, wallets connect inside their own app.");
  } else {
    await expect(wallets.getByRole("link", { name: /Phantom/ })).toHaveAttribute("href", "https://phantom.app/");
    await expect(wallets.getByRole("link", { name: /Phantom/ })).toContainText("Not installed");
  }
  await expect(sheet).toContainText("Connecting reads your address only. Lowtide never asks you to sign.");
  await expectNoSeriousA11y(page);

  await sheet.getByRole("button", { name: "Paste an address instead" }).click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/w$/);
  expect(errors).toEqual([]);
});

test("the landing nav opens the same connect sheet, loading its code only on the tap", async ({ page, errors }) => {
  await mockLanding(page);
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
  await expect(page).toHaveURL(/\/w$/);
  expect(errors).toEqual([]);
});

test("each wallet we name shows its own logo, a file from this origin, not a letter", async ({
  page,
  errors,
}, info) => {
  const csp = await watchCsp(page);
  await page.goto("/w");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  const sheet = page.getByRole("dialog", { name: "Connect wallet" });
  const wallets = sheet.getByRole("list", { name: "Wallets" });
  // iPhone (the mobile project's user agent): "Open in app". A computer without a wallet: "Not installed".
  const state = info.project.name === "mobile" ? "Open in app" : "Not installed";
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
  await page.goto("/w");
  await page.getByRole("button", { name: "Connect wallet" }).click();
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
