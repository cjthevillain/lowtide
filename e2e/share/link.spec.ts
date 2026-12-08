/**
 * A share link stays as it was shared: "/s/33?example=1" keeps "example=1" in the address bar (the router used to write
 * it back as "example=%221%22"), through clicks on the page and a trip away and back. The older "%221%22" form still
 * opens the same page, and is written back as "example=1". The social image and its link carry the same plain mark.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";

const search = (page: Page) => new URL(page.url()).search;

/** The address form checks the address in the browser: once it answers, the app has hydrated. */
async function hydrated(page: Page) {
  const form = page.locator("#check-yours");
  await form.getByRole("textbox").fill("not-a-wallet");
  await form.getByRole("button", { name: "See my real value" }).click();
  await expect(form.getByRole("alert").filter({ hasText: "That is not a Solana address." })).toBeVisible();
}

test.describe("share link query", () => {
  test('"/s/33?example=1" keeps "example=1" after the page loads, through its links and a trip away and back', async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/s/33?example=1");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This example basket is 33% real.");
    await hydrated(page);
    expect(search(page)).toBe("?example=1");

    // Through the page: the skip link, "What’s yours?" down to the address form.
    const skip = page.getByRole("link", { name: "Skip to content" });
    await skip.focus();
    await skip.press("Enter");
    await expect(page).toHaveURL(/\/s\/33\?example=1#main$/);
    await page.getByRole("link", { name: "What’s yours?" }).click();
    await expect(page).toHaveURL(/\/s\/33\?example=1#check-yours$/);

    // Away (a link the router follows) and back.
    await page.getByRole("link", { name: "How we calculate" }).locator("visible=true").first().click();
    await expect(page).toHaveURL(/\/how$/);
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This example basket is 33% real.");
    await expect(page).toHaveURL(/\/s\/33\?example=1(#check-yours)?$/);
    expect(search(page)).toBe("?example=1");
    expect(page.url()).not.toContain("%22");
    expect(errors).toEqual([]);
  });

  test('the older "%221%22" form opens the same page and is written back as "example=1"; "about=1" stays as it is', async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/s/33?example=%221%22");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This example basket is 33% real.");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /\/api\/og\/share\/33\?example=1$/,
    );
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", /\/s\/33\?example=1$/);
    await hydrated(page);
    await expect(page).toHaveURL(/\/s\/33\?example=1$/);

    await page.goto("/s/100?about=1");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is ≈100% real.");
    await hydrated(page);
    expect(search(page)).toBe("?about=1");
    await page.goto("/s/100?example=%221%22&about=%221%22");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This example basket is ≈100% real.");
    await hydrated(page);
    expect(search(page)).toBe("?example=1&about=1");
    expect(errors).toEqual([]);
  });
});
