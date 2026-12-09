/**
 * The first-visit guide on the wallet page, phone and desktop: when it shows (only over a report on screen in full,
 * once per device), its steps, keys and storage, where its card goes (inside the window, the caret at the ring, never
 * over the CoinGecko credit) from 320 to 1920 px in light and dark, that nothing in the page moves (layout shifts),
 * reduced motion, accessibility, the two ways to show it again, and that returning visitors never load its code.
 *
 * Every other spec starts with the guide already seen (playwright.config.ts); this one starts as a new visitor. Every
 * /api answer is a route mock with TEST DATA from app-data.ts (built from the recorded example basket).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, settled, startWithPick, test, visible } from "../fixtures";
import {
  apiError,
  exampleReport,
  nothingQuotedReport,
  partialReport,
  shownTotals,
  tokenDetail,
  walletReport,
  walletSellingAt,
} from "../support/app-data";
import { mockToken, mockWallet, mockWalletSequence } from "../support/app-mock";
import { formatUsd, pctRealWhole } from "../../src/lib/format";
import type { WalletReport } from "../../src/contracts";

test.use({ storageState: { cookies: [], origins: [] } });

const KEY = "lowtide:guide";
const ABOUT_100 = "If sold now ÷ On screen. About 100% real means a full sale would pay about what the screen shows.";
const realBody = (n: number) =>
  `If sold now ÷ On screen. ${n}% real means about $${n} of every $100 on screen would come back in a full sale.`;
const BODY = {
  1: "What most wallet apps show: each amount × its CoinGecko price, added up.",
  2: "What live Jupiter sell quotes would pay for each whole bag, after the price slips and swap fees.",
} as const;

const guide = (page: Page) => page.getByRole("dialog", { name: /^Guide, \d of 3/ });
const atStep = (page: Page, n: number) => page.getByRole("dialog", { name: new RegExp(`^Guide, ${n} of 3`) });
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const pctOf = (r: WalletReport) => pctRealWhole(r.totals.pctReal.value!);

/** A visitor who has closed the guide before. */
const seenBefore = (page: Page) => page.addInitScript((k) => localStorage.setItem(k, "done"), KEY);

/** Requests for the guide's own code (it loads only when it shows). */
function guideLoads(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (/\/assets\/FirstVisitGuide-[^/]+\.js$/.test(r.url())) urls.push(r.url());
  });
  return urls;
}

/** The window has stopped scrolling and nothing in the guide is still animating. */
async function atRest(page: Page) {
  const still = () =>
    page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          const y = window.scrollY;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const layer = document.querySelector('[data-testid="guide"]');
              const moving = layer?.getAnimations({ subtree: true }).some((a) => a.playState === "running") ?? false;
              resolve(window.scrollY === y && !moving);
            }),
          );
        }),
    );
  await expect.poll(still, { timeout: 10_000, intervals: [50] }).toBe(true);
}

async function openWallet(page: Page, report = walletReport()) {
  await mockWallet(page, report.address, report);
  await page.goto(`/w/${report.address}`);
  await expect(atStep(page, 1)).toBeVisible();
}

/**
 * No guide on this page. The guide opens 300 ms after the report comes to rest (FirstVisitGuide's REST_BEFORE_OPEN_MS):
 * once the page has held at rest for twice that, it would be open.
 */
async function noGuide(page: Page) {
  await settled(page, 600);
  await expect(guide(page)).toHaveCount(0);
}

type Rect = { left: number; top: number; right: number; bottom: number };

/** Where the ring, the card, its caret, the credit and the tab bar are (window coordinates). */
const geometry = (page: Page) =>
  page.evaluate(() => {
    const r = (el: Element | Range): Rect => {
      const b = el.getBoundingClientRect();
      return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    };
    const shown = (sel: string) => [...document.querySelectorAll(sel)].filter((el) => el.getClientRects().length > 0);
    const card = document.querySelector('[data-testid="guide-card"]')!;
    const step = Number(/(\d) of 3/.exec(card.textContent ?? "")?.[1]);
    // What the number draws (its text, not the width of its line).
    const range = document.createRange();
    range.selectNodeContents(
      shown(
        [
          '[data-testid="on-screen-line"]',
          '[data-testid="hero-value"] > [aria-hidden]',
          '[data-guide="real"] [role="img"]',
        ][step - 1]!,
      )[0]!,
    );
    return {
      step,
      ring: r(document.querySelector('[data-testid="guide-ring"]')!),
      card: r(card),
      caret: r(document.querySelector('[data-testid="guide-caret"]')!),
      target: r(range),
      credits: shown('[data-testid="attribution"]').map(r),
      tabs: shown('nav[aria-label="Tabs"]').map(r)[0] ?? null,
      width: document.documentElement.clientWidth,
      height: window.innerHeight,
    };
  });

