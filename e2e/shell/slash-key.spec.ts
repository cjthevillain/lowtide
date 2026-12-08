/**
 * "/" goes to the page's address field (the landing's ask box, the wallet start form, Check's token field) and selects
 * what is in it, except while typing, with a dialog open or with Ctrl, Alt or Command held. The "/" hint shows at the
 * field's right end on a device with a fine pointer that hovers, while the field is empty and not focused.
 */
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { marketLists } from "../support/app-data";
import { mockMarketLists } from "../support/app-mock";

const PAGES: { path: string; field: (page: Page) => Locator }[] = [
  { path: "/", field: (page) => page.getByRole("textbox", { name: "Solana address" }) },
  { path: "/w", field: (page) => page.getByRole("textbox", { name: "Solana address" }) },
  { path: "/check", field: (page) => page.getByTestId("mint-field").first() },
];

const hintOf = (field: Locator) => field.locator("xpath=..").getByTestId("slash-hint");

async function open(page: Page, path: string) {
  await mockMarketLists(page, marketLists());
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

test.describe("the / key", () => {
  for (const { path, field } of PAGES) {
    test(`${path}: focuses the field and selects its text`, async ({ page, errors }) => {
      await open(page, path);
      const input = field(page);
      await expect(input).toHaveAttribute("aria-keyshortcuts", "/");
      // The server draws the field before the app's code has taken the key over (later in WebKit than the network going
      // quiet): press until it does. A "/" pressed before then goes nowhere, as nothing has focus.
      await expect(async () => {
        await page.keyboard.press("/");
        await expect(input).toBeFocused({ timeout: 500 });
      }).toPass();
      await expect(input).toHaveValue("");
      await input.fill("not an address");
      await input.blur();
      await page.keyboard.press("/");
      await expect(input).toBeFocused();
      expect(await input.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 14]);
      await expect(input).toHaveValue("not an address");
      expect(errors).toEqual([]);
    });
  }

  test("not while typing, with a dialog open, or with a modifier held", async ({ page }) => {
    await open(page, "/w");
    const input = PAGES[1]!.field(page);
    // Typing in the field itself: "/" is just a character.
    await input.focus();
    await page.keyboard.press("/");
    await expect(input).toHaveValue("/");
    await input.fill("");
    // Typing somewhere else.
    await page.evaluate(() => {
      const t = document.createElement("textarea");
      t.id = "other";
      t.setAttribute("aria-label", "Other");
      document.body.append(t);
      t.focus();
    });
    await page.keyboard.press("/");
    await expect(page.locator("#other")).toBeFocused();
    await expect(page.locator("#other")).toHaveValue("/");
    await page.locator("#other").evaluate((el) => el.remove());
    // Modifiers.
    for (const key of ["Control+/", "Alt+/", "Meta+/"]) {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press(key);
      await expect(input, key).not.toBeFocused();
    }
    // An open dialog.
    await page.evaluate(() => {
      const d = document.createElement("dialog");
      d.id = "open-dialog";
      d.textContent = "A dialog";
      document.body.append(d);
      d.show();
      (document.activeElement as HTMLElement | null)?.blur();
    });
    await page.keyboard.press("/");
    await expect(input).not.toBeFocused();
    await page.evaluate(() => document.getElementById("open-dialog")!.remove());
    await page.keyboard.press("/");
    await expect(input).toBeFocused();
  });

  test("the hint: on a hover device while the field is empty and not focused; never on a phone", async ({
    page,
  }, info) => {
    for (const { path, field } of PAGES) {
      await open(page, path);
      const input = field(page);
      const hint = hintOf(input);
      await expect(hint).toHaveAttribute("aria-hidden", "true");
      if (info.project.name !== "desktop") {
        await expect(hint).toBeHidden();
        continue;
      }
      await expect(hint, path).toBeVisible();
      // 22 × 22, 12 px in from the field's right end, centred on the input line.
      const [h, f] = [(await hint.boundingBox())!, (await input.boundingBox())!];
      expect(h.width).toBeCloseTo(22, 0);
      expect(h.height).toBeCloseTo(22, 0);
      expect(f.x + f.width - (h.x + h.width), path).toBeCloseTo(12, 0);
      expect(Math.abs(h.y + h.height / 2 - (f.y + f.height / 2)), path).toBeLessThanOrEqual(1);
      await input.focus();
      await expect(hint).toBeHidden();
      await input.fill("abc");
      await input.blur();
      await expect(hint).toBeHidden();
    }
  });
});
