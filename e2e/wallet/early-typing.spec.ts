/**
 * An address pasted into the start page's field before the page's script has loaded (a slow phone) is kept when the
 * page comes alive: the button turns on and opens the wallet. TEST DATA: the test wallet; its report is not needed.
 */
import { TEST_WALLET, expect, test } from "../fixtures";
import { openWithoutScripts } from "../support/held-scripts";

test("an address pasted before the script loads is kept, turns Check wallet on and opens the wallet", async ({
  page,
}) => {
  const alive = await openWithoutScripts(page, "/w");
  const field = page.getByLabel("Solana address");
  await field.fill(TEST_WALLET);
  await alive('input[aria-label="Solana address"]');
  await expect(field).toHaveValue(TEST_WALLET);
  const go = page.getByRole("button", { name: "Check wallet" });
  await expect(go).not.toHaveAttribute("aria-disabled", "true");
  await go.click();
  await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
});
