/**
 * The notch: a floating bar that drops in once the page's own nav has scrolled away, with a pill on the link for the
 * section being read and a line that fills through it; on phones an island naming the section, tapped for the
 * links. Every link scrolls within the landing, How we calculate to S8 (#how-we-calculate). How we calculate's own
 * page has no notch: its contents are its navigation.
 * The landing's numbers are TEST DATA (landing-mock.ts: the recorded example basket).
 */
import type { Page } from "@playwright/test";
import { expect, startWithPick, test } from "../fixtures";
import { mockLanding } from "../support/landing-mock";

const notch = (page: Page) => page.locator(".nt");
const bar = (page: Page) => page.getByRole("navigation", { name: "Sections" });

/** Puts a section's top a little above the reading line (40% down the viewport). */
async function readAt(page: Page, testId: string, into = 24) {
  await page.getByTestId(testId).evaluate((el, into) => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top - window.innerHeight * 0.4 + into);
  }, into);
}
/** The line's fill, 0 to 1 (its scaleX). */
const fill = (page: Page, sel: string) =>
  page.locator(sel).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);

test.describe("notch, from 768", () => {
  test.skip(({ isMobile }) => isMobile, "the bar is the wide notch");

  test("appears past the nav, hidden and inert before; the pill follows the section map", async ({ page, errors }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(notch(page)).not.toHaveAttribute("data-on");
    await expect(notch(page)).toHaveAttribute("inert", "");
    await expect(notch(page)).toHaveAttribute("aria-hidden", "true");
    await page.evaluate(() => window.scrollTo(0, 80));
    await expect(notch(page)).not.toHaveAttribute("data-on");
    await page.evaluate(() => window.scrollTo(0, 81));
    await expect(notch(page)).toHaveAttribute("data-on", "");
    await expect(notch(page)).not.toHaveAttribute("inert");
    await expect(bar(page)).toBeVisible();

    const current = bar(page).locator('[aria-current="location"]');
    const pill = page.locator(".nt-pill");
    // The map: S2 lights nothing; the app counts as How it works, the more things and Share as Features, Nothing
    // hidden as How we calculate, the footer as Questions.
    const map: [string, string | null][] = [
      ["s2", null],
      ["s3", "How it works"],
      ["s4", "How it works"],
      ["s5", "Features"],
      ["s6", "Features"],
      ["s7", "Features"],
      ["s8", "How we calculate"],
      ["s9", "Questions"],
    ];
    for (const [id, label] of map) {
      await readAt(page, id);
      if (label === null) {
        await expect(current).toHaveCount(0);
        await expect(pill).toHaveAttribute("data-off", "");
      } else {
        await expect(current, id).toHaveText(label);
        await expect(pill).not.toHaveAttribute("data-off");
        // The pill takes the current link's own box.
        const [p, a] = await Promise.all([pill.boundingBox(), current.boundingBox()]);
        expect(Math.round(p!.x), id).toBe(Math.round(a!.x));
        expect(Math.round(p!.width), id).toBe(Math.round(a!.width));
      }
    }
    // The line fills through the section, and is full at the end of the page.
    await readAt(page, "s3", 40);
    const early = await fill(page, ".nt-pill .nt-prog i");
    await readAt(page, "s3", 400);
    await expect.poll(() => fill(page, ".nt-pill .nt-prog i")).toBeGreaterThan(early);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(current).toHaveText("Questions");
    await expect.poll(() => fill(page, ".nt-pill .nt-prog i")).toBe(1);
    expect(errors).toEqual([]);
  });

  test("a tapped link sends the pill straight there; the mark goes back to the top", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await readAt(page, "s2");
    await bar(page).getByRole("link", { name: "Questions" }).click();
    await expect(bar(page).locator('[aria-current="location"]')).toHaveText("Questions");
    // It stops 76 down, clear of the notch.
    await expect
      .poll(() => page.getByTestId("s9").evaluate((el) => Math.round(el.getBoundingClientRect().top)))
      .toBe(76);
    await bar(page).getByRole("link", { name: "Back to top" }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(10);
    await expect(notch(page)).not.toHaveAttribute("data-on");
  });

  test("How we calculate scrolls to S8 and lights there, without leaving the landing", async ({ page, errors }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await readAt(page, "s3");
    const link = bar(page).getByRole("link", { name: "How we calculate" });
    await expect(link).toHaveAttribute("href", "#how-we-calculate");
    await link.click();
    await expect(bar(page).locator('[aria-current="location"]')).toHaveText("How we calculate");
    await expect(page).toHaveURL(/\/#how-we-calculate$/);
    await expect(page.getByTestId("s8")).toBeInViewport();
    await expect(page.locator(".hw")).toHaveCount(0);
    // Its section's own link still leads on to the full method.
    await expect(page.getByTestId("s8").getByRole("link", { name: "Read how we calculate" })).toHaveAttribute(
      "href",
      "/how",
    );
    expect(errors).toEqual([]);
  });

  test("keyboard: every target reachable, 44 high, with the landing's focus ring", async ({ page }) => {
    await mockLanding(page);
    // The ring as it is in light.
    await startWithPick(page, "light");
    await page.goto("/");
    await readAt(page, "s5");
    await expect(notch(page)).toHaveAttribute("data-on", "");
    const targets = bar(page).locator("a, button");
    await expect(targets).toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      const box = await targets.nth(i).boundingBox();
      expect(Math.round(box!.height)).toBeGreaterThanOrEqual(44);
    }
    await targets.first().focus();
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    await expect(focused).toHaveText("How it works");
    await expect(focused).toHaveCSS("box-shadow", /rgb\(8, 106, 134\) 0px 0px 0px 4px/);
  });

  test("reduced motion: a jump, not a smooth scroll; fades only", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await readAt(page, "s3");
    // Nothing moves: only opacity changes (the site's reduced-motion rule in styles.css makes it a cut).
    for (const sel of [".nt-bar", ".nt-pill"])
      await expect(page.locator(sel)).toHaveCSS("transition-property", "opacity");
    await bar(page).getByRole("link", { name: "Questions" }).click();
    // No smooth scroll: the section is in place straight away, 76 down, clear of the notch.
    expect(await page.getByTestId("s9").evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBe(76);
  });

  test("with motion: it drops in over 320 ms and the pill slides in 420 ms", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    await readAt(page, "s3");
    await expect(notch(page)).toHaveAttribute("data-on", "");
    const t = await page.locator(".nt-bar").evaluate((el) => getComputedStyle(el).transition);
    expect(t).toContain("translate 0.32s cubic-bezier(0.16, 1, 0.3, 1)");
    expect(await page.locator(".nt-pill").evaluate((el) => getComputedStyle(el).transition)).toContain(
      "translate 0.42s cubic-bezier(0.16, 1, 0.3, 1)",
    );
  });
});

