/**
 * The token page's sell slider and receipt: it steps through the quoted sale sizes only, by pointer and by keyboard,
 * the hero, the chart and the receipt follow the size live while dragging, the receipt adds up to the cent at every
 * size, its fee rows say what is known, failed and no-route sizes say so, nothing shifts and nothing scrolls sideways,
 * and reduced motion swaps values at once. Every /api answer is TEST DATA (sell-slider-data.ts).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, nextFrames, settled, test } from "../fixtures";
import { mockToken, mockWallet } from "../support/app-mock";
import { framesSince, watchCountedNumbers } from "../support/app-motion";
import { pointsOf, slider, sliderFees, sliderGaps, type SliderData } from "../support/sell-slider-data";
import { formatUsd, toCents } from "../../src/lib/format";

async function open(page: Page, data: SliderData = slider()) {
  await mockWallet(page, TEST_WALLET, data.report);
  await mockToken(page, data.detail.token.mint, data.detail);
  await page.goto(`/w/${TEST_WALLET}/t/${data.detail.token.mint}`);
  await expect(sliderOf(page)).toBeVisible();
  return data;
}
const sliderOf = (page: Page) => page.getByRole("slider", { name: "How much of your DELIA to sell" });
const hero = (page: Page) => page.getByTestId("token-hero").getByTestId("hero-value").locator("[aria-hidden]");
const receipt = (page: Page) => page.getByRole("region", { name: "Receipt for this sale" });
const rowValue = (page: Page, id: string) => receipt(page).locator(`[data-row="${id}"] [data-value]`);
const cents = (s: string) => Math.round(Number(s.replace(/[^0-9.]/g, "")) * 100) * (/^[−-]/.test(s) ? -1 : 1);

/** The point on the rail of a share of its length (0 to 1), in page pixels. */
async function railAt(page: Page, frac: number) {
  const r = (await sliderOf(page).boundingBox())!;
  return { x: r.x + 14 + frac * (r.width - 28), y: r.y + 37 };
}

async function key(page: Page, k: string) {
  await sliderOf(page).focus();
  await page.keyboard.press(k);
}

