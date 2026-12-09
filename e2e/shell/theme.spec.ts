/**
 * Light and dark: one pick per device in localStorage["lowtide-theme"] (Auto, Light or Dark), Dark when there is none.
 * The head script puts the theme on <html> before the first paint; Auto follows the device live; a share page is
 * always dark; the Share sheet's card preview stays dark. The app's control is Appearance (Auto, Light, Dark): in the
 * sidebar foot from 1024 px (desktop project), a row at the foot of every page below that (phone project).
 * Every /api answer is a route mock with TEST DATA from app-data.ts.
 */
import type { Locator, Page } from "@playwright/test";
import {
  TEST_WALLET,
  expect,
  expectNoSeriousA11y,
  nextFrames,
  scrollToY,
  settled,
  sideways,
  stableLayout,
  startWithPick,
  test,
} from "../fixtures";
import { exampleReport, marketLists, roundTrip, tokenDetail, walletReport } from "../support/app-data";
import { mockCheck, mockMarketLists, mockToken, mockWallet } from "../support/app-mock";

/** A quiet app page: the shell and its Appearance control, with nothing to load (the address is not one). */
const APP = "/w/not-a-wallet";

type Theme = "light" | "dark";
type Pick = Theme | "auto";
const KEY = "lowtide-theme";
const BG: Record<Theme, string> = { light: "rgb(250, 250, 247)", dark: "rgb(0, 0, 0)" };
const ACCENT: Record<Theme, string> = { light: "rgb(8, 106, 134)", dark: "rgb(98, 224, 255)" };
/** The landing's dark page, which the share page and the share card wear. */
const SEA_DARK_PAGE = "rgb(12, 13, 16)";
const BAR = { app: { light: "#FAFAF7", dark: "#000000" }, landing: { light: "#FAFAF7", dark: "#0C0D10" } } as const;
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

/** What the page shows now: the theme on <html>, its colour-scheme and background, and the theme-color tags. */
const state = (page: Page) =>
  page.evaluate(() => {
    const html = document.documentElement;
    const bars = [...document.querySelectorAll('meta[name="theme-color"]')];
    return {
      theme: html.getAttribute("data-theme"),
      pick: html.getAttribute("data-pick"),
      scheme: html.style.colorScheme,
      bg: getComputedStyle(html).backgroundColor,
      bar: bars[0]?.getAttribute("content") ?? null,
      bars: bars.length,
      media: bars.filter((m) => m.hasAttribute("media")).length,
    };
  });
const themeOf = async (page: Page) => (await state(page)).theme;
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);
const store = (page: Page, pick: Pick | null) =>
  page.evaluate(([k, p]) => (p ? localStorage.setItem(k!, p) : localStorage.removeItem(k!)), [KEY, pick] as const);

/** The Appearance control on screen: the sidebar's from 1024 px, the page foot's below. */
const appearance = (page: Page): Locator => page.getByRole("radiogroup", { name: "Appearance" });
const LABEL: Record<Pick, string> = { auto: "Auto", light: "Light", dark: "Dark" };

