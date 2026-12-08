/**
 * An address pasted into the landing's ask box before the page's script has loaded (a slow phone) is kept when the
 * page comes alive, and the go button then opens it. TEST DATA: the test wallet; its report is not needed.
 */
import { TEST_WALLET, expect, test } from "../fixtures";
import { openWithoutScripts } from "../support/held-scripts";
import { mockLanding } from "../support/landing-mock";

test("an address pasted before the script loads is kept and opens its wallet", async ({ page, errors }) => {
  await mockLanding(page);
  const alive = await openWithoutScripts(page, "/");
  const field = page.locator("#sg-ask-hero");
  await field.fill(TEST_WALLET);
  await alive("#sg-ask-hero");
  await expect(field).toHaveValue(TEST_WALLET);
  await page.getByRole("button", { name: "See my real value" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
  expect(errors).toEqual([]);
});
