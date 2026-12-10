/**
 * "The tide goes out": the wallet report's reveal. The first time a report shows, the hero starts at the screen value
 * under "On screen" and drains to If sold now; the % real Vessel, the bar and the gap rows move with it. While quotes
 * come in the number is a running tide. Checked here: where it all comes to rest, that nothing shifts the layout on
 * the way, reduced motion, the Vessel's accessible name and value, the Vessel on Watch and on the landing's app
 * preview, and no sideways scroll from 320 to 1920 in light and dark. TEST DATA from app-data.ts (the recorded example
 * basket); every /api answer mocked.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, sideways, startWithPick, test, visible } from "../fixtures";
import {
  exampleReport,
  nothingQuotedReport,
  partialReport,
  shownTotals,
  walletReport,
  walletSellingAt,
  watchConfig,
} from "../support/app-data";
import { mockWallet, mockWalletSequence } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";
import { mockWatchApi } from "../support/watch-mock";
import { formatLoss, formatUsd, moneyShown, pctRealWhole } from "../../src/lib/format";
import { gapRows } from "../../src/components/app/data/insights";
import type { WalletReport } from "../../src/contracts";

const pctOf = (r: WalletReport) => pctRealWhole(r.totals.pctReal.value!);

type Frame = {
  t: number;
  hero: string;
  label: string;
  line: number;
  height: number;
  heroSize: string;
  summary: string;
  gapCard: number;
  vessel: string;
};

/**
 * From the first frame the summary is drawn, note on every animation frame: the hero's drawn digits, the label a
 * screen reader gets, the on-screen line's opacity, the page height, the hero's font size, the summary's place and
 * height, the gap card's height and the Vessel's number. Layout shifts are collected too, with the part of the page that moved.
 */
