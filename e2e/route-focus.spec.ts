/**
 * Keyboard and landmarks across the app pages: the focus lands on the new page's heading (or the token panel's) after
 * a move, so the next Tab reaches the page's first control in a few presses; Esc closes the token side panel and the
 * focus goes back to the row that opened it; on phones nothing sits outside a landmark; and Check quotes $100 at once
 * on every way in. Every /api answer is a route mock with TEST DATA from app-data.ts.
 */
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, settled, test } from "./fixtures";
import { apiError, exampleReport, marketLists, roundTrip, tokenDetail, tokenInfo, walletReport } from "./app-data";
import { mockCheck, mockMarketLists, mockToken, mockTokenInfo, mockWallet } from "./app-mock";

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

/** What has the focus: its tag, its text, and whether it is a slider or sits in the token panel. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return {
      tag: el?.tagName ?? "",
      text: (el?.textContent ?? "").trim(),
      href: el?.getAttribute("href") ?? "",
      role: el?.getAttribute("role") ?? "",
      inPanel: !!el?.closest('[data-testid="token-panel"]'),
    };
  });

/** Tab until `done` says the focus is there; the number of presses (fails past `max`). */
async function tabsTo(page: Page, done: (f: Awaited<ReturnType<typeof focused>>) => boolean, max: number) {
  for (let n = 1; n <= max; n++) {
    await page.keyboard.press("Tab");
    if (done(await focused(page))) return n;
  }
  throw new Error(`not reached in ${max} Tabs (focus on ${JSON.stringify(await focused(page))})`);
}

async function openWallet(page: Page) {
  const r = walletReport();
  await mockWallet(page, r.address, r);
  await mockToken(page, mintOf("DELIA"), tokenDetail(r, "DELIA"));
  await page.goto(`/w/${r.address}`);
  await expect(page.getByTestId("holding-row").first()).toBeVisible();
  await settled(page);
  return r;
}

