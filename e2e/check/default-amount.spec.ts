/**
 * Check quotes $100 at once on every way in: a token address opened as a wallet, a token pasted on the starting screen
 * (once its info is in), and a link without an amount; "Change the amount" stays on the amount step and asks for no
 * second quote. Every /api answer is a route mock with TEST DATA from app-data.ts.
 */
import { expect, settled, test } from "../fixtures";
import { apiError, exampleReport, marketLists, roundTrip, tokenInfo } from "../support/app-data";
import { mockCheck, mockMarketLists, mockTokenInfo, mockWallet } from "../support/app-mock";

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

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
    if (!info.project.name.startsWith("mobile")) return;
    // The verdict comes with the result, under the round trip.
    const verdict = page.getByTestId("check-verdict").locator("visible=true");
    await expect(verdict).toHaveCount(1);
    const trip = (await page.getByTestId("round-trip").boundingBox())!;
    expect((await verdict.boundingBox())!.y).toBeGreaterThanOrEqual(trip.y + trip.height);
    await page.getByRole("button", { name: "Change the amount" }).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&step=amount$`));
    await expect(page.getByTestId("amount")).toHaveText("$100");
    // A new quote would be asked for as the amount step renders; by the time the page is at rest it would be here.
    await settled(page);
    expect(asked).toHaveLength(1);
  });
});