async function recordFrames(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __tide: Frame[]; __shifts: { at: number; value: number; what: string[] }[] };
    w.__tide = [];
    w.__shifts = [];
    new PerformanceObserver((list) => {
      type Shift = PerformanceEntry & { value: number; sources: { node: Node | null }[] };
      // "count": digits re-flowing inside a counting number's own box (data-count); "tide": anything else in the
      // summary or the gap card; "page": the rest of the page.
      const what = (n: Node | null) => {
        const el = n instanceof Element ? n : n?.parentElement;
        if (el?.closest("[data-count]")) return "count";
        if (el?.closest('[data-testid="gap-switch"]')) return "history-tab";
        return el?.closest('[data-testid="summary"],[data-testid="gap-card"]') ? "tide" : "page";
      };
      for (const e of list.getEntries() as Shift[])
        w.__shifts.push({ at: e.startTime, value: e.value, what: e.sources.map((x) => what(x.node)) });
    }).observe({ type: "layout-shift", buffered: true });
    const shown = (sel: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length > 0) ?? null;
    const tick = (t: number) => {
      const summary = shown('[data-testid="summary"]');
      if (summary) {
        const hero = summary.querySelector<HTMLElement>('[data-testid="hero-value"]');
        const line = summary.querySelector<HTMLElement>('[data-testid="on-screen-line"]');
        // The word drawn (more than half there), not the one screen readers get.
        const label = [...summary.querySelectorAll<HTMLElement>('#sold-now [data-testid="hero-label"] > span')].find(
          (el) => Number(getComputedStyle(el).opacity) > 0.5,
        );
        const vessel = [...summary.querySelectorAll<HTMLElement>('[data-testid="vessel"]')].find(
          (el) => el.getClientRects().length > 0,
        );
        w.__tide.push({
          t,
          hero: hero?.querySelector("[aria-hidden]")?.textContent ?? "",
          label: label?.textContent ?? "",
          line: line
            ? getComputedStyle(line).visibility === "hidden"
              ? 0
              : Number(getComputedStyle(line).opacity)
            : -1,
          height: document.documentElement.scrollHeight,
          heroSize: hero ? getComputedStyle(hero).fontSize : "",
          summary: (({ top, height }) => `${Math.round(top + window.scrollY)}/${Math.round(height)}`)(
            summary.getBoundingClientRect(),
          ),
          gapCard: shown('[data-testid="gap-card"]')?.getBoundingClientRect().height ?? 0,
          vessel: vessel?.querySelector(":scope > span[aria-hidden]")?.textContent ?? "",
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

const framesOf = (page: Page) => page.evaluate(() => (window as unknown as { __tide: Frame[] }).__tide);
const shiftsOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { __shifts: { at: number; value: number; what: string[] }[] }).__shifts);
/**
 * No box in the summary or the gap card moves. The only layout shifts there are a counting number's own digits
 * re-flowing inside its box (a value right-aligned or centred gets wider as it counts), far under the CLS line (0.1).
 * `page` allows shifts further down (What we see gets its sentences once quotes are in) and the History tab's count
 * (this check is counted once its last quote is in): neither is part of the tide.
 */
async function expectNoShift(page: Page, from: number, allow: string[] = []) {
  const shifts = (await shiftsOf(page)).filter((s) => s.at >= from);
  const ok = new Set(["count", ...allow]);
  expect(
    shifts.flatMap((s) => s.what).filter((w) => !ok.has(w)),
    "layout shifts outside the counting digits",
  ).toEqual([]);
  const counting = shifts.filter((s) => s.what.every((w) => w === "count"));
  expect(counting.reduce((a, s) => a + s.value, 0)).toBeLessThan(0.001);
}

/** The digits as drawn, "$3,144.40" → 3144.4. */
const dollars = (s: string) => Number(s.replace(/[^0-9.]/g, ""));

test.describe("the tide goes out", () => {
  test("a complete report starts on screen, drains, and comes to rest on the report’s numbers", async ({
    page,
    errors,
  }, info) => {
    const r = walletReport();
    const shown = moneyShown(r.totals, r.holdings);
    await recordFrames(page);
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const summary = visible(page, "summary");
    await expect(summary).toHaveAttribute("data-tide", "rest");
    await settled(page);

    // The first frame: the screen value under "On screen", the line hidden, the Vessel full. Never a made-up 0.
    const frames = await framesOf(page);
    const first = frames[0]!;
    expect(first.label).toBe("On screen");
    expect(first.hero).toBe(formatUsd(shown.onScreen!));
    expect(first.line).toBe(0);
    expect(first.vessel).toBe("100");
    for (const f of frames) {
      expect(dollars(f.hero)).toBeGreaterThanOrEqual(shown.ifSoldNow! - 0.005);
      expect(dollars(f.hero)).toBeLessThanOrEqual(shown.onScreen! + 0.005);
    }
    // It drains: many values on the way down, never back up.
    const values = frames.map((f) => dollars(f.hero));
    expect(new Set(values).size).toBeGreaterThan(10);
    values.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(values[i]! + 1e-9));

    // At rest: the report's numbers.
    await expect(summary.locator("#sold-now")).toHaveAccessibleName("If sold now");
    await expect(summary.getByTestId("hero-value").locator("[aria-hidden]")).toHaveText(formatUsd(shown.ifSoldNow!));
    await expect(summary.getByTestId("hero-value").locator(".sr-only")).toHaveText(formatUsd(shown.ifSoldNow!));
    await expect(summary.getByTestId("on-screen-line")).toHaveText(
      `On screen ${formatUsd(shown.onScreen!)} · ${formatLoss(shown.gap!)}`,
    );
    const vessel = summary.getByRole("img", { name: `${pctOf(r)}% real` }).locator("visible=true");
    await expect(vessel).toHaveText(String(pctOf(r)));
    const dd = summary.locator("dd");
    await expect(dd.nth(0)).toHaveText(formatLoss(shown.priceSlips!));
    await expect(dd.nth(1)).toHaveText(formatLoss(shown.noBuyers!));
    if (info.project.name.startsWith("mobile"))
      await expect(visible(page, "score-row")).toContainText(`${pctOf(r)}% realof the screen price`);
    const rows = gapRows(r).rows;
    const amounts = visible(page, "gap-card").getByTestId("gap-amount");
    await expect(amounts).toHaveText(rows.map((x) => formatLoss(x.lossUsd)));
    for (const a of await amounts.all()) expect(await a.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
    expect(errors).toEqual([]);
  });

  test("nothing shifts while the tide goes out: same page height, same hero size, no box moves", async ({ page }) => {
    await recordFrames(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "summary")).toHaveAttribute("data-tide", "rest");
    await settled(page);
    const frames = await framesOf(page);
    expect(new Set(frames.map((f) => f.height)).size, "page height").toBe(1);
    expect(new Set(frames.map((f) => f.summary)).size, "summary place and height").toBe(1);
    expect(new Set(frames.map((f) => f.heroSize)).size, "hero size").toBe(1);
    expect(new Set(frames.map((f) => f.gapCard)).size, "gap card height").toBe(1);
    await expectNoShift(page, frames[0]!.t);
  });

  test("while quotes come in: a running tide that steps down, the card keeps its slots, no box moves, then it lands once", async ({
    page,
  }, info) => {
    const none = nothingQuotedReport();
    const two = partialReport(2);
    const four = partialReport(4);
    const full = walletReport();
    for (const x of [two, four, full]) x.snapshotId = none.snapshotId;
    await recordFrames(page);
    await mockWalletSequence(page, TEST_WALLET, [none, two, four, full], 1100);
    await page.goto(`/w/${TEST_WALLET}`);
    const summary = visible(page, "summary");
    const screen = formatUsd(moneyShown(full.totals, full.holdings).onScreen!);

    await expect(visible(page, "progress")).toContainText("Checking sell quotes · 0 of 6");
    await expect(summary.locator("#sold-now")).toHaveAccessibleName("On screen");
    await expect(summary.getByTestId("hero-value").locator("[aria-hidden]")).toHaveText(screen);
    await expect(summary.getByRole("img", { name: "% real: still checking" }).locator("visible=true")).toHaveText("–");
    const slots = visible(page, "gap-card").getByTestId("gap-row");
    await expect(slots).toHaveCount(4);
    await expect(slots.first()).toContainText("At screen price for now");
    await expect(slots.first()).toContainText("Checking");

    await expect(visible(page, "progress")).toContainText("Checking sell quotes · 2 of 6");
    await expect(summary.locator("#sold-now")).toHaveAccessibleName("If sold now");
    await expect(summary.getByTestId("on-screen-line")).toContainText(`On screen ${screen} · `);
    await expect(summary.getByTestId("on-screen-line")).toContainText(" so far");
    await expect(summary.getByRole("img", { name: /^\d+% real so far$/ }).locator("visible=true")).toBeVisible();
    if (info.project.name.startsWith("mobile")) {
      const row = visible(page, "score-row");
      await expect(row).toContainText(/\d+% real so farof the screen price/);
      // The first line fits beside Share without spilling.
      expect(
        await row
          .locator("p")
          .first()
          .evaluate((p) => p.scrollWidth <= p.clientWidth),
      ).toBe(true);
    } else await expect(summary).toContainText("% real so far");

    await expect(page.getByTestId("progress")).toHaveCount(0, { timeout: 15_000 });
    await expect(summary).toHaveAttribute("data-tide", "rest");
    await settled(page);
    await expect(summary.getByTestId("hero-value").locator("[aria-hidden]")).toHaveText(
      formatUsd(shownTotals(full).ifSoldNow),
    );
    await expect(summary.getByRole("img", { name: `${pctOf(full)}% real` }).locator("visible=true")).toHaveText(
      String(pctOf(full)),
    );
    await expect(summary.getByTestId("tide-announce")).toHaveText(
      `If sold now ${formatUsd(shownTotals(full).ifSoldNow)}, ${pctOf(full)}% real.`,
    );
    await expect(visible(page, "gap-card").getByTestId("gap-row").locator('[data-kind="checking"]')).toHaveCount(0);

    const frames = await framesOf(page);
    // The number only ever steps down (no price lag in this basket), from the screen value to If sold now.
    const values = frames.map((f) => dollars(f.hero));
    expect(values[0]).toBe(dollars(screen));
    values.slice(1).forEach((v, i) => expect(v).toBeLessThanOrEqual(values[i]! + 1e-9));
    expect(new Set(frames.map((f) => f.gapCard)).size, "gap card height").toBe(1);
    expect(new Set(frames.map((f) => f.heroSize)).size, "hero size").toBe(1);
    // The summary and the gap card hold their place and size. (What we see, further down, has its sentences only once
    // quotes are in.)
    expect(new Set(frames.map((f) => f.summary)).size, "summary place and height").toBe(1);
    await expectNoShift(page, frames[0]!.t, ["page", "history-tab"]);
  });

  test("reduced motion: the first frame is the final one", async ({ page }) => {
    const r = walletReport();
    const shown = moneyShown(r.totals, r.holdings);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await recordFrames(page);
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "summary")).toHaveAttribute("data-tide", "rest");
    await settled(page);
    const frames = await framesOf(page);
    expect(new Set(frames.map((f) => f.hero))).toEqual(new Set([formatUsd(shown.ifSoldNow!)]));
    expect(new Set(frames.map((f) => f.label))).toEqual(new Set(["If sold now"]));
    expect(new Set(frames.map((f) => f.vessel))).toEqual(new Set([String(pctOf(r))]));
    expect(new Set(frames.map((f) => f.line))).toEqual(new Set([1]));
    // Gap rows are final: full fills, amounts at full strength.
    for (const a of await visible(page, "gap-card").getByTestId("gap-amount").all())
      expect(await a.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
    // The water wash is a still track.
    await mockWalletSequence(page, TEST_WALLET, [partialReport(2), "hang"]);
    await page.goto(`/w/${TEST_WALLET}?again`);
    const wash = page.locator(".lt-wash").locator("visible=true").first();
    await expect(wash).toBeVisible();
    expect(await wash.evaluate((e) => getComputedStyle(e, "::before").display)).toBe("none");
  });

  test("the Vessel is named and valued for screen readers, and its drawing is hidden from them", async ({ page }) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const v = visible(page, "summary")
      .getByRole("img", { name: `${pctOf(r)}% real` })
      .locator("visible=true")
      .first();
    await expect(v).toHaveText(String(pctOf(r)));
    await expect(v).toHaveAttribute("data-testid", "vessel");
    // The drawing and the number (an svg of its own, inside the span) are both hidden; the name says the value.
    await expect(v.locator(":scope > svg")).toHaveAttribute("aria-hidden", "true");
    await expect(v.locator(":scope > span")).toHaveAttribute("aria-hidden", "true");
  });

  test("a price lag reads ≈100", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletSellingAt(103.2));
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "summary")).toHaveAttribute("data-tide", "rest");
    await expect(visible(page, "summary").getByRole("img", { name: "≈100% real" }).locator("visible=true")).toHaveText(
      "≈100",
    );
  });
});