test.describe("notch on phones: the island", () => {
  test.skip(({ isMobile }) => !isMobile, "the island is the phone notch");

  test("names the section, opens the links, keeps focus inside, closes on Esc back to the island", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator(".nt-bar")).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 69));
    const island = page.locator(".nt-isl");
    await expect(island).toBeVisible();
    await expect(island).toHaveAccessibleName("On this page: On this page");
    await readAt(page, "s2");
    await expect(island).toHaveAccessibleName("On this page: What we found");
    await readAt(page, "s4");
    await expect(island).toHaveAccessibleName("On this page: How it works");
    await expect(island).toHaveAttribute("aria-expanded", "false");

    await island.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("dialog", { name: "On this page" });
    await expect(menu).toBeVisible();
    await expect(island).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(":focus")).toHaveText("How it works");
    await expect(menu.locator('[aria-current="location"]')).toHaveText("How it works");
    // Tab stays inside: close, four links, the theme button, Connect wallet, then round again.
    for (let i = 0; i < 8; i++) await page.keyboard.press("Tab");
    await expect(menu.locator(":focus")).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(island).toBeFocused();
    await expect(island).toHaveAttribute("aria-expanded", "false");
  });

  test("a row jumps to its section and closes the menu; the scrim closes it too", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await readAt(page, "s3");
    const island = page.locator(".nt-isl");
    await island.click();
    const menu = page.getByRole("dialog", { name: "On this page" });
    await menu.getByRole("link", { name: "Features" }).click();
    await expect(menu).toBeHidden();
    await expect(island).toHaveAccessibleName("On this page: Features");
    await island.click();
    await expect(menu).toBeVisible();
    await page.mouse.click(200, 700);
    await expect(menu).toBeHidden();
  });

  test("How we calculate scrolls to S8 and the island names it, without leaving the landing", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await readAt(page, "s3");
    const island = page.locator(".nt-isl");
    await island.click();
    const menu = page.getByRole("dialog", { name: "On this page" });
    await menu.getByRole("link", { name: "How we calculate" }).click();
    await expect(menu).toBeHidden();
    await expect(island).toHaveAccessibleName("On this page: How we calculate");
    await expect(page).toHaveURL(/\/#how-we-calculate$/);
    await expect(page.getByRole("heading", { name: "Three numbers. Nothing hidden." })).toBeInViewport();
  });
});

test.describe("no notch on How we calculate", () => {
  test.skip(({ isMobile }) => isMobile, "one desktop window, resized");

  test("none at any width once scrolled; the contents stick at 40 (the column) or the very top (the chips)", async ({
    page,
  }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/how");
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect(page.getByTestId("how-contents")).toBeInViewport();
    await expect(notch(page)).toHaveCount(0);
    await expect(bar(page)).toHaveCount(0);
    const contents = page.getByTestId("how-contents");
    await expect(contents).toHaveCSS("top", "40px");
    for (const width of [1024, 800, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(contents).toHaveCSS("top", "0px");
    }
  });
});
