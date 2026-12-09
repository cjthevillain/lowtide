/**
 * The landing in light and dark: the head script puts the theme on <html> (the pick, dark with none, or the device on
 * Auto) and sea.css follows data-theme. The theme button sits 8 px left of Connect wallet and sets the other theme as
 * a pick, which the app shares. Without JavaScript there is no data-theme: the page is dark and the button is not
 * shown. The live example is the test fixture (landing-mock.ts).
 */
import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11y, expectNoSeriousA11yWithoutScripts, startWithPick, test } from "../fixtures";
import { fixture, mockLanding, unexpected } from "../support/landing-mock";
import { shownTotals } from "../support/app-data";

/** A quiet app page: the shell and its Appearance control, with nothing to load (the address is not one). */
const APP = "/w/not-a-wallet";

type Theme = "light" | "dark";
const KEY = "lowtide-theme";
const PAGE_BG: Record<Theme, string> = { light: "rgb(250, 250, 247)", dark: "rgb(12, 13, 16)" };
const APP_BG: Record<Theme, string> = { light: "rgb(250, 250, 247)", dark: "rgb(0, 0, 0)" };
const BAR: Record<Theme, string> = { light: "#FAFAF7", dark: "#0C0D10" };
const IF_SOLD =
  "$" + shownTotals(fixture).ifSoldNow.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const button = (page: Page) => page.getByRole("button", { name: "Dark mode" });
const appearance = (page: Page) => page.getByRole("radiogroup", { name: "Appearance" });
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);

/** What the landing shows: the theme on <html>, the page colours, the bar colour and which icon the button draws. */
const look = (page: Page) =>
  page.evaluate(() => {
    const html = document.documentElement;
    const shown = (sel: string) => {
      const el = document.querySelector(sel);
      return !!el && getComputedStyle(el).display !== "none";
    };
    return {
      theme: html.getAttribute("data-theme"),
      canvas: getComputedStyle(html).backgroundColor,
      page: getComputedStyle(document.querySelector(".sg")!).backgroundColor,
      bar: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
      icon:
        shown(".sg-theme-moon") && !shown(".sg-theme-sun")
          ? "moon"
          : shown(".sg-theme-sun") && !shown(".sg-theme-moon")
            ? "sun"
            : "both or none",
    };
  });
const landingIs = (theme: Theme) => ({
  theme,
  canvas: PAGE_BG[theme],
  page: PAGE_BG[theme],
  bar: BAR[theme],
  icon: theme === "light" ? "moon" : "sun",
});

/** The nav's boxes, rounded to 0.1 px: logo, links (zero when hidden), button A and Connect wallet. */
const nav = (page: Page) =>
  page.evaluate(() => {
    const box = (sel: string) => {
      const r = document.querySelector(sel)!.getBoundingClientRect();
      return {
        left: Math.round(r.left * 10) / 10,
        right: Math.round(r.right * 10) / 10,
        top: Math.round(r.top * 10) / 10,
        width: Math.round(r.width * 10) / 10,
        height: Math.round(r.height * 10) / 10,
      };
    };
    return {
      logo: box(".sg-logo-link"),
      links: box(".sg-nav-links"),
      button: box('[data-testid="theme-button"]'),
      connect: box('[data-testid="nav-connect"]'),
      scroll: document.documentElement.scrollWidth,
      vw: document.documentElement.clientWidth,
    };
  });

