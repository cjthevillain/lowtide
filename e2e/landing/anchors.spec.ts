/**
 * Every in-page link on the landing lands its section's words below the notch (1440 and 768) or the island (390):
 * the kicker or the heading, whichever comes first, starts at least 8 px under the notch's bottom edge. Checked both
 * for a plain jump to the address's #hash and for a tap on the notch's own links (which scroll the page themselves).
 * On phones the island's label settles on the section's name. The landing's numbers are TEST DATA (landing-mock.ts).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, settled, test } from "../fixtures";
import { mockLanding } from "../support/landing-mock";

const WIDTHS = [1440, 768, 390];
const ANCHORS = ["#research", "#how-it-works", "#features", "#share", "#how-we-calculate", "#faq"];
const NOTCH_LINKS: [string, string][] = [
  ["How it works", "#how-it-works"],
  ["Features", "#features"],
  ["How we calculate", "#how-we-calculate"],
  ["Questions", "#faq"],
];
const SHOTS = process.env.LANDING_QA_SHOTS
  ? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../ci-reports/landing-qa")
  : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

/** The top of the section's first words (its heading) and the notch's bottom edge, once it shows. */
async function clearance(page: Page, hash: string) {
  await expect(page.locator(".nt")).toHaveAttribute("data-on", "");
  return page.evaluate((hash) => {
    const shown = (e: Element) => getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0;
    const words = [...document.querySelector(hash)!.querySelectorAll("h2")].filter(shown);
    const notch = [...document.querySelectorAll(".nt-bar, .nt-isl")].filter(shown);
    return {
      words: Math.min(...words.map((e) => e.getBoundingClientRect().top)),
      notch: Math.max(...notch.map((e) => e.getBoundingClientRect().bottom)),
    };
  }, hash);
}

test.describe("anchor jumps clear the notch", () => {
  test.skip(({ isMobile }) => isMobile, "one desktop window, resized");

  for (const width of WIDTHS) {
    test(`at ${width}: every in-page link, by address and by the notch`, async ({ page, errors }) => {
      await mockLanding(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.goto("/");

      // Every link on the page that points into it (bar the skip link and Back to top) is one of these.
      const linked = await page.evaluate(() =>
        [
          ...new Set(
            [...document.querySelectorAll<HTMLAnchorElement>("a[href*='#']")]
              .filter((a) => a.pathname === location.pathname && a.hash && a.hash !== "#main")
              .map((a) => a.hash),
          ),
        ].sort(),
      );
      expect(linked).toEqual([...ANCHORS].sort());

      for (const hash of ANCHORS) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.evaluate((hash) => (location.hash = hash), hash);
        const { words, notch } = await clearance(page, hash);
        expect(words, `${hash} at ${width}`).toBeGreaterThanOrEqual(notch + 8);
        // On phones the island names the section, with one label left once the swap is over (a jump crosses
        // several sections at once).
        if (width < 768) {
          const name = await page.locator(".nt-isl").getAttribute("aria-label");
          await expect(page.locator(".nt-lab span")).toHaveText([name!.replace("On this page: ", "")]);
        }
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `anchor-${width}-${hash.slice(1)}.png`) });
      }

      for (const [name, hash] of NOTCH_LINKS) {
        await page.evaluate(() => window.scrollTo(0, 200));
        await expect(page.locator(".nt")).toHaveAttribute("data-on", "");
        if (width < 768) {
          await page.locator(".nt-isl").click();
          await page.getByRole("dialog", { name: "On this page" }).getByRole("link", { name }).click();
        } else await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name }).click();
        const { words, notch } = await clearance(page, hash);
        expect(words, `notch link ${name} at ${width}`).toBeGreaterThanOrEqual(notch + 8);
      }
      expect(errors).toEqual([]);
    });
  }

  test("at 390: a quick run across sections leaves the island one label, the last one's", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.locator(".nt-isl")).toHaveAttribute("aria-label", "On this page: On this page");
    // One section a frame, back up and down again, as a fling would: each swap overtakes the last mid-way.
    await page.evaluate(async () => {
      for (const hash of ["#share", "", "#how-it-works", "#features", "", "#faq"]) {
        if (hash) document.querySelector(hash)!.scrollIntoView();
        else window.scrollTo(0, 120);
        await new Promise((r) => requestAnimationFrame(r));
      }
    });
    await expect(page.locator(".nt-isl")).toHaveAccessibleName("On this page: Questions");
    // Once every label swap has played out, one label is left.
    await settled(page);
    await expect(page.locator(".nt-lab span")).toHaveText(["Questions"]);
  });
});