test.describe("the Vessel elsewhere", () => {
  test("Watch shows the wallet’s % real in the Vessel", async ({ page }) => {
    const r = walletReport();
    await mockWatchApi(page, { config: watchConfig() });
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "hero-value")).toBeVisible();
    await page.getByRole("link", { name: "Watch", exact: true }).locator("visible=true").first().click();
    const card = page.getByTestId("watch-card");
    const v = card.getByRole("img", { name: `${pctOf(r)}% real` });
    await expect(v).toHaveAttribute("data-testid", "vessel");
    await expect(v).toHaveText(String(pctOf(r)));
  });

  test("the landing’s app preview shows the app’s Vessel; the hero peek keeps its arc", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const preview = page.locator(".sg-wv");
    const pct = String(pctRealWhole(exampleReport().totals.pctReal.value!));
    await expect(preview.getByTestId("vessel").first()).toHaveText(pct);
    await expect(preview.locator(".sg-gauge")).toHaveCount(0);
    await expect(page.locator(".sg-peek .sg-gauge")).toHaveCount(1);
  });
});

test.describe("no sideways scroll", () => {
  test.skip(({ isMobile }) => isMobile, "one run covers every width");

  for (const colorScheme of ["light", "dark"] as const) {
    test(`from 320 to 1920, ${colorScheme}, while quotes come in, during the tide and at rest`, async ({ page }) => {
      test.setTimeout(120_000);
      await startWithPick(page, colorScheme);
      await page.emulateMedia({ colorScheme });
      for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
        const at = `${width} ${colorScheme}`;
        await page.setViewportSize({ width, height: 900 });
        await mockWalletSequence(page, TEST_WALLET, [partialReport(2), walletReport()], 400);
        await page.goto(`/w/${TEST_WALLET}?w=${width}${colorScheme}`);
        await expect(visible(page, "progress")).toBeVisible();
        expect(await sideways(page), `${at}, quotes coming in`).toBe(0);
        await expect(page.getByTestId("progress")).toHaveCount(0);
        expect(await sideways(page), `${at}, the tide going out`).toBe(0);
        await expect(visible(page, "summary")).toHaveAttribute("data-tide", "rest");
        expect(await sideways(page), `${at}, at rest`).toBe(0);
      }
    });
  }
});