/** The card is inside the window (16 px in, above the tab bar), its caret sits between it and the ring and points into the ring, and it covers no credit. */
async function expectPlaced(page: Page, where: string) {
  await atRest(page);
  const g = await geometry(page);
  const at = `${where}, step ${g.step}`;
  const floor = g.tabs ? g.tabs.top : g.height;
  expect(g.card.left, at).toBeGreaterThanOrEqual(15.5);
  expect(g.card.right, at).toBeLessThanOrEqual(g.width - 15.5);
  expect(g.card.top, at).toBeGreaterThanOrEqual(15.5);
  expect(g.card.bottom, at).toBeLessThanOrEqual(floor - 15.5);
  // The ring goes around its number.
  const mid = { x: (g.target.left + g.target.right) / 2, y: (g.target.top + g.target.bottom) / 2 };
  expect(
    mid.x > g.ring.left && mid.x < g.ring.right && mid.y > g.ring.top && mid.y < g.ring.bottom,
    `${at}: ring around its number`,
  ).toBe(true);
  // The caret: in the gap between the ring and the card, touching the card, pointing into the ring.
  const c = g.caret;
  const cx = (c.left + c.right) / 2;
  const cy = (c.top + c.bottom) / 2;
  if (Math.abs(c.bottom - g.card.top) < 1.5) {
    expect(c.top, `${at}: caret under the ring`).toBeGreaterThanOrEqual(g.ring.bottom - 0.5);
    expect(cx > g.ring.left + 8 && cx < g.ring.right - 8, `${at}: caret under the ring`).toBe(true);
  } else if (Math.abs(c.top - g.card.bottom) < 1.5) {
    expect(c.bottom, `${at}: caret over the ring`).toBeLessThanOrEqual(g.ring.top + 0.5);
    expect(cx > g.ring.left + 8 && cx < g.ring.right - 8, `${at}: caret over the ring`).toBe(true);
  } else {
    expect(Math.abs(c.right - g.card.left), `${at}: caret on the card's left edge`).toBeLessThan(1.5);
    expect(c.left, `${at}: caret right of the ring`).toBeGreaterThanOrEqual(g.ring.right - 0.5);
    expect(cy > g.ring.top + 8 && cy < g.ring.bottom - 8, `${at}: caret beside the ring`).toBe(true);
  }
  for (const k of g.credits) {
    const over = g.card.left < k.right && k.left < g.card.right && g.card.top < k.bottom && k.top < g.card.bottom;
    expect(over, `${at}: the credit stays uncovered`).toBe(false);
  }
}

