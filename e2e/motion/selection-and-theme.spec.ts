/**
 * Motion details: the theme opens as a circle from the pressed control; a segmented control's thumb slides to the
 * chosen option. Each is instant under reduced motion.
 * Every /api answer is a route mock with TEST DATA from app-data.ts.
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, test } from "../fixtures";
import { walletCheckAt } from "../support/app-data";
import { mockWalletSequence } from "../support/app-mock";

/** A quiet app page: the shell and its Appearance control, with nothing to load (the address is not one). */
const APP = "/w/not-a-wallet";

const themeOf = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));

/** Count view transitions, and keep the reveal's animation name from inside each one. */
async function watchTransitions(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __vt: string[] };
    w.__vt = [];
    const d = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void> } };
    const real = d.startViewTransition?.bind(d);
    if (real)
      d.startViewTransition = (f: () => void) => {
        const vt = real(f);
        void vt.ready.then(() => {
          const names = document
            .getAnimations()
            .map((a) => (a as CSSAnimation).animationName)
            .filter(Boolean);
          w.__vt.push(names.join(","));
        });
        return vt;
      };
  });
  return () => page.evaluate(() => (window as unknown as { __vt: string[] }).__vt);
}

const revealProps = (page: Page) =>
  page.evaluate(() => {
    const s = document.documentElement.style;
    return ["--lt-vt-x", "--lt-vt-y", "--lt-vt-r"].map((k) => parseFloat(s.getPropertyValue(k)));
  });

async function centreOf(control: Locator) {
  const b = (await control.boundingBox())!;
  return [b.x + b.width / 2, b.y + b.height / 2] as const;
}

test.describe("theme reveal", () => {
  test("the app's Appearance: the circle starts at the pressed option and reaches the farthest corner", async ({
    page,
    errors,
  }, info) => {
    const runs = await watchTransitions(page);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await page.goto(APP);
    const appearance = page.getByTestId(info.project.name === "desktop" ? "appearance-sidebar" : "appearance-foot");
    const light = appearance.getByRole("radio", { name: "Light" });
    await light.scrollIntoViewIfNeeded();
    // The option's centre at the moment it is pressed (a phone page may still settle before the tap).
    await page.evaluate(() =>
      document.addEventListener(
        "pointerdown",
        (e) => {
          const b = (e.target as Element).closest("button")!.getBoundingClientRect();
          (window as unknown as { __at: number[] }).__at = [b.left + b.width / 2, b.top + b.height / 2];
        },
        { capture: true, once: true },
      ),
    );
    await light.click();
    const [cx, cy] = await page.evaluate(() => (window as unknown as { __at: [number, number] }).__at);
    await expect.poll(() => themeOf(page)).toBe("light");
    await expect.poll(runs).toHaveLength(1);
    expect((await runs())[0]).toContain("lt-reveal");
    const [x, y, r] = await revealProps(page);
    const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    expect(Math.abs(x! - cx)).toBeLessThanOrEqual(1);
    expect(Math.abs(y! - cy)).toBeLessThanOrEqual(1);
    expect(Math.abs(r! - Math.hypot(Math.max(x!, w - x!), Math.max(y!, h - y!)))).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test("the landing's moon and sun button, by keyboard: the circle starts at the focused button", async ({ page }) => {
    const runs = await watchTransitions(page);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await page.goto("/");
    const button = page.getByTestId("theme-button");
    await button.focus();
    const [cx, cy] = await centreOf(button);
    await page.keyboard.press("Enter");
    await expect.poll(() => themeOf(page)).toBe("light");
    await expect.poll(runs).toHaveLength(1);
    const [x, y] = await revealProps(page);
    expect(Math.abs(x! - cx)).toBeLessThanOrEqual(1);
    expect(Math.abs(y! - cy)).toBeLessThanOrEqual(1);
  });

  test("instant under reduced motion: no transition and nothing set", async ({ page }, info) => {
    const runs = await watchTransitions(page);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(APP);
    const appearance = page.getByTestId(info.project.name === "desktop" ? "appearance-sidebar" : "appearance-foot");
    await appearance.getByRole("radio", { name: "Light" }).click();
    await expect.poll(() => themeOf(page)).toBe("light");
    expect(await runs()).toHaveLength(0);
    expect((await revealProps(page)).every((v) => Number.isNaN(v))).toBe(true);
  });
});

/** Count the thumbs' transitions from the very first paint. */
async function countSlides(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __slides: number };
    w.__slides = 0;
    document.addEventListener(
      "transitionrun",
      (e) => {
        if ((e.target as Element).classList?.contains("lt-thumb") && e.propertyName === "transform") w.__slides++;
      },
      true,
    );
  });
  return () => page.evaluate(() => (window as unknown as { __slides: number }).__slides);
}

