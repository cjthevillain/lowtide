/**
 * The live dot sends out one ring when a refresh brings fresh quotes: once per new snapshot, never on a first load,
 * in light mode or under reduced motion. Every /api answer is a route mock with TEST DATA from app-data.ts.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, startWithPick, test } from "../fixtures";
import { staleReport, walletReport } from "../support/app-data";
import { mockWalletSequence } from "../support/app-mock";

/** Count the rings that start playing, from the very first paint. */
async function countRings(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __rings: number };
    w.__rings = 0;
    document.addEventListener("animationstart", (e) => e.animationName === "lt-ripple" && w.__rings++, true);
  });
  return () => page.evaluate(() => (window as unknown as { __rings: number }).__rings);
}

async function refreshOnce(page: Page, theme: "dark" | "light", reducedMotion: "reduce" | "no-preference") {
  const rings = await countRings(page);
  await startWithPick(page, theme);
  await page.emulateMedia({ colorScheme: theme, reducedMotion });
  await mockWalletSequence(page, TEST_WALLET, [staleReport(), walletReport(1)]);
  await page.goto(`/w/${TEST_WALLET}`);
  const label = page.getByTestId("freshness").locator("visible=true").first();
  await expect(label).toHaveAttribute("data-state", "stale");
  await page.getByRole("button", { name: "Refresh" }).locator("visible=true").first().click();
  await expect(label).toHaveAttribute("data-state", "live");
  return rings;
}

test.describe("one ring when fresh quotes land", () => {
  test("Refresh: one ring from the live dot for the new snapshot, and only one", async ({ page, errors }) => {
    const rings = await refreshOnce(page, "dark", "no-preference");
    await expect.poll(rings).toBe(1);
    const ring = page.getByTestId("ripple").locator("visible=true").first();
    await expect(ring).toHaveAttribute("data-ripple", /Z$/);
    // It ends, and stays gone while the label keeps counting (the next second's tick re-draws the label).
    await settled(page);
    const label = page.getByTestId("freshness").locator("visible=true").first();
    const counted = await label.textContent();
    await expect(label).not.toHaveText(counted!);
    expect(await rings()).toBe(1);
    expect(await ring.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
    expect(errors).toEqual([]);
  });

  test("none on a first load", async ({ page }) => {
    const rings = await countRings(page);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await mockWalletSequence(page, TEST_WALLET, [walletReport(1)]);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("freshness").locator("visible=true").first()).toHaveAttribute("data-state", "live");
    // A ring starts with the live state; once the page is at rest any ring would have started and played out.
    await settled(page);
    expect(await rings()).toBe(0);
  });

  test("none in light mode", async ({ page }) => {
    const rings = await refreshOnce(page, "light", "no-preference");
    await settled(page);
    expect(await rings()).toBe(0);
  });

  test("none under reduced motion", async ({ page }) => {
    const rings = await refreshOnce(page, "dark", "reduce");
    await settled(page);
    expect(await rings()).toBe(0);
  });
});