/** Record CSP violations from the very start of each document. */
async function watchCsp(page: Page) {
  await page.addInitScript(() => {
    const list: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = list;
    document.addEventListener("securitypolicyviolation", (e) => list.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return () => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
}

test.describe("light and dark", () => {
  // No pick yet shows as Dark.
  const CASES: [Theme, Pick | null, Theme][] = [
    ["light", "dark", "dark"],
    ["dark", "light", "light"],
    ["light", null, "dark"],
    ["dark", null, "dark"],
    ["light", "auto", "light"],
    ["dark", "auto", "dark"],
  ];
  for (const [device, pick, want] of CASES) {
    test(`no flash on a hard reload: ${device} device, ${pick ?? "nothing"} picked, so ${want}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: device, reducedMotion: "reduce" });
      const csp = await watchCsp(page);
      // The first paint: the server's page and the head script, with every script file of the app blocked (so nothing
      // after the head script can have changed it). Blocked from the first load: WebKit would serve a file it has
      // already loaded from its cache, past the block.
      await page.route("**/assets/*.js", (r) => r.abort());
      await page.goto(APP);
      await store(page, pick);
      for (const [path, bar] of [
        [APP, BAR.app[want]],
        ["/how", BAR.landing[want]],
        ["/", BAR.landing[want]],
      ] as const) {
        await page.goto(path);
        const s = await state(page);
        expect(s, `${path} before the app's code`).toMatchObject({
          theme: want,
          pick: pick ?? "dark",
          scheme: want,
          bar,
          bars: 1,
          media: 0,
        });
        if (path === APP) {
          expect(s.bg).toBe(BG[want]);
          // The control shows the pick before the app's code runs (from data-pick).
          const shown = appearance(page).locator(`[data-value="${pick ?? "dark"}"]`);
          await expect(shown).toHaveCSS(
            "background-color",
            want === "light" ? "rgb(225, 225, 220)" : "rgb(34, 34, 38)",
          );
          await expect(shown).toHaveCSS("font-weight", "600");
        }
      }
      // With the app's code: the same theme after hydration, and after a hard reload.
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.goto(APP);
      await expect(appearance(page).getByRole("radio", { name: LABEL[pick ?? "dark"] })).toBeChecked();
      await page.reload();
      await expect(appearance(page).getByRole("radio", { checked: true })).toHaveCount(1);
      expect(await state(page)).toMatchObject({ theme: want, scheme: want, bg: BG[want], bar: BAR.app[want], bars: 1 });
      expect(await csp()).toEqual([]);
    });
  }

  test("a first visit is dark on a light device, on the landing, How we calculate and the app", async ({ browser }) => {
    const ctx = await browser.newContext({ colorScheme: "light", reducedMotion: "reduce" });
    const page = await ctx.newPage();
    for (const [path, bar, bg] of [
      ["/", BAR.landing.dark, SEA_DARK_PAGE],
      ["/how", BAR.landing.dark, SEA_DARK_PAGE],
      [APP, BAR.app.dark, BG.dark],
    ] as const) {
      await page.goto(path);
      expect(await state(page), path).toMatchObject({ theme: "dark", pick: "dark", scheme: "dark", bg, bar, bars: 1 });
      expect(await stored(page), path).toBeNull();
    }
    await expect(appearance(page).getByRole("radio", { name: "Dark" })).toBeChecked();
    await ctx.close();
  });

  test("Auto, picked on a light device, shows light and survives a reload", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto(APP);
    expect(await themeOf(page)).toBe("dark");
    await appearance(page).getByRole("radio", { name: "Auto" }).click();
    await expect.poll(() => themeOf(page)).toBe("light");
    expect(await stored(page)).toBe("auto");
    expect(await state(page)).toMatchObject({ pick: "auto", scheme: "light", bg: BG.light, bar: BAR.app.light });
    await page.reload();
    await expect(appearance(page).getByRole("radio", { name: "Auto" })).toBeChecked();
    expect(await state(page)).toMatchObject({ theme: "light", pick: "auto", bg: BG.light, bar: BAR.app.light });
    await page.goto("/");
    expect(await state(page)).toMatchObject({ theme: "light", bar: BAR.landing.light });
  });

  test("Auto follows the device as it changes, without a reload; a pick holds", async ({ page }) => {
    await startWithPick(page, "auto");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto(APP);
    await expect(appearance(page).getByRole("radio", { name: "Auto" })).toBeChecked();
    await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
    expect(await state(page)).toMatchObject({ theme: "light", bg: BG.light, bar: BAR.app.light });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => themeOf(page)).toBe("dark");
    expect(await state(page)).toMatchObject({ scheme: "dark", bg: BG.dark, bar: BAR.app.dark, bars: 1 });
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => themeOf(page)).toBe("light");
    expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true);
    // A pick does not follow the device.
    await appearance(page).getByRole("radio", { name: "Dark" }).click();
    await expect.poll(() => themeOf(page)).toBe("dark");
    await page.emulateMedia({ colorScheme: "light" });
    // The device's change reaches the page's listeners with the next frame.
    await nextFrames(page);
    expect(await themeOf(page)).toBe("dark");
  });

  test("a pick survives a reload and carries to the landing; Auto is kept too", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(APP);
    await appearance(page).getByRole("radio", { name: "Light" }).click();
    expect(await stored(page)).toBe("light");
    expect(await state(page)).toMatchObject({ theme: "light", bg: BG.light, bar: BAR.app.light });
    await page.reload();
    await expect(appearance(page).getByRole("radio", { name: "Light" })).toBeChecked();
    expect(await themeOf(page)).toBe("light");
    // The landing reads the same pick, and its colours follow it (more in landing/theme.spec.ts).
    await page.goto("/");
    expect(await state(page)).toMatchObject({ theme: "light", bg: BG.light, bar: BAR.landing.light });
    await page.goto(APP);
    await appearance(page).getByRole("radio", { name: "Auto" }).click();
    expect(await stored(page)).toBe("auto");
    expect(await state(page)).toMatchObject({ theme: "dark", pick: "auto", bg: BG.dark });
    await page.reload();
    await expect(appearance(page).getByRole("radio", { name: "Auto" })).toBeChecked();
    expect(await themeOf(page)).toBe("dark");
  });

  test("another open tab follows a pick", async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(APP);
    const other = await context.newPage();
    await other.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await other.goto(APP);
    await expect(appearance(other).getByRole("radio", { name: "Dark" })).toBeChecked();
    await appearance(page).getByRole("radio", { name: "Light" }).click();
    await expect.poll(() => themeOf(other)).toBe("light");
    await expect(appearance(other).getByRole("radio", { name: "Light" })).toBeChecked();
    await appearance(page).getByRole("radio", { name: "Auto" }).click();
    await expect.poll(() => themeOf(other)).toBe("dark");
    await expect(appearance(other).getByRole("radio", { name: "Auto" })).toBeChecked();
    await other.close();
  });

  test("a share page stays dark with a light pick, and has no switch", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    const csp = await watchCsp(page);
    await page.goto(APP);
    await store(page, "light");
    await page.goto("/s/72");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("72%");
    expect(await state(page)).toMatchObject({
      theme: "dark",
      pick: "light",
      scheme: "dark",
      bg: SEA_DARK_PAGE,
      bar: BAR.landing.dark,
      bars: 1,
    });
    await expect(appearance(page)).toHaveCount(0);
    expect(await csp()).toEqual([]);
  });

  test("the Share sheet card preview stays dark in light; the sheet follows the theme", async ({ page }) => {
    await startWithPick(page, "light");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
    expect(await themeOf(page)).toBe("light");
    await page
      .getByRole("button", { name: /^Share/ })
      .locator("visible=true")
      .first()
      .click();
    const sheet = page.getByTestId("share-sheet");
    await expect(sheet.getByTestId("share-card")).toBeVisible();
    await expect(sheet.getByTestId("share-preview")).toHaveAttribute("data-theme", "dark");
    await expect(sheet.getByTestId("share-preview")).toHaveCSS("color-scheme", "dark");
    await expect(sheet.getByTestId("share-card")).toHaveCSS("background-color", SEA_DARK_PAGE);
    // The card's own words are the landing's dark text; the sheet's are the light theme's.
    await expect(sheet.getByTestId("share-card").getByText("real.")).toHaveCSS("color", "rgb(243, 244, 241)");
    await expect(sheet.getByTestId("share-text")).toHaveCSS("color", "rgb(59, 63, 73)");
    await expect(sheet.locator(".lt-sheet-panel")).toHaveCSS("background-color", "rgb(234, 234, 229)");
  });

  test("Appearance: a labelled radio group with arrow keys, where the design puts it, focus rings in both themes", async ({
    page,
  }, info) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto("/watch");
    const group = appearance(page);
    await expect(group).toHaveCount(1);
    await expect(group).toBeVisible();
    const radios = group.getByRole("radio");
    await expect(radios).toHaveText(["Auto", "Light", "Dark"]);
    await expect(group.getByRole("radio", { name: "Dark" })).toBeChecked();
    await expect(group.locator('[tabindex="0"]')).toHaveCount(1);
    for (const r of await radios.all()) expect(await r.locator("svg").count()).toBe(1);
    const box = (await group.boundingBox())!;
    if (info.project.name === "desktop") {
      // The sidebar foot, above the wallet, full width (the sidebar's 240 less its padding and 1 px edge), 12 px above it.
      await expect(page.getByTestId("appearance-sidebar")).toBeVisible();
      await expect(page.getByTestId("appearance-row")).toBeHidden();
      const foot = page.locator('[data-slot="sidebar-footer"]');
      const wallet = (await foot.locator(":scope > :last-child").boundingBox())!;
      expect(Math.round(box.width)).toBe(Math.round((await foot.boundingBox())!.width));
      expect(Math.round(box.width)).toBe(207);
      expect(Math.round(wallet.y - (box.y + box.height))).toBe(12);
    } else {
      // The foot of the page: the "Appearance" label on the left, the control on the right at 240 px.
      await expect(page.getByTestId("appearance-sidebar")).toBeHidden();
      const row = page.getByTestId("appearance-row");
      await expect(row).toBeVisible();
      await expect(row.getByText("Appearance", { exact: true })).toHaveCSS("font-size", "14px");
      expect(Math.round(box.width)).toBe(240);
      // After the page's content: the home lockup 16 px under its last line (on this long page), "How we calculate"
      // 8 px under the lockup, the row 4 under that.
      const main = (await page.locator("#main").boundingBox())!;
      const rowBox = (await row.boundingBox())!;
      const home = (await page.getByTestId("foot-home").boundingBox())!;
      const how = (await page.getByTestId("foot-how").boundingBox())!;
      const last = (await page.locator("#main > :last-child").boundingBox())!;
      expect(Math.round(home.y - (main.y + main.height))).toBe(0);
      expect(Math.round(home.y - (last.y + last.height))).toBe(16);
      expect(Math.round(how.y - (home.y + home.height))).toBe(8);
      expect(Math.round(rowBox.y - (how.y + how.height))).toBe(4);
    }
    const ring = async (name: string, theme: Theme) => {
      const r = group.getByRole("radio", { name });
      await expect(r).toBeFocused();
      await expect(r).toBeChecked();
      await expect.poll(() => themeOf(page)).toBe(theme);
      await expect(r).toHaveCSS("outline-style", "solid");
      await expect(r).toHaveCSS("outline-width", "2px");
      await expect(r).toHaveCSS("outline-color", ACCENT[theme]);
    };
    await group.getByRole("radio", { name: "Auto" }).focus();
    await page.keyboard.press("ArrowRight");
    await ring("Light", "light");
    expect(await stored(page)).toBe("light");
    await page.keyboard.press("ArrowRight");
    await ring("Dark", "dark");
    await page.keyboard.press("ArrowRight");
    await ring("Auto", "dark");
    expect(await stored(page)).toBe("auto");
    await page.keyboard.press("End");
    await ring("Dark", "dark");
    await page.keyboard.press("Home");
    await ring("Auto", "dark");
    await page.keyboard.press("ArrowLeft");
    await ring("Dark", "dark");
    await page.keyboard.press("ArrowUp");
    await ring("Light", "light");
    await expect(group.locator('[tabindex="0"]')).toHaveCount(1);
    await expect(group.getByRole("radio", { name: "Light" })).toHaveAttribute("tabindex", "0");
  });

  test("the foot row: the same box and page height at first paint and hydrated; on a short page it and the credit sit at the screen’s foot and never move as the page settles", async ({
    page,
  }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "the row is there below 1024 px");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    // After two frames: WebKit can measure the very first load before its phone screen size has settled.
    const foot = () =>
      page.evaluate(async () => {
        for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
        const r = document.querySelector('[data-testid="appearance-row"]')!.getBoundingClientRect();
        return {
          box: [r.x, r.y + window.scrollY, r.width, r.height].map(Math.round),
          page: document.documentElement.scrollHeight,
        };
      });
    // Pages whose content does not change once loaded: the server's page (every script file blocked) and the
    // hydrated one lay the row out the same.
    for (const path of [APP]) {
      await page.route("**/assets/*.js", (r) => r.abort());
      await page.goto(path);
      const first = await foot();
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.goto(path);
      await expect(page.getByTestId("appearance-foot")).toHaveAttribute("data-ready", "");
      await stableLayout(page);
      expect(await foot(), path).toEqual(first);
    }
    // Short pages that settle after they load (offline here: a skeleton, then a sources-down state, an error or an empty
    // state; the wallet is the case the Lighthouse run sees). Every frame from the first paint, the credit and the row
    // are either out of sight (the row while the page loads; the credit on pages that show it with their result) or in
    // their one final place: nothing moves on screen and no layout shift involves them. Settled, they sit at the foot of the screen with no scrolling: the row ends a
    // clearance above the screen's foot, clear of the tab bar, 16 px under the credit.
    await page.addInitScript(() => {
      const w = window as unknown as {
        __shifts: { value: number; foot: boolean }[];
        __frames: { row: number | null; credit: number | null }[];
      };
      w.__shifts = [];
      w.__frames = [];
      const inFoot = (el: Element | null) =>
        !!el &&
        (!!el.closest('.app-foot, [data-testid="attribution"]') ||
          !!el.querySelector('[data-testid="appearance-row"], [data-testid="attribution"]'));
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & {
          value: number;
          sources: { node?: Node | null }[];
        })[]) {
          const foot = e.sources.some((s) =>
            inFoot(s.node instanceof Element ? s.node : (s.node?.parentElement ?? null)),
          );
          w.__shifts.push({ value: e.value, foot });
        }
      }).observe({ type: "layout-shift", buffered: true });
      // The top of each, where it can be seen (null while out of sight).
      const seen = (el: Element | null | undefined) =>
        el && getComputedStyle(el).visibility === "visible" && el.getBoundingClientRect().height
          ? Math.round(el.getBoundingClientRect().top + window.scrollY)
          : null;
      const frame = () => {
        const credits = [...document.querySelectorAll('#main [data-testid="attribution"]')];
        w.__frames.push({
          row: seen(document.querySelector('[data-testid="appearance-row"]')),
          credit: seen(credits[credits.length - 1]),
        });
        if (w.__frames.length < 600) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
    for (const [path, ready] of [
      [`/w/${TEST_WALLET}`, "empty-state"],
      [`/w/${TEST_WALLET}/holdings`, "empty-state"],
      [`/w/${TEST_WALLET}/t/${DELIA}`, "empty-state"],
      // Watch with no wallet in view is no longer a short page: it shows the pick, example alerts and rules cards.
    ] as const) {
      await page.goto(path);
      await expect(page.getByTestId(ready).first(), path).toBeVisible();
      await expect(page.getByTestId("appearance-foot")).toHaveAttribute("data-ready", "");
      // Every frame and shift up to the page at rest, its layout still.
      await settled(page);
      await stableLayout(page);
      const { shifts, frames } = await page.evaluate(() => {
        const w = window as unknown as {
          __shifts: { value: number; foot: boolean }[];
          __frames: { row: number | null; credit: number | null }[];
        };
        return { shifts: w.__shifts, frames: w.__frames };
      });
      expect(
        shifts.filter((s) => s.foot),
        `${path}: no layout shift moves the credit or the row`,
      ).toEqual([]);
      const places = (k: "row" | "credit") => [...new Set(frames.map((f) => f[k]).filter((v) => v !== null))];
      expect(places("row"), `${path}: the row, one place from the first frame it shows`).toHaveLength(1);
      expect(places("credit"), `${path}: the credit, one place from the first frame it shows`).toHaveLength(1);
      const m = await page.evaluate(() => {
        const credits = [...document.querySelectorAll('#main [data-testid="attribution"]')];
        const credit = credits[credits.length - 1]!.getBoundingClientRect();
        const row = document.querySelector('[data-testid="appearance-row"]')!.getBoundingClientRect();
        const bar = document.querySelector('nav[aria-label="Tabs"]')!.getBoundingClientRect();
        const appFoot = document.querySelector(".app-foot")!;
        const clearance = parseFloat(getComputedStyle(appFoot).paddingBottom);
        // The foot starts with the home lockup, then "How we calculate" and the row.
        const top = appFoot.getBoundingClientRect().top;
        return {
          scroll: document.documentElement.scrollHeight - window.innerHeight,
          rowBottom: row.bottom,
          foot: window.innerHeight - clearance,
          rowTop: top,
          creditBottom: credit.bottom,
          barTop: bar.top,
        };
      });
      expect(m.scroll, `${path}: no scrolling`).toBe(0);
      expect(Math.round(m.rowBottom), `${path}: the row ends a clearance above the screen's foot`).toBe(
        Math.round(m.foot),
      );
      expect(m.rowBottom).toBeLessThanOrEqual(m.barTop);
      expect(Math.round(m.creditBottom), `${path}: the credit just above the row`).toBeLessThanOrEqual(
        Math.round(m.rowTop) - 16,
      );
      expect(
        Math.round(m.rowTop - m.creditBottom),
        `${path}: the credit at the foot of the content`,
      ).toBeLessThanOrEqual(32);
    }
    // A long page keeps them after its content: the page scrolls to the row, which clears the tab bar.
    // Scrolled once Watch has drawn its cards: scrolled while it still loads, the page grows under the row.
    await page.goto("/watch");
    await expect(page.getByTestId("watch-pick")).toBeVisible();
    await expect(page.getByTestId("rules")).toBeVisible();
    await stableLayout(page);
    await scrollToY(page, "end");
    await stableLayout(page);
    const row = (await page.getByTestId("appearance-row").boundingBox())!;
    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeGreaterThan(0);
    expect(row.y + row.height).toBeLessThanOrEqual(
      (await page.getByRole("navigation", { name: "Tabs" }).boundingBox())!.y,
    );
  });

  test("a pick opens with a view transition, and never under reduced motion", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __fades: number };
      w.__fades = 0;
      const d = document as Document & { startViewTransition?: (f: () => void) => unknown };
      const real = d.startViewTransition?.bind(d);
      if (real)
        d.startViewTransition = (f: () => void) => {
          w.__fades++;
          return real(f);
        };
    });
    const fades = () => page.evaluate(() => (window as unknown as { __fades: number }).__fades);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await page.goto(APP);
    await expect(appearance(page).getByRole("radio", { name: "Dark" })).toBeChecked();
    await appearance(page).getByRole("radio", { name: "Light" }).click();
    await expect.poll(() => themeOf(page)).toBe("light");
    expect(await fades()).toBe(1);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await appearance(page).getByRole("radio", { name: "Dark" }).click();
    await expect.poll(() => themeOf(page)).toBe("dark");
    expect(await fades()).toBe(1);
  });

  test("the lockup: ink on light, lit on dark, one at a time", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "the sidebar's: phones show no lockup in the app");
    const where = page.getByRole("complementary", { name: "Sidebar" });
    await startWithPick(page, "auto");
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto(APP);
      const logo = where.getByRole("img", { name: "Lowtide" });
      await expect(logo).toHaveCount(1);
      await expect(logo).toHaveAttribute(
        "src",
        theme === "light" ? "/brand/lockup-ink.svg" : /\/brand\/lockup(-flat)?\.svg$/,
      );
      await expect(logo).toBeVisible();
    }
  });

  test("Connect wallet: a tile behind every logo in both themes, with the logo ring in light", async ({ page }) => {
    await startWithPick(page, "auto");
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto("/");
      await page.getByRole("navigation", { name: "Site" }).getByRole("button", { name: "Connect wallet" }).click();
      const sheet = page.getByRole("dialog", { name: "Connect wallet" });
      await expect(sheet).toBeVisible();
      const tile = sheet.getByRole("list", { name: "Wallets" }).locator("img").first();
      await expect(tile).toBeVisible();
      await expect(tile).toHaveCSS("background-color", theme === "light" ? "rgb(242, 242, 238)" : "rgb(14, 14, 16)");
      await expect(tile).toHaveCSS("outline-color", theme === "light" ? "rgba(16, 17, 20, 0.08)" : "rgba(0, 0, 0, 0)");
      await page.keyboard.press("Escape");
    }
  });
});