test.describe("first-visit guide", () => {
  test('shows on the first wallet page: Next, Back and the arrow keys step through it, Got it stores "done" for good', async ({
    page,
    errors,
  }) => {
    const report = walletReport();
    await openWallet(page, report);
    const card = atStep(page, 1);
    await expect(card).toHaveAttribute("aria-modal", "false");
    await expect(card.getByRole("heading", { name: "On screen" })).toBeVisible();
    await expect(card).toContainText(BODY[1]);
    await expect(card.getByRole("button", { name: "Next" })).toBeFocused();
    await expect(card.getByRole("button", { name: "Skip" })).toBeVisible();
    await expect(card.getByRole("button", { name: "Close guide" })).toBeVisible();

    await card.getByRole("button", { name: "Next" }).click();
    const two = atStep(page, 2);
    await expect(two.getByRole("heading", { name: "If sold now" })).toBeVisible();
    await expect(two).toContainText(BODY[2]);
    await expect(two.getByRole("button", { name: "Next" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(atStep(page, 1)).toBeVisible();
    await page.keyboard.press("ArrowLeft");
    await expect(atStep(page, 1)).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(atStep(page, 2)).toBeVisible();
    await page.keyboard.press("ArrowRight");
    const three = atStep(page, 3);
    await expect(three.getByRole("heading", { name: "% real" })).toBeVisible();
    await expect(three).toContainText(realBody(pctOf(report)));
    await expect(three.getByRole("button", { name: "Next" })).toHaveCount(0);
    await expect(three.getByRole("button", { name: "Skip" })).toHaveCount(0);
    await expect(three.getByRole("button", { name: "Got it" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(atStep(page, 3)).toBeVisible();
    await three.getByRole("button", { name: "Back" }).click();
    await expect(atStep(page, 2).getByRole("button", { name: "Next" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await atStep(page, 3).getByRole("button", { name: "Got it" }).click();
    await expect(guide(page)).toHaveCount(0);
    expect(await stored(page)).toBe("done");
    // Focus goes back where it was: nothing had it, so the page title.
    await expect(page.locator("#main h1")).toBeFocused();

    const loads = guideLoads(page);
    await page.reload();
    await expect(visible(page, "hero-value")).toBeVisible();
    await noGuide(page);
    expect(loads).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const [how, close] of [
    ["Skip", (page: Page) => atStep(page, 1).getByRole("button", { name: "Skip" }).click()],
    ["the X", (page: Page) => atStep(page, 1).getByRole("button", { name: "Close guide" }).click()],
    ["Esc", (page: Page) => page.keyboard.press("Escape")],
  ] as const) {
    test(`${how} closes it and stores "done": a reload does not show it again`, async ({ page }) => {
      await openWallet(page);
      await close(page);
      await expect(guide(page)).toHaveCount(0);
      expect(await stored(page)).toBe("done");
      await page.reload();
      await expect(visible(page, "hero-value")).toBeVisible();
      await noGuide(page);
    });
  }

  test("not over the loading shapes or an error, and its code stays unloaded", async ({ page }) => {
    const loads = guideLoads(page);
    await mockWallet(page, TEST_WALLET, "hang");
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.locator('[aria-busy="true"]').first()).toBeVisible();
    await noGuide(page);
    await mockWallet(page, "example-basket", apiError.jupiterDown);
    await page.goto("/w/example-basket");
    await expect(page.getByTestId("empty-state")).toBeVisible();
    await noGuide(page);
    expect(loads).toEqual([]);
  });

  test('not over "Still checking": it shows once every quote is in', async ({ page }) => {
    const partial = partialReport(2);
    const none = nothingQuotedReport();
    const full = walletReport();
    none.snapshotId = partial.snapshotId;
    full.snapshotId = partial.snapshotId;
    await mockWalletSequence(page, TEST_WALLET, [none, partial, full], 900);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "progress")).toContainText("0 of 6");
    await expect(guide(page)).toHaveCount(0);
    await expect(visible(page, "progress")).toContainText("2 of 6");
    await expect(guide(page)).toHaveCount(0);
    await expect(atStep(page, 1)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("progress")).toHaveCount(0);
  });

  test("shows with the example basket, with % real as the page shows it", async ({ page }) => {
    const report = exampleReport();
    await mockWallet(page, "example-basket", report);
    await page.goto("/w/example-basket");
    await expect(atStep(page, 1)).toBeVisible();
    const n = pctOf(report);
    await expect(page.getByRole("img", { name: `${n}% real` }).locator("visible=true")).toHaveCount(1);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(atStep(page, 3)).toContainText(realBody(n));
  });

  test("when the quote beat the screen price (shown as about 100%), step 3 says so", async ({ page }) => {
    const report = walletSellingAt(103.2);
    await openWallet(page, report);
    await expect(page.getByRole("img", { name: "≈100% real" }).locator("visible=true")).toHaveCount(1);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect(atStep(page, 3)).toContainText(ABOUT_100);
  });

  for (const theme of ["dark", "light"] as const) {
    test(`${theme}: the card stays in the window, its caret points at the ring and the credit stays clear, 320 to 1920 px`, async ({
      page,
    }) => {
      test.setTimeout(120_000);
      await startWithPick(page, theme);
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize({ width: 320, height: 568 });
      await openWallet(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      // The card takes the other theme, so it stands out.
      await expect(page.getByTestId("guide-card")).toHaveAttribute("data-theme", theme === "dark" ? "light" : "dark");
      let step = 1;
      for (const [width, height] of [
        [320, 568],
        [390, 844],
        [768, 1024],
        [1024, 768],
        [1440, 900],
        [1920, 1080],
      ] as const) {
        await page.setViewportSize({ width, height });
        // Every step at this size, each after a step change (which scrolls its number into view).
        for (const to of step === 1 ? [2, 3, 2, 1] : [2, 1, 2, 3]) {
          await page.keyboard.press(to > step ? "ArrowRight" : "ArrowLeft");
          step = to;
          await expect(atStep(page, step)).toBeVisible();
          await expectPlaced(page, `${theme} ${width}x${height}`);
        }
      }
    });
  }

  test("nothing in the page moves while stepping: no layout shift, the numbers and the credit stay put", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __shifts: { at: number; value: number }[] };
      w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number })[])
          w.__shifts.push({ at: e.startTime, value: e.value });
      }).observe({ type: "layout-shift", buffered: true });
    });
    // Checked 10 s ago: "updated 10s ago" keeps two digits (and stays live) while the guide steps, so the freshness
    // label beside the hero keeps its width.
    const report = walletReport(10);
    await openWallet(page, report);
    // The page's own reveal (the hero, the Vessel, the bar) comes to rest first: from then on, nothing may move.
    await expect(visible(page, "hero-value").locator("[aria-hidden]")).toHaveText(
      formatUsd(shownTotals(report).ifSoldNow),
    );
    await expect(
      page
        .getByRole("img", { name: `${pctOf(report)}% real` })
        .locator("visible=true")
        .locator("[data-count]"),
    ).toHaveText(String(pctOf(report)));
    await settled(page);
    await atRest(page);
    const from = await page.evaluate(() => performance.now());
    const where = () =>
      page.evaluate(() =>
        ['[data-testid="summary"]', '[data-testid="gap-card"]', '[data-testid="attribution"]'].map((s) => {
          const el = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length > 0)!;
          const b = el.getBoundingClientRect();
          return [Math.round(b.left + window.scrollX), Math.round(b.top + window.scrollY)];
        }),
      );
    const start = await where();
    // With motion on: the card pops in and the ring glides to the next number. The glide is on the ring for 280 ms
    // only, so it is noted as the step sets it, not read after the click returns (which can be later on a busy machine).
    await page.getByTestId("guide-ring").evaluate((ring) => {
      const w = window as unknown as { __glides: string[] };
      w.__glides = [];
      new MutationObserver(() => w.__glides.push(getComputedStyle(ring).transitionDuration)).observe(ring, {
        attributes: true,
        attributeFilter: ["style"],
      });
    });
    await atStep(page, 1).getByRole("button", { name: "Next" }).click();
    expect(await page.getByTestId("guide-card").evaluate((el) => el.getAnimations().length)).toBeGreaterThan(0);
    const glides = await page.evaluate(() => (window as unknown as { __glides: string[] }).__glides);
    expect(glides.filter((d) => d !== "0s").length, `the ring's transitions: ${glides.join(", ")}`).toBeGreaterThan(0);
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowLeft", "ArrowRight", "ArrowRight"]) {
      await atRest(page);
      expect(await where()).toEqual(start);
      await page.keyboard.press(key);
    }
    await atRest(page);
    await expectPlaced(page, "stepping");
    await atStep(page, 3).getByRole("button", { name: "Got it" }).click();
    await expect(guide(page)).toHaveCount(0);
    await atRest(page);
    await settled(page);
    expect(await where()).toEqual(start);
    const shifts = await page.evaluate(
      () => (window as unknown as { __shifts: { at: number; value: number }[] }).__shifts,
    );
    // Every shift while stepping, even those right after a click or a key (which CLS would not count).
    expect(shifts.filter((s) => s.at >= from)).toEqual([]);
  });

  test("reduced motion: the card does not pop and the ring does not glide; steps simply swap", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openWallet(page);
    // Nothing in the guide moves for longer than the app's reduced-motion floor (0.01 ms), and neither the card's pop
    // nor the ring's fade or glide is there at all.
    const still = () =>
      page.evaluate(() => {
        const all = document.querySelector('[data-testid="guide"]')!.getAnimations({ subtree: true });
        return {
          named: all.map((a) => (a as CSSAnimation).animationName).filter(Boolean),
          longest: Math.max(0, ...all.map((a) => Number(a.effect?.getComputedTiming().duration) || 0)),
          glide: (document.querySelector('[data-testid="guide-ring"]') as HTMLElement).style.transition,
        };
      });
    for (const key of [null, "ArrowRight", "ArrowRight", "ArrowLeft"]) {
      if (key) await page.keyboard.press(key);
      const s = await still();
      expect(s.named).toEqual([]);
      expect(s.longest).toBeLessThan(1);
      expect(s.glide).toBe("");
    }
    await expectPlaced(page, "reduced motion");
  });

  test('a non-modal dialog named "Guide, 1 of 3", focus on Next at open and back on close, and no serious axe issues', async ({
    page,
  }) => {
    await openWallet(page);
    const card = atStep(page, 1);
    await expect(card).toHaveAttribute("role", "dialog");
    await expect(card).toHaveAttribute("aria-modal", "false");
    await expect(card).toHaveAccessibleName("Guide, 1 of 3 On screen");
    await expect(card).toHaveAccessibleDescription(BODY[1]);
    const nextButton = card.getByRole("button", { name: "Next" });
    await expect(nextButton).toBeFocused();
    // It opened by itself, so the focused button shows no ring until a key is pressed.
    await expect(card).toHaveAttribute("data-quiet-focus", "true");
    expect(await nextButton.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
    await page.keyboard.press("Shift");
    await expect(card).not.toHaveAttribute("data-quiet-focus");
    await expect(nextButton).toBeFocused();
    expect(await nextButton.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
    // The step dots are not read out.
    expect(
      await card
        .locator('span[aria-hidden="true"]')
        .first()
        .evaluate((el) => el.querySelectorAll("span").length),
    ).toBe(3);
    await expectNoSeriousA11y(page);
    await page.keyboard.press("ArrowRight");
    await expect(atStep(page, 2)).toHaveAccessibleName("Guide, 2 of 3 If sold now");
    await page.keyboard.press("ArrowRight");
    await expectNoSeriousA11y(page);
    await page.keyboard.press("Escape");
    await expect(guide(page)).toHaveCount(0);
    await expect(page.locator("#main h1")).toBeFocused();
  });

  test("keyboard only: Tab goes round the card's buttons, Enter steps, Esc closes and focus comes back", async ({
    page,
    errors,
  }) => {
    await openWallet(page);
    const focused = (card: ReturnType<typeof atStep>, name: string) =>
      expect(card.getByRole("button", { name, exact: true })).toBeFocused();
    const one = atStep(page, 1);
    await focused(one, "Next");
    // The card sits at the end of the page: Tab stays in it, round its three buttons, both ways.
    for (const name of ["Close guide", "Skip", "Next", "Close guide"]) {
      await page.keyboard.press("Tab");
      await focused(one, name);
    }
    await page.keyboard.press("Shift+Tab");
    await focused(one, "Next");
    await page.keyboard.press("Shift+Tab");
    await focused(one, "Skip");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await focused(atStep(page, 2), "Next");
    await page.keyboard.press("Enter");
    const three = atStep(page, 3);
    await focused(three, "Got it");
    await page.keyboard.press("Shift+Tab");
    await focused(three, "Back");
    await page.keyboard.press("Enter");
    await focused(atStep(page, 2), "Next");
    await page.keyboard.press("Escape");
    await expect(guide(page)).toHaveCount(0);
    await expect(page.locator("#main h1")).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('the wallet menu’s "Show the 3-step guide" starts it at step 1, and Esc gives focus back to the menu button', async ({
    page,
  }) => {
    await seenBefore(page);
    const loads = guideLoads(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "hero-value")).toBeVisible();
    await noGuide(page);
    expect(loads).toEqual([]);

    const opener = visible(page, (page.viewportSize()?.width ?? 0) >= 1024 ? "sidebar-wallet" : "wallet-chip");
    const showAgain = async () => {
      await opener.click();
      const menu = page.getByTestId("wallet-menu");
      await expect(menu.getByRole("separator")).toBeVisible();
      await menu.getByRole("button", { name: "Show the 3-step guide" }).click();
      await expect(menu).toBeHidden();
    };
    await showAgain();
    await expect(atStep(page, 1)).toBeVisible();
    await expect(atStep(page, 1).getByRole("button", { name: "Next" })).toBeFocused();
    // Asked for, not opened by itself: focus shows as it does anywhere else.
    await expect(atStep(page, 1)).not.toHaveAttribute("data-quiet-focus");
    expect(loads.length).toBe(1);
    await page.keyboard.press("ArrowRight");
    await expect(atStep(page, 2)).toBeVisible();
    // Asked again while it is open: from step 1 again.
    await showAgain();
    await expect(atStep(page, 1)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(guide(page)).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(new URL(page.url()).search).toBe("");
  });

  test('from a token page, "Show the 3-step guide" goes to the wallet first', async ({ page }, info) => {
    test.skip(
      info.project.name.startsWith("mobile"),
      "the phone token page has no wallet menu (back and bell); the sidebar has it from 1024 px",
    );
    await seenBefore(page);
    const report = walletReport();
    await mockWallet(page, TEST_WALLET, report);
    await mockToken(page, mintOf("DELIA"), tokenDetail(report, "DELIA"));
    await page.goto(`/w/${TEST_WALLET}/t/${mintOf("DELIA")}`);
    await expect(visible(page, "token-hero")).toBeVisible();
    await visible(page, "sidebar-wallet").click();
    await page.getByTestId("wallet-menu").getByRole("button", { name: "Show the 3-step guide" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    await expect(atStep(page, 1)).toBeVisible();
    await expectPlaced(page, "from a token page");
  });

  test('How’s "Show me on a wallet" opens the example basket at step 1 when no wallet is in view, with nothing added to the address', async ({
    page,
  }) => {
    await seenBefore(page);
    await mockWallet(page, "example-basket", exampleReport());
    await page.goto("/how");
    const link = page.getByRole("link", { name: "Show me on a wallet" });
    await expect(link).toHaveAttribute("href", "/w/example-basket");
    await link.click();
    await expect(page).toHaveURL(/\/w\/example-basket$/);
    await expect(atStep(page, 1)).toBeVisible();
    await expectNoSeriousA11y(page);
  });

  test('How’s "Show me on a wallet" opens the wallet last in view in this tab', async ({ page }, info) => {
    test.skip(
      info.project.name.startsWith("mobile"),
      "How is the header ? from 1024 px; phones reach it from the landing (a new tab session)",
    );
    await seenBefore(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "hero-value")).toBeVisible();
    // The header ? lands on the landing's "Nothing hidden"; its link leads on to How.
    const help = page.getByTestId("help-how");
    const toHow = async () => {
      await help.click();
      await expect(page).toHaveURL(/\/#how-we-calculate$/);
      await page.getByTestId("s8").getByRole("link", { name: "Read how we calculate" }).click();
      await expect(page).toHaveURL(/\/how$/);
    };
    await toHow();
    await page.getByRole("link", { name: "Show me on a wallet" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    await expect(atStep(page, 1)).toBeVisible();
    // A later visit to the same wallet does not bring it back: the ask was used.
    await page.keyboard.press("Escape");
    await toHow();
    await page.goBack();
    await page.goBack();
    await expect(visible(page, "hero-value")).toBeVisible();
    await noGuide(page);
  });

  test("never on the landing, a share page or over Check a wallet, and its code stays unloaded there", async ({
    page,
  }) => {
    const loads = guideLoads(page);
    for (const path of ["/", "/s/72", "/w"]) {
      await page.goto(path);
      await noGuide(page);
    }
    expect(loads).toEqual([]);
  });
});
