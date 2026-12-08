/**
 * The clean-up card and the sheet it opens print the same figures: what a plain close can close, as the engine counts
 * it. The test wallet has three empty accounts, one of them a Token-2022 account that still holds withheld transfer
 * fees, so a plain close takes two. TEST DATA on route mocks.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { rentAtSolPrice, walletReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import type { WalletReport } from "../../src/contracts";

/** The card's figures, then the sheet's, for a report. */
async function figures(page: Page, r: WalletReport) {
  await mockWallet(page, TEST_WALLET, r);
  await page.goto(`/w/${TEST_WALLET}`);
  const card = page.getByTestId("cleanup-card");
  const cardText = (await card.textContent())!.replace(/\s+/g, " ");
  await card.click();
  const sheet = page.getByRole("dialog", { name: "Clean up" });
  const back = (await sheet.getByTestId("cleanup-back").textContent())!.replace(/\s+/g, " ");
  return { cardText, back, sheet };
}

test.describe("clean-up with an account that holds withheld fees", () => {
  test("in dollars: the card and the sheet count the same two accounts and the same rent", async ({ page, errors }) => {
    const r = rentAtSolPrice(walletReport(), 200);
    const c = r.cleanup as Extract<WalletReport["cleanup"], { emptyAccounts: number }>;
    const usd = `$${((Number(c.closableLamports) / 1e9) * 200).toFixed(2)}`;
    const { cardText, back, sheet } = await figures(page, r);
    expect(cardText).toContain(`2 empty accounts`);
    expect(cardText).toContain(`About ${usd} back`);
    expect(back).toBe(`Close 2 empty accounts · about ${usd} back`);
    await expect(sheet.getByTestId("withheld-note")).toContainText("1 account is left out");
    expect(errors).toEqual([]);
  });

  test("in SOL when SOL's price is not known: the same rent in SOL on both", async ({ page, errors }) => {
    const { cardText, back } = await figures(page, walletReport());
    // 4,078,560 lamports.
    expect(cardText).toContain("2 empty accounts");
    expect(cardText).toContain("About 0.004078 SOL back");
    expect(back).toBe("Close 2 empty accounts · about 0.004078 SOL back");
    expect(errors).toEqual([]);
  });
});