/** The thumb's box against the checked option's, once it has stopped. */
async function expectUnder(track: Locator, option: Locator) {
  const thumb = track.getByTestId("thumb");
  await expect.poll(() => thumb.evaluate((el) => el.getAnimations().length)).toBe(0);
  const [t, o] = [(await thumb.boundingBox())!, (await option.boundingBox())!];
  expect(Math.abs(t.x - o.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(t.width - o.width)).toBeLessThanOrEqual(1);
}

test.describe("sliding selection", () => {
  test("Appearance: placed on first paint without a slide, slides on a pick, placed again on a resize", async ({
    page,
    errors,
  }, info) => {
    const slides = await countSlides(page);
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    await page.goto(APP);
    const track = page.getByTestId(info.project.name === "desktop" ? "appearance-sidebar" : "appearance-foot");
    await track.scrollIntoViewIfNeeded();
    await expectUnder(track, track.getByRole("radio", { name: "Dark" }));
    expect(await slides()).toBe(0);
    await track.getByRole("radio", { name: "Auto" }).click();
    await expect.poll(slides).toBe(1);
    await expectUnder(track, track.getByRole("radio", { name: "Auto" }));
    const size = page.viewportSize()!;
    await page.setViewportSize({ width: size.width - 60, height: size.height });
    await track.scrollIntoViewIfNeeded();
    await expectUnder(track, track.getByRole("radio", { name: "Auto" }));
    expect(await slides()).toBe(1);
    expect(errors).toEqual([]);
  });

  test("the gap card's By token / History switch slides too", async ({ page }) => {
    test.skip(page.viewportSize()!.width < 1024, "the switch is a link row on phones");
    const slides = await countSlides(page);
    // The switch comes with the second check, so the page loads one and a refresh brings the next.
    const start = Date.now() - 600_000;
    await mockWalletSequence(page, TEST_WALLET, [
      walletCheckAt(1, new Date(start).toISOString()),
      walletCheckAt(2, new Date(start + 300_000).toISOString(), 0.99),
    ]);
    await page.goto(`/w/${TEST_WALLET}`);
    await settled(page);
    await page
      .getByTestId("freshness")
      .locator("visible=true")
      .first()
      .getByRole("button", { name: "Refresh" })
      .click();
    const track = page.getByTestId("gap-switch");
    await expect(track).toBeVisible();
    await settled(page);
    await expectUnder(track, track.getByRole("tab", { name: "By token" }));
    expect(await slides()).toBe(0);
    await track.getByRole("tab", { name: /History/ }).click();
    await expect.poll(slides).toBeGreaterThan(0);
    await expectUnder(track, track.getByRole("tab", { name: /History/ }));
  });

  test("reduced motion: the thumb is there at once", async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await page.goto(APP);
    const track = page.getByTestId(info.project.name === "desktop" ? "appearance-sidebar" : "appearance-foot");
    await track.scrollIntoViewIfNeeded();
    const light = track.getByRole("radio", { name: "Light" });
    await light.click();
    const at = await track.getByTestId("thumb").evaluate((el) => {
      const s = getComputedStyle(el);
      return { duration: parseFloat(s.transitionDuration) };
    });
    expect(at.duration).toBeLessThan(0.001);
    await expectUnder(track, light);
  });
});
