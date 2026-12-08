/**
 * Check before you buy keeps its steps in the URL, so the browser's Back and Forward move between results. The amount
 * in the field always matches the result on screen: Back to an earlier amount shows that amount, not the last one
 * typed. TEST DATA (mocked token info and round trips).
 */
import { expect, test } from "../fixtures";
import { exampleReport, roundTrip, tokenInfo } from "../support/app-data";
import { mockCheck, mockTokenInfo } from "../support/app-mock";

const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;

test("Back and Forward between two results keep the amount and the result together", async ({
  page,
  errors,
  isMobile,
}) => {
  await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
  await mockCheck(page, (usd: number) => roundTrip(usd));
  await page.goto(`/check?mint=${DELIA}&usd=100`);
  const result = page.getByTestId("round-trip");
  const putIn = result.getByRole("heading", { level: 2 }).first();
  await expect(putIn).toContainText("Put in $100");

  // A second result, at $500.
  if (isMobile) await page.getByRole("button", { name: "Change the amount" }).click();
  await page.getByRole("group", { name: "Quick amounts" }).getByRole("button", { name: "$500" }).click();
  await page.getByTestId("review").click();
  await expect(page).toHaveURL(/usd=500/);
  await expect(putIn).toContainText("Put in $500");

  // Back to the first result: its own amount, in the field and in the result.
  await page.goBack();
  if (isMobile) await page.goBack();
  await expect(page).toHaveURL(/usd=100$/);
  await expect(putIn).toContainText("Put in $100");
  if (isMobile) {
    // Phones: the amount step opened from this result starts from its amount.
    await page.getByRole("button", { name: "Change the amount" }).click();
    await expect(page.getByTestId("amount")).toHaveText("$100");
  } else {
    const field = page.getByRole("textbox", { name: "You put in" });
    await expect(field).toHaveValue("100");
    await page.goForward();
    await expect(page).toHaveURL(/usd=500$/);
    await expect(putIn).toContainText("Put in $500");
    await expect(field).toHaveValue("500");
  }
  expect(errors).toEqual([]);
});
