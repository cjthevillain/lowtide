/**
 * Watch with no wallet in view: pick one (pasted, for this tab only, or the example basket), what alerts look like
 * (example rows, said to be examples) and the starting rules, the loading state, and a wallet in view with no alerts
 * yet. Every /api answer is a route mock with TEST DATA from app-data.ts; the Watch API is the fake in watch-mock.ts.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, sideways, startWithPick, test } from "../fixtures";
import { exampleReport, walletReport, watchConfig } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import { mockWatchApi } from "../support/watch-mock";

import { ADDRESS_INVALID as BAD_ADDRESS } from "../../src/components/app/ui/address-field";
const top = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

test.describe("watch with no wallet in view", () => {
  test("three cards at 320, 390, 768 and 1440 px, light and dark: no sideways scroll, axe clean", async ({
    page,
    errors,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "one window, resized through every width and theme");
    test.setTimeout(120_000);
    await mockWatchApi(page, { config: watchConfig() });
    await startWithPick(page, "auto");
    for (const width of [320, 390, 768, 1440]) {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
        await page.goto("/watch");
        const at = `${width} px, ${colorScheme}`;
        await expect(page.getByTestId("watch-pick"), at).toBeVisible();
        await expect(page.getByTestId("alerts"), at).toBeVisible();
        await expect(page.getByTestId("rules"), at).toBeVisible();
        await expect(page.getByTestId("example-alert"), at).toHaveCount(3);
        expect(await sideways(page), at).toBe(0);
        const [pick, alerts, rules] = [
          await top(page, "watch-pick"),
          await top(page, "alerts"),
          await top(page, "rules"),
        ];
        // The intro reads as the title's subtitle: 12 px under it, 24 above the first card.
        const title = (await page.locator("#main h1").boundingBox())!;
        const intro = await top(page, "watch-intro");
        expect(Math.round(intro.y - (title.y + title.height)), `${at}: intro under the title`).toBe(12);
        expect(Math.round(pick.y - (intro.y + intro.height)), `${at}: intro above the cards`).toBe(24);
        if (width >= 1024) {
          // The in-view page's grid: pick and alerts on the left, the rules on the right, both columns from the top.
          expect(rules.x, at).toBeGreaterThan(pick.x + pick.width);
          expect(Math.abs(rules.y - pick.y), at).toBeLessThanOrEqual(1);
          expect(alerts.y, at).toBeGreaterThan(pick.y + pick.height);
        } else {
          expect(pick.y < alerts.y && alerts.y < rules.y, `${at}: the cards stack`).toBe(true);
        }
        // The pills keep their words on one line.
        for (const b of await page.getByTestId("watch-pick").getByRole("button").all()) {
          expect((await b.boundingBox())!.height, `${at}: ${await b.textContent()}`).toBeLessThanOrEqual(52);
        }
        await expectNoSeriousA11y(page);
      }
    }
    expect(errors).toEqual([]);
  });

  test("the loading state holds the cards’ shape: the credit starts where it ends up, below the fold on phones and tablets", async ({
    page,
    browser,
    baseURL,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "one window, resized through every size");
    // The server renders the loading state (the watches live on the device). Without JavaScript it stays on screen.
    const ssr = await browser.newContext({
      baseURL,
      javaScriptEnabled: false,
      reducedMotion: "reduce",
      serviceWorkers: "block",
    });
    const first = await ssr.newPage();
    await mockWatchApi(page, { config: watchConfig() });
    const creditTop = (p: Page) =>
      p.evaluate(() =>
        Math.round([...document.querySelectorAll("#main footer")].at(-1)!.getBoundingClientRect().top + window.scrollY),
      );
    for (const [width, height] of [
      [320, 568],
      [375, 667],
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1280, 800],
      [1440, 900],
    ] as const) {
      const at = `${width}×${height}`;
      for (const p of [first, page]) {
        await p.setViewportSize({ width, height });
        await p.goto("/watch");
      }
      await expect(first.getByTestId("watch-loading"), at).toBeVisible();
      await expect(page.getByTestId("watch-pick"), at).toBeVisible();
      const [loading, loaded] = [await creditTop(first), await creditTop(page)];
      if (loaded > height)
        expect(loading, `${at}: the credit starts below the fold, as it ends up`).toBeGreaterThan(height);
      // Where the cards and the skeleton share their heights, the credit does not move at all.
      if (width !== 320)
        expect(
          Math.abs(loaded - loading),
          `${at}: the credit at ${loading} while loading, ${loaded} loaded`,
        ).toBeLessThanOrEqual(2);
    }
    await ssr.close();
  });

  test("the example rows say they are examples; the starting rules are off and only their switches dim", async ({
    page,
  }) => {
    const api = await mockWatchApi(page, { config: watchConfig() });
    await page.goto("/watch");
    const rows = page.getByTestId("example-alert");
    await expect(rows).toHaveCount(3);
    await expect(rows.locator("span.rounded-pill", { hasText: /^Example · / })).toHaveText([
      "Example · Pool down",
      "Example · Buyers back",
      "Example · Left wallet",
    ]);
    await expect(rows.locator("time")).toHaveCount(0);
    await expect(page.getByTestId("alert-row")).toHaveCount(0);
    await expect(page.getByTestId("alerts")).toContainText("This is what they look like:");
    await expect(page.getByTestId("last-checked")).toHaveText("None yet");

    const rules = page.getByTestId("rules");
    await expect(rules).toContainText("These are the starting rules. You can change them once you pick a wallet.");
    const switches = await rules.getByRole("switch").all();
    expect(switches.length).toBe(5);
    for (const s of switches) {
      await expect(s).toBeDisabled();
      const o = await s.evaluate((el) => {
        const row = el.closest("li")!;
        const label = row.querySelector("span.text-fg-1") as HTMLElement;
        const state = el.previousElementSibling as HTMLElement;
        const chain = (x: Element | null) => {
          let v = 1;
          for (let n = x; n && n !== row.parentElement; n = n.parentElement) v *= Number(getComputedStyle(n).opacity);
          return v;
        };
        return {
          toggle: Number(getComputedStyle(el).opacity),
          label: chain(label),
          state: chain(state),
          stateText: state.textContent,
        };
      });
      expect(o.toggle).toBeCloseTo(0.55, 2);
      expect(o.label).toBe(1);
      expect(o.state).toBe(1);
      expect(["On", "Off"]).toContain(o.stateText);
    }
    // Nothing is asked of the server until there is a wallet.
    expect(api.calls).toEqual([]);
  });

  test("Watch with a pasted address puts it in view for this tab only: nothing stored on the device", async ({
    page,
    errors,
  }) => {
    await mockWatchApi(page, { config: watchConfig("not_configured") });
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto("/watch");
    await page.getByRole("textbox", { name: "Solana wallet address" }).fill(TEST_WALLET);
    await page.getByRole("button", { name: "Watch", exact: true }).click();
    await expect(page).toHaveURL(/\/watch$/);
    await expect(page.getByTestId("watch-card")).toContainText(`Watch ${TEST_WALLET.slice(0, 4)}`);
    await expect(page.getByTestId("watch-pick")).toHaveCount(0);
    const stored = await page.evaluate(() =>
      JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie }),
    );
    expect(stored).not.toContain(TEST_WALLET);
    expect(stored).not.toContain(TEST_WALLET.slice(0, 8));
    // A reload starts fresh: the wallet was in this tab's memory only.
    await page.reload();
    await expect(page.getByTestId("watch-pick")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a bad address shows the wallet field’s words and puts nothing in view", async ({ page }) => {
    await mockWatchApi(page, { config: watchConfig() });
    await page.goto("/watch");
    const field = page.getByRole("textbox", { name: "Solana wallet address" });
    await field.fill("0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl");
    await page.getByRole("button", { name: "Watch", exact: true }).click();
    await expect(page.getByRole("alert")).toHaveText(BAD_ADDRESS);
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByTestId("watch-card")).toHaveCount(0);
    await expectNoSeriousA11y(page);
  });

  test("the example basket stays on /watch, in view", async ({ page }) => {
    await mockWatchApi(page, { config: watchConfig("not_configured") });
    await mockWallet(page, "example-basket", exampleReport());
    await page.goto("/watch");
    await page.getByRole("button", { name: /example basket/i }).click();
    await expect(page).toHaveURL(/\/watch$/);
    await expect(page.getByTestId("watch-card")).toContainText("Watch the example basket");
  });

  test("in view with no alerts yet: the same three example rows, the pill under the title on phones", async ({
    page,
  }, info) => {
    await mockWatchApi(page, { config: watchConfig("not_configured") });
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
    await page.getByRole("link", { name: "Watch", exact: true }).locator("visible=true").first().click();
    await expect(page.getByTestId("watch-card")).toBeVisible();
    const rows = page.getByTestId("example-alert");
    await expect(rows).toHaveCount(3);
    await expect(page.getByTestId("alerts")).toContainText("This is what they look like:");
    for (const row of await rows.all()) {
      const g = await row.evaluate((li) => {
        const title = li.querySelector("span.text-body")!.getBoundingClientRect();
        const pill = [...li.querySelectorAll("span.rounded-pill")]
          .find((s) => s.textContent!.startsWith("Example · "))!
          .getBoundingClientRect();
        const body = li.querySelector("span.text-callout")!.getBoundingClientRect();
        const column = li.querySelector("div")!.getBoundingClientRect();
        return {
          titleBottom: title.bottom,
          titleTop: title.top,
          pillTop: pill.top,
          bodyWidth: body.width,
          columnWidth: column.width,
        };
      });
      // The body text uses the whole column: no pill beside it squeezing it.
      expect(g.bodyWidth).toBeGreaterThan(g.columnWidth - 2);
      if (info.project.name.startsWith("mobile")) expect(g.pillTop).toBeGreaterThanOrEqual(g.titleBottom);
      else expect(g.pillTop).toBeLessThan(g.titleBottom);
    }
  });
});
