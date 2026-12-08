/**
 * A token address pasted into Check's field before the page's script has loaded (a slow phone) is kept when the page
 * comes alive, and Check then looks that token up. Every /api answer is a route mock with TEST DATA from app-data.ts.
 */
import { expect, test } from "../fixtures";
import { exampleReport, marketLists, roundTrip, tokenInfo } from "../support/app-data";
import { mockCheck, mockMarketLists, mockTokenInfo } from "../support/app-mock";
import { openWithoutScripts } from "../support/held-scripts";

const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;

test("a token address pasted before the script loads is kept, and Check looks it up", async ({ page, errors }) => {
  await mockMarketLists(page, marketLists());
  await mockCheck(page, (usd: number) => roundTrip(usd));
  await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
  const alive = await openWithoutScripts(page, "/check");
  const field = page.getByTestId("ask-card").getByRole("textbox", { name: "Token address" });
  await field.fill(DELIA);
  await alive("#ask-mint-field");
  await expect(field).toHaveValue(DELIA);
  await expect(page.getByTestId("mint-check")).toHaveAttribute("data-state", "primary");
  await page.getByTestId("mint-check").click();
  await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&usd=100$`));
  expect(errors).toEqual([]);
});