test.describe("sell slider", () => {
  test("snaps to the quoted sizes only, and the thumb settles on its step", async ({ page, errors }) => {
    const { detail } = await open(page);
    const pts = pointsOf(detail);
    const last = pts.length - 1;
    await expect(sliderOf(page)).toHaveAttribute("aria-valuenow", String(last));
    await sliderOf(page).scrollIntoViewIfNeeded();
    // Between steps 7 and 8, nearer 8: the size is step 8's quote, never a value in between.
    const at = await railAt(page, 7.7 / last);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await expect(sliderOf(page)).toHaveAttribute("aria-valuenow", "8");
    await expect(hero(page)).toHaveText(formatUsd(pts[8]!.receivedUsd!));
    await page.mouse.up();
    await expect(sliderOf(page)).toHaveAttribute("aria-valuenow", "8");
    // The thumb glides onto its step: measure it once its transition has ended.
    await settled(page);
    const thumb = (await page.getByTestId("sale-thumb").boundingBox())!;
    const step = await railAt(page, 8 / last);
    expect(Math.abs(thumb.x + thumb.width / 2 - step.x), "the thumb sits on step 8").toBeLessThan(1.5);
    // Every value the slider can hold is a quoted size.
    for (const frac of [0, 0.03, 0.31, 0.5, 0.77, 0.99, 1.2]) {
      const p = await railAt(page, frac);
      await page.mouse.click(p.x, p.y);
      const now = Number(await sliderOf(page).getAttribute("aria-valuenow"));
      expect(now).toBe(Math.round(Math.min(1, frac) * last));
    }
    expect(errors).toEqual([]);
  });

  test("keyboard: arrows, PageUp and PageDown, Home and End; ARIA values and words", async ({ page }) => {
    const { detail } = await open(page);
    const pts = pointsOf(detail);
    const s = sliderOf(page);
    await expect(s).toHaveAttribute("aria-valuemin", "0");
    await expect(s).toHaveAttribute("aria-valuemax", String(pts.length - 1));
    await expect(s).toHaveAttribute(
      "aria-valuetext",
      /^All \(13M DELIA\): you get back \$[\d,]+\.\d\d, 91\.3% of the screen price$/,
    );
    await key(page, "Home");
    await expect(s).toHaveAttribute("aria-valuenow", "0");
    // Keyboard focus rings the thumb only, not the whole box around the labels.
    await expect(s).toHaveCSS("box-shadow", "none");
    await expect(s.getByTestId("sale-thumb")).toHaveCSS("outline-style", "solid");
    await expect(s).toHaveAttribute(
      "aria-valuetext",
      /^\$1 test sale \([\d.]+K DELIA\): you get back \$0\.99, 98\.5% of/,
    );
    await expect(page.getByTestId("token-hero").getByRole("heading")).toHaveText("If you sold $1 worth now");
    await expect(page.getByTestId("sale-size")).toContainText("$1 test sale · ");
    for (const [k, to] of [
      ["ArrowRight", 1],
      ["ArrowUp", 2],
      ["PageUp", 6],
      ["ArrowLeft", 5],
      ["ArrowDown", 4],
      ["PageDown", 0],
      ["End", 16],
      ["PageDown", 12],
      ["PageUp", 16],
      ["ArrowRight", 16],
    ] as const) {
      await page.keyboard.press(k);
      await expect(s, `${k} goes to step ${to}`).toHaveAttribute("aria-valuenow", String(to));
    }
    await key(page, "Home");
    await page.keyboard.press("PageUp"); // 5%
    await page.keyboard.press("ArrowRight"); // 7.5%
    await expect(s).toHaveAttribute("aria-valuetext", /^7\.5% \(975K DELIA\): you get back/);
    await expect(page.getByTestId("token-hero").getByRole("heading")).toHaveText("If you sold 7.5% of it now");
    // The chart follows: its knob is on the same size.
    await expect(page.getByRole("slider", { name: "What you keep as you sell more" })).toHaveAttribute(
      "aria-valuenow",
      "5",
    );
    await expectNoSeriousA11y(page);
  });

  test("the hero follows a drag at once, with no count between steps; a key step glides", async ({ page }) => {
    await watchCountedNumbers(page);
    const { detail } = await open(page);
    const pts = pointsOf(detail);
    // The first count-up ends exactly on the whole bag's value.
    await expect(hero(page)).toHaveText(formatUsd(pts.at(-1)!.receivedUsd!));
    await sliderOf(page).scrollIntoViewIfNeeded();
    const start = await railAt(page, 1);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await framesSince(page, "token-hero");
    // Each move lands on a step and the next frame already draws its exact value.
    for (const k of [14, 11, 6, 2]) {
      const p = await railAt(page, k / 16);
      await page.mouse.move(p.x, p.y, { steps: 2 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await expect(hero(page)).toHaveText(formatUsd(pts[k]!.receivedUsd!), { timeout: 50 });
      await expect(rowValue(page, "back")).toHaveText(formatUsd(pts[k]!.receivedUsd!), { timeout: 50 });
    }
    const drawn = (await framesSince(page, "token-hero")).hero;
    const quoted = new Set(pts.map((p) => formatUsd(p.receivedUsd ?? 0)));
    expect(
      drawn.filter((t) => !quoted.has(t)),
      "only quoted values were drawn while dragging",
    ).toEqual([]);
    await page.mouse.up();
    await key(page, "PageUp");
    await expect(hero(page)).toHaveText(formatUsd(pts[6]!.receivedUsd!));
    expect((await framesSince(page, "token-hero")).hero.length, "a key step glides").toBeGreaterThan(1);
  });

  test("the receipt adds up to the cent at every size, and matches the hero and Review sale", async ({ page }) => {
    const { detail } = await open(page);
    const pts = pointsOf(detail);
    await key(page, "Home");
    for (let i = 0; i < pts.length; i++) {
      if (i) await page.keyboard.press("ArrowRight");
      const back = await rowValue(page, "back").textContent();
      const sum =
        cents((await rowValue(page, "on-screen").textContent())!) +
        cents((await rowValue(page, "slips").textContent())!);
      expect(sum, `step ${i}: On screen − slip = You get back`).toBe(cents(back!));
      expect(cents(back!)).toBe(toCents(pts[i]!.receivedUsd!));
      await expect(hero(page)).toHaveText(back!);
    }
    await page.getByTestId("sell-action").click();
    const sheet = page.getByRole("dialog", { name: "Review sale" });
    await expect(sheet.locator('[data-row="back"] [data-value]')).toHaveText(formatUsd(pts.at(-1)!.receivedUsd!));
    await expect(sheet).toContainText("If you sold 13M DELIA (all of it) now");
  });

  test("fee rows: unknown, known at every size, capped at the larger sizes, and at All", async ({ page }) => {
    await open(page);
    await expect(rowValue(page, "swap-fees")).toHaveText("Not available");
    await expect(receipt(page).locator('[data-row="swap-fees"]')).toContainText(
      "Already inside the sale price. The pools it trades through don’t publish their fees.",
    );
    await expect(receipt(page).locator('[data-row="transfer-tax"]')).toContainText("NoneDELIA takes no fee of its own");
    // The newer mocks answer first.
    const fees = await open(page, sliderFees());
    const pts = pointsOf(fees.detail);
    const tax = receipt(page).locator('[data-row="transfer-tax"]');
    const swap = receipt(page).locator('[data-row="swap-fees"]');
    // All: capped.
    await expect(tax.locator("[data-value]")).toHaveText(`about ${formatUsd(pts.at(-1)!.transferFeeUsd!)}`);
    await expect(tax).toContainText("2.69% of every sale, capped at 150,000 DELIA");
    await expect(swap.locator("[data-value]")).toHaveText(`about ${formatUsd(pts.at(-1)!.poolFeeUsd!)}`);
    await expect(swap).toContainText("From the fees the pools it trades through list; some list none");
    // 10%: under the cap, its own amounts.
    await key(page, "Home");
    for (let k = 0; k < 6; k++) await page.keyboard.press("ArrowRight");
    await expect(tax.locator("[data-value]")).toHaveText(`about ${formatUsd(pts[6]!.transferFeeUsd!)}`);
    await expect(tax).toContainText(/^of which the token fee.*2\.69% of every sale$/);
    await expect(swap.locator("[data-value]")).toHaveText(`about ${formatUsd(pts[6]!.poolFeeUsd!)}`);
    // The $1 test sale: under a cent.
    await page.keyboard.press("Home");
    await expect(swap.locator("[data-value]")).toHaveText("under $0.01");
  });

  test("a failed quote and a size with no buyers say so, and are never a drawn value", async ({ page }) => {
    const { detail } = await open(page, sliderGaps());
    const pts = pointsOf(detail);
    const k75 = pts.findIndex((p) => p.pctOfBag === 75);
    // The failed size's step is drawn hollow (an inset ring), unlike the quoted ones.
    await expect(page.locator(`[data-step="${k75}"]`)).toHaveCSS("box-shadow", /inset/);
    await expect(page.locator(`[data-step="${k75 - 1}"]`)).not.toHaveCSS("box-shadow", /inset/);
    await key(page, "End");
    await page.keyboard.press("ArrowLeft"); // 90%: no route
    await expect(page.getByTestId("keep-chip")).toHaveText("No buyers");
    await expect(page.getByTestId("keep-chip")).toHaveAttribute("data-zone", "none");
    await expect(receipt(page).locator('[data-row="slips"]')).toContainText("No buyers at this size");
    await expect(receipt(page).locator('[data-row="slips"]')).toContainText("Jupiter found no buyer for this amount.");
    await expect(rowValue(page, "back")).toHaveText("$0.00");
    await expect(receipt(page).locator('[data-row="swap-fees"], [data-row="at-least"]')).toHaveCount(0);
    await page.keyboard.press("ArrowLeft"); // 75%: the quote failed
    await expect(sliderOf(page)).toHaveAttribute("aria-valuetext", "75%: not available");
    await expect(page.getByTestId("keep-chip")).toHaveText("Not available");
    await expect(page.getByTestId("token-hero")).toContainText("Not available");
    await expect(rowValue(page, "slips")).toHaveText("Not available");
    await expect(rowValue(page, "back")).toHaveText("Not available");
    await expect(receipt(page)).toContainText("The sell quote for this size failed. Try again in a moment.");
    await expect(receipt(page).getByTestId("receipt-route")).toHaveCount(0);
    await expectNoSeriousA11y(page);
  });

  test("nothing above the chart moves between sizes, and the page does not shift", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
          if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    const { detail } = await open(page, sliderGaps());
    // The page at rest after its entrance: the hero has counted up and every fade has ended.
    await expect(hero(page)).toHaveText(formatUsd(pointsOf(detail).at(-1)!.receivedUsd!));
    await settled(page);
    const chartTop = async () =>
      (await page.getByTestId("exit-chart").locator("visible=true").first().boundingBox())!.y;
    const top = await chartTop();
    await key(page, "Home");
    for (let i = 0; i < pointsOf(detail).length; i++) {
      if (i) await page.keyboard.press("ArrowRight");
      expect(await chartTop(), `step ${i}`).toBe(top);
      expect((await sliderOf(page).boundingBox())!.height).toBe(60);
    }
    // Layout shifts are reported after the frame that made them: read the total once the page is at rest.
    await settled(page);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.01);
  });

  test("no sideways scroll from 320 to 1920 px, light and dark", async ({ page }) => {
    await open(page);
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.evaluate((t) => localStorage.setItem("lowtide-theme", t), theme);
      for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        for (const k of ["End", "Home", "PageUp"]) {
          await key(page, k);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          const out = await page.evaluate(() => {
            const w = document.documentElement.clientWidth;
            const over = document.documentElement.scrollWidth - w;
            // What sticks out is named only when something does: measuring every element is slow in WebKit.
            const wide =
              over <= 0
                ? []
                : [...document.querySelectorAll("body *")]
                    .filter((e) => e.getBoundingClientRect().right > w + 0.5 && e.getClientRects().length)
                    .slice(0, 3)
                    .map(
                      (e) =>
                        `${e.tagName}.${(e.getAttribute("class") ?? "").slice(0, 40)} ${e.textContent?.slice(0, 30)}`,
                    );
            return { over, wide };
          });
          expect(out.over, `${theme}, ${width} px, after ${k}: ${out.wide.join(" | ")}`).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  test("reduced motion: values swap at once, the thumb jumps, nothing pops", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await watchCountedNumbers(page);
    const { detail } = await open(page);
    const pts = pointsOf(detail);
    await expect(hero(page)).toHaveText(formatUsd(pts.at(-1)!.receivedUsd!));
    await nextFrames(page);
    await framesSince(page, "token-hero");
    await key(page, "Home");
    await expect(hero(page)).toHaveText(formatUsd(pts[0]!.receivedUsd!));
    // Once a frame has drawn it, only the value before the key and the new one were ever drawn: nothing in between.
    await nextFrames(page);
    const before = formatUsd(pts.at(-1)!.receivedUsd!);
    const drawn = (await framesSince(page, "token-hero")).hero;
    expect(drawn.filter((t) => t !== before)).toEqual([formatUsd(pts[0]!.receivedUsd!)]);
    const dur = await page.getByTestId("sale-thumb").evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(dur.split(",").every((d) => parseFloat(d) < 0.001)).toBe(true);
    const a = await railAt(page, 0);
    const b = await railAt(page, 1);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 8 });
    const popping = await page.evaluate(
      () =>
        document
          .getAnimations()
          // The pops are script animations; CSS transitions under reduced motion end at once.
          .filter((x) => x.constructor.name === "Animation")
          .filter((x) =>
            ((x.effect as KeyframeEffect | null)?.target as Element | null)?.closest("[data-testid=sale-slider]"),
          ).length,
    );
    expect(popping, "no step pops").toBe(0);
    await page.mouse.up();
  });
});