test.describe("landing light and dark", () => {
  test("button A: 44 px round, a moon on a light page and a sun on a dark one; a tap or a key sets the other theme as a pick", async ({
    page,
    errors,
  }, info) => {
    await mockLanding(page);
    await startWithPick(page, "light");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    const a = button(page);
    await expect(a).toBeVisible();
    await expect(a).toHaveAttribute("aria-pressed", "false");
    expect(await look(page)).toEqual(landingIs("light"));
    // K1: a 44 px circle, a 1 px border in --ctl, no fill, the icon 20 px with a 1.75 stroke in --t1.
    const { button: box } = await nav(page);
    expect([box.width, box.height]).toEqual([44, 44]);
    await expect(a).toHaveCSS("border-radius", "999px");
    await expect(a).toHaveCSS("border-top-width", "1px");
    await expect(a).toHaveCSS("border-top-color", "rgb(225, 225, 220)");
    await expect(a).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const moon = a.locator(".sg-theme-moon");
    expect(
      await moon.evaluate((el) => [
        el.getBoundingClientRect().width,
        getComputedStyle(el).strokeWidth,
        getComputedStyle(el).color,
      ]),
    ).toEqual([20, "1.75px", "rgb(16, 17, 20)"]);

    if (info.project.name === "desktop") {
      // Hover (desktop only): the chip fill, the strong border and the tip, which says where a tap takes you.
      await a.hover();
      await expect(a).toHaveCSS("background-color", "rgb(242, 242, 238)");
      await expect(a).toHaveCSS("border-top-color", "rgb(213, 213, 207)");
      const tip = page.getByTestId("theme-tip");
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText("Switch to dark");
      await expect(tip).toHaveCSS("background-color", "rgb(16, 17, 20)");
      await expect(tip).toHaveCSS("font-size", "12px");
      // Escape puts the tip away until the pointer leaves.
      await a.focus();
      await page.keyboard.press("Escape");
      await expect(tip).toHaveCount(0);
      await page.mouse.move(5, 500);
    }

    // A tap: dark, as a pick (the device says light), and the button says so.
    await a.click();
    await expect(a).toHaveAttribute("aria-pressed", "true");
    expect(await stored(page)).toBe("dark");
    expect(await look(page)).toEqual(landingIs("dark"));
    // And back: light is a pick too, not Auto.
    await a.click();
    await expect(a).toHaveAttribute("aria-pressed", "false");
    expect(await stored(page)).toBe("light");
    expect(await look(page)).toEqual(landingIs("light"));

    // The keyboard: Shift+Tab from Connect wallet lands on it; Enter and Space switch; the focus ring is a 2 px accent
    // ring with a 2 px gap in the page colour.
    await page.getByTestId("nav-connect").focus();
    await page.keyboard.press("Shift+Tab");
    await expect(a).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(a).toHaveAttribute("aria-pressed", "true");
    await expect(a).toHaveCSS("box-shadow", "rgb(12, 13, 16) 0px 0px 0px 2px, rgb(98, 224, 255) 0px 0px 0px 4px");
    await page.keyboard.press("Space");
    await expect(a).toHaveAttribute("aria-pressed", "false");
    await expect(a).toHaveCSS("box-shadow", "rgb(250, 250, 247) 0px 0px 0px 2px, rgb(8, 106, 134) 0px 0px 0px 4px");

    // The pick beats the device, also after a reload.
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.reload();
    await expect(a).toHaveAttribute("aria-pressed", "false");
    expect(await look(page)).toEqual(landingIs("light"));
    expect(unexpected(errors)).toEqual([]);
  });

  test("a first visit on a light device is dark; the button's pick survives a reload", async ({ page, errors }) => {
    await mockLanding(page);
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    const a = button(page);
    await expect(a).toHaveAttribute("aria-pressed", "true");
    expect(await stored(page)).toBeNull();
    expect(await look(page)).toEqual(landingIs("dark"));
    for (const theme of ["light", "dark"] as const) {
      await a.click();
      await expect(a).toHaveAttribute("aria-pressed", String(theme === "dark"));
      expect(await stored(page)).toBe(theme);
      await page.reload();
      await expect(a).toHaveAttribute("aria-pressed", String(theme === "dark"));
      expect(await look(page), `${theme}, after a reload`).toEqual(landingIs(theme));
    }
    expect(unexpected(errors)).toEqual([]);
  });

  test("from 320 to 1920 px the button sits 8 px left of Connect wallet, clear of the logo, with the links where the design has them and no sideways scroll", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "runs in the desktop project: the widths are set here");
    test.setTimeout(120_000);
    await mockLanding(page);
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    for (const theme of ["light", "dark"] as const) {
      for (const width of [320, 340, 359, 360, 375, 390, 414, 768, 1023, 1024, 1280, 1440, 1920]) {
        const at = `${theme} at ${width}`;
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/");
        await page.evaluate(([k, t]) => localStorage.setItem(k!, t!), [KEY, theme]);
        await page.reload();
        await expect(button(page), at).toHaveAttribute("aria-pressed", String(theme === "dark"));
        await page.evaluate(() => document.fonts.ready);
        const n = await nav(page);
        expect(n.scroll, `${at}: sideways scroll`).toBeLessThanOrEqual(n.vw);
        expect(n.connect.right, `${at}: Connect wallet on screen`).toBeLessThanOrEqual(n.vw);
        expect(Math.round((n.connect.left - n.button.right) * 10) / 10, `${at}: 8 px to Connect wallet`).toBe(8);
        expect(n.button.top + n.button.height / 2, `${at}: centred on Connect wallet`).toBeCloseTo(
          n.connect.top + n.connect.height / 2,
          0,
        );
        expect(n.button.left - n.logo.right, `${at}: clear of the logo`).toBeGreaterThanOrEqual(12);
        if (width >= 1024)
          expect(n.button.left - n.links.right, `${at}: clear of the links`).toBeGreaterThanOrEqual(48);
        // The designed spacing: the links sit midway between the logo and the button.
        if (width >= 1024)
          expect(n.links.left - n.logo.right, `${at}: the links where the design has them`).toBeCloseTo(
            n.button.left - n.links.right,
            0,
          );
      }
    }
  });

  test("the nav is the same at first paint and hydrated: no shift from the button", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    // The server's page with the head script only (every script file of the app blocked), then the hydrated page.
    await page.route("**/assets/*.js", (r) => r.abort());
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    expect((await look(page)).icon).toBe("sun");
    await expect(button(page)).toBeVisible();
    await expect(button(page)).not.toHaveAttribute("aria-pressed", /.*/);
    const first = await nav(page);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.goto("/");
    await expect(button(page)).toHaveAttribute("aria-pressed", "true");
    await page.evaluate(() => document.fonts.ready);
    expect(await nav(page)).toEqual(first);
  });

  test("a pick on the landing carries to the app and back", async ({ page, errors }) => {
    await mockLanding(page);
    await startWithPick(page, "light");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await button(page).click();
    expect(await look(page)).toEqual(landingIs("dark"));

    // To the app by the router (no page load): dark, and Appearance shows the pick.
    await page.getByTestId("s4").getByRole("link", { name: "Open the example basket" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Example basket");
    await expect(page.locator(".sg")).toHaveCount(0);
    await expect(appearance(page).getByRole("radio", { name: "Dark" })).toBeChecked();
    const app = () =>
      page.evaluate(() => [
        document.documentElement.dataset.theme,
        getComputedStyle(document.documentElement).backgroundColor,
      ]);
    expect(await app()).toEqual(["dark", APP_BG.dark]);

    // A pick in the app comes back to the landing: by the router, then on a fresh load.
    await appearance(page).getByRole("radio", { name: "Light" }).click();
    expect(await stored(page)).toBe("light");
    expect(await app()).toEqual(["light", APP_BG.light]);
    await page.goBack();
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await expect(button(page)).toHaveAttribute("aria-pressed", "false");
    expect(await look(page)).toEqual(landingIs("light"));
    await page.reload();
    await expect(button(page)).toHaveAttribute("aria-pressed", "false");
    expect(await look(page)).toEqual(landingIs("light"));

    // From the landing to a fresh load of an app page.
    await button(page).click();
    await page.goto(APP);
    await expect(appearance(page).getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(await app()).toEqual(["dark", APP_BG.dark]);

    // Auto in the app: the landing follows the device (light here, against the dark pick before), and the button
    // shows it.
    await page.goto(APP);
    await appearance(page).getByRole("radio", { name: "Auto" }).click();
    expect(await stored(page)).toBe("auto");
    await page.goto("/");
    await expect(button(page)).toHaveAttribute("aria-pressed", "false");
    expect(await look(page)).toEqual(landingIs("light"));
    expect(unexpected(errors)).toEqual([]);
  });

  for (const theme of ["light", "dark"] as const) {
    test(`no serious a11y issues with a ${theme} pick on a ${theme === "light" ? "dark" : "light"} device`, async ({
      page,
      errors,
    }) => {
      await mockLanding(page);
      await startWithPick(page, "auto");
      await page.emulateMedia({ colorScheme: theme === "light" ? "dark" : "light", reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
      // The pick, made with the button: on Auto the page shows the device's theme, so one tap gives the other.
      await button(page).click();
      expect(await stored(page)).toBe(theme);
      expect(await look(page)).toEqual(landingIs(theme));
      await expectNoSeriousA11y(page);
      expect(unexpected(errors)).toEqual([]);
    });
  }

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("the page is dark on every device, and the button is not shown", async ({ page }, info) => {
      for (const device of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: device, reducedMotion: "reduce" });
        await page.goto("/");
        const html = page.locator("html");
        await expect(html).not.toHaveAttribute("data-theme", /.*/);
        await expect(html, device).toHaveCSS("background-color", PAGE_BG.dark);
        await expect(page.locator(".sg"), device).toHaveCSS("background-color", PAGE_BG.dark);
        await expect(page.locator(".sg"), device).toHaveCSS("color-scheme", "dark");
        await expect(page.getByTestId("theme-button"), device).toBeHidden();
        await expect(page.getByTestId("theme-button"), device).toHaveCSS("display", "none");
        await expect(page.getByTestId("nav-connect"), device).toBeVisible();
        if (info.project.name === "desktop") {
          const n = await nav(page);
          expect(n.links.left - n.logo.right, `${device}: the links where the design has them`).toBeCloseTo(
            n.connect.left - n.links.right,
            0,
          );
        }
        await expectNoSeriousA11yWithoutScripts(page);
      }
    });
  });
});
