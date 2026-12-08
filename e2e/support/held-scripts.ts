/**
 * A page opened as a slow phone sees it: the server's HTML is on screen and can be typed into, but the page's script
 * has not loaded yet. The scripts are held until the test lets them go, so typing always lands first.
 */
import type { Page } from "@playwright/test";

/**
 * Opens `path` with every script file held back. Call the returned function with the field's selector to let the
 * scripts load; it resolves once React has taken over that field.
 */
export async function openWithoutScripts(page: Page, path: string) {
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/assets/*.js", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  return async (field: string) => {
    release();
    await page.waitForFunction(
      (sel) => Object.keys(document.querySelector(sel) ?? {}).some((k) => k.startsWith("__react")),
      field,
    );
  };
}