test.describe("focus after a move to another page", () => {
  test("wallet to token and back: the token's heading, a few Tabs to the sell slider, and Esc back to the row (desktop)", async ({
    page,
    errors,
  }, info) => {
    test.skip(info.project.name !== "desktop", "the side panel is from 1280 px");
    const r = await openWallet(page);
    const delia = mintOf("DELIA");
    const row = page.locator(`[data-testid="token-name"][href$="/t/${delia}"]`);
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/t/${delia}$`));
    await expect.poll(async () => (await focused(page)).tag).toBe("H1");
    expect(await focused(page)).toMatchObject({ inPanel: true, text: expect.stringContaining("Delia") });
    const toSlider = await tabsTo(page, (f) => f.role === "slider", 12);
    expect(toSlider).toBeLessThanOrEqual(6);
    // Esc closes the panel; the focus is back on the row it was opened from.
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(new RegExp(`/w/${r.address}$`));
    await expect.poll(async () => (await focused(page)).href).toMatch(new RegExp(`/t/${delia}$`));
    // So is the panel's Close button.
    await row.focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await focused(page)).tag).toBe("H1");
    await page.getByRole("link", { name: "Close the token panel" }).click();
    await expect.poll(async () => (await focused(page)).href).toMatch(new RegExp(`/t/${delia}$`));
    expect(errors).toEqual([]);
  });

  test("wallet to token on a phone: the token's heading, then a few Tabs to the sell slider", async ({
    page,
    errors,
  }, info) => {
    test.skip(info.project.name !== "mobile", "phone layout");
    await openWallet(page);
    const delia = mintOf("DELIA");
    await page.locator(`a[data-testid="holding-row"][href$="/t/${delia}"]`).focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await focused(page)).tag).toBe("H1");
    expect((await focused(page)).text).toContain("Delia");
    expect(await tabsTo(page, (f) => f.role === "slider", 14)).toBeLessThanOrEqual(8);
    expect(errors).toEqual([]);
  });

  test("Check, Watch and How from the navigation: each page's heading, then its first control", async ({
    page,
  }, info) => {
    await mockMarketLists(page, marketLists());
    await openWallet(page);
    const nav = page.getByRole("navigation", { name: info.project.name === "desktop" ? "Main" : "Tabs" });
    await nav.getByRole("link", { name: "Check" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/check$/);
    await expect.poll(async () => focused(page)).toMatchObject({ tag: "H1", text: "Check before you buy" });
    expect(await tabsTo(page, (f) => f.tag === "INPUT", 6)).toBeLessThanOrEqual(3);

    await nav.getByRole("link", { name: "Watch" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/watch$/);
    await expect.poll(async () => focused(page)).toMatchObject({ tag: "H1", text: "Watch" });

    if (info.project.name === "desktop") {
      await page
        .getByRole("complementary", { name: "Sidebar" })
        .getByRole("link", { name: "How we calculate" })
        .focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/how$/);
      await expect.poll(async () => focused(page)).toMatchObject({ tag: "H1", text: "How we calculate" });
    }
  });

  test("into the wallet: its heading, then the first token in a few Tabs", async ({ page }) => {
    await mockMarketLists(page, marketLists());
    const r = await openWallet(page);
    await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
    await expect(page).toHaveURL(/\/check$/);
    await page.getByRole("link", { name: "Wallet", exact: true }).locator("visible=true").first().click();
    await expect(page).toHaveURL(new RegExp(`/w/${r.address}$`));
    await expect.poll(async () => (await focused(page)).tag).toBe("H1");
    await settled(page);
    expect(await tabsTo(page, (f) => /\/t\//.test(f.href), 20)).toBeLessThanOrEqual(10);
  });
});

test.describe("landmarks on phones", () => {
  test("wallet, token, Check and Watch: nothing outside a landmark (axe region rule)", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "the phone foot row");
    const r = await openWallet(page);
    await mockMarketLists(page, marketLists());
    for (const path of [`/w/${r.address}`, `/w/${r.address}/t/${mintOf("DELIA")}`, "/check", "/watch"]) {
      await page.goto(path);
      await expect(page.locator("#main h1").first()).toBeAttached();
      await settled(page);
      const { violations } = await new AxeBuilder({ page: page as never }).withRules(["region"]).analyze();
      expect(
        violations.flatMap((v) => v.nodes.map((n) => n.target.join(" "))),
        path,
      ).toEqual([]);
    }
  });
});

test.describe("Check quotes $100 at once", () => {
  test("a token address opened as a wallet: Check at $100, quoted, with the note", async ({ page, errors }) => {
    const DELIA = mintOf("DELIA");
    await mockWallet(page, DELIA, apiError.notAWallet);
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    const asked = await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.goto(`/w/${DELIA}`);
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&usd=100$`));
    await expect(page.getByTestId("mint-note")).toBeVisible();
    await expect.poll(() => asked).toEqual([`/api/check?mint=${DELIA}&usd=100`]);
    await expect(page.getByTestId("round-trip").getByRole("heading", { level: 2 }).first()).toContainText(
      "Put in $100",
    );
    expect(errors).toEqual([]);
  });

  test("a token pasted on the starting screen: quoted at $100 once its info is in", async ({ page }) => {
    const DELIA = mintOf("DELIA");
    await mockMarketLists(page, marketLists());
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    const asked = await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.goto("/check");
    const field = page.getByTestId("ask-card").getByRole("textbox", { name: "Token address" });
    await field.fill(DELIA);
    await field.press("Enter");
    await expect.poll(() => asked).toEqual([`/api/check?mint=${DELIA}&usd=100`]);
    await expect(page.getByTestId("round-trip").getByRole("heading", { level: 2 }).first()).toContainText(
      "Put in $100",
    );
  });

  test('a link without an amount is quoted at $100; "Change the amount" stays on the amount step (phone)', async ({
    page,
  }, info) => {
    const DELIA = mintOf("DELIA");
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    const asked = await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.goto(`/check?mint=${DELIA}`);
    await expect.poll(() => asked).toEqual([`/api/check?mint=${DELIA}&usd=100`]);
    if (info.project.name !== "mobile") return;
    // The verdict comes with the result, under the round trip.
    const verdict = page.getByTestId("check-verdict").locator("visible=true");
    await expect(verdict).toHaveCount(1);
    const trip = (await page.getByTestId("round-trip").boundingBox())!;
    expect((await verdict.boundingBox())!.y).toBeGreaterThanOrEqual(trip.y + trip.height);
    await page.getByRole("button", { name: "Change the amount" }).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&step=amount$`));
    await expect(page.getByTestId("amount")).toHaveText("$100");
    await page.waitForTimeout(500);
    expect(asked).toHaveLength(1);
  });
});