test.describe("light: no serious a11y issues and no sideways scroll", () => {
  /** Light, by a pick on a dark device (so nothing comes from the device by chance). */
  async function light(page: Page) {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.addInitScript((k) => localStorage.setItem(k, "light"), KEY);
  }
  async function done(page: Page) {
    expect(await themeOf(page)).toBe("light");
    await expectNoSeriousA11y(page);
    const o = await sideways(page);
    expect(o, "sideways scroll").toBeLessThanOrEqual(0);
  }
  const shown = (page: Page, id: string) => page.getByTestId(id).locator("visible=true").first();

  test("wallet", async ({ page }) => {
    await light(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(shown(page, "hero-value")).toBeVisible();
    await done(page);
  });

  test("token", async ({ page }) => {
    await light(page);
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf("DELIA"), tokenDetail(r, "DELIA"));
    await page.goto(`/w/${TEST_WALLET}/t/${mintOf("DELIA")}`);
    await expect(page.getByTestId("exit-chart")).toBeVisible();
    await done(page);
  });

  test("check, start and result", async ({ page }, info) => {
    await light(page);
    await mockMarketLists(page, marketLists());
    await mockWallet(page, TEST_WALLET, walletReport());
    await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(shown(page, "hero-value")).toBeVisible();
    await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
    await expect(page.getByTestId("market-row").first()).toBeVisible();
    await done(page);
    await page
      .getByTestId(info.project.name.startsWith("mobile") ? "wallet-chip" : "wallet-row")
      .filter({ hasText: "Delia" })
      .click();
    await expect(page.getByTestId("round-trip")).toBeVisible();
    await done(page);
  });

  test("watch", async ({ page }) => {
    await light(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(shown(page, "hero-value")).toBeVisible();
    await page.getByRole("link", { name: "Watch", exact: true }).locator("visible=true").first().click();
    await expect(page.getByTestId("watch-card")).toBeVisible();
    await done(page);
  });

  test("how we calculate", async ({ page }) => {
    await light(page);
    await page.goto("/how");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How we calculate");
    await done(page);
  });
});
