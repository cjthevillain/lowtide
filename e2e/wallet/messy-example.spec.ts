/**
 * The messy example basket: the Simple | Messy switch on the example report, the messy report itself (every status and
 * the transfer-tax line, from the recorded fixture), Check a wallet's example cards, the landing's peek switch and S2 line, and
 * the share sheet marking it as an example. Every /api answer is a route mock with TEST DATA (messy-data.ts,
 * app-data.ts, landing-mock.ts).
 */
import type { Page } from "@playwright/test";
import {
  catchCopies,
  copiedText,
  expect,
  expectNear,
  expectNoSeriousA11y,
  settled,
  sideways,
  startWithPick,
  test,
} from "../fixtures";
import { apiError, exampleReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import { LOCAL_TIME, mockLanding, unexpected } from "../support/landing-mock";
import { MESSY_FIXTURE_PATH, messyLive, messyReport } from "../support/messy-data";
import { EXAMPLE_LABEL, EXAMPLE_MESSY_LABEL } from "../../src/engine/example-basket";
import { formatTokenAmount } from "../../src/lib/format";
import { pctRealWhole } from "../../src/contracts/format";
import type { WalletReport } from "../../src/contracts";

const SIMPLE = "example-basket";
const MESSY = "example-messy";
const pctOf = (r: WalletReport) => pctRealWhole(r.totals.pctReal.value!);

async function mockBoth(page: Page, messy: unknown = messyLive(), simple: unknown = exampleReport()) {
  await mockWallet(page, SIMPLE, simple);
  await mockWallet(page, MESSY, messy);
}

/** The switch that is on screen (the header one from 1024 px, the full-width one below). */
const theSwitch = (page: Page) =>
  page.getByRole("radiogroup", { name: "Example basket" }).locator("visible=true").first();

test.describe("the Simple | Messy switch", () => {
  test("a radio group of two links: in the header on desktop, full width under it on phones; the keys move and open", async ({
    page,
    errors,
  }, info) => {
    await mockBoth(page);
    await page.goto(`/w/${SIMPLE}`);
    const sw = theSwitch(page);
    await expect(sw).toBeVisible();
    const simple = sw.getByRole("radio", { name: "Simple" });
    const messy = sw.getByRole("radio", { name: "Messy" });
    await expect(simple).toHaveAttribute("aria-checked", "true");
    await expect(messy).toHaveAttribute("aria-checked", "false");
    await expect(simple).toHaveAttribute("href", `/w/${SIMPLE}`);
    await expect(messy).toHaveAttribute("href", `/w/${MESSY}`);
    await expect(simple).toHaveAttribute("tabindex", "0");
    await expect(messy).toHaveAttribute("tabindex", "-1");
    const box = (await sw.boundingBox())!;
    expect(Math.round(box.height)).toBe(44);
    const desktop = info.project.name === "desktop";
    const h1 = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    if (desktop) {
      // In the header row, right after the title.
      expect(box.x).toBeGreaterThan(h1.x + h1.width);
      expect(Math.abs(box.y + box.height / 2 - (h1.y + h1.height / 2))).toBeLessThan(4);
    } else {
      const main = (await page.locator("#main").boundingBox())!;
      expect(box.width).toBeGreaterThan(main.width - 40);
      const header = (await page.locator("#main header").first().boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
    }
    await simple.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(new RegExp(`/w/${MESSY}$`));
    await expect(theSwitch(page).getByRole("radio", { name: "Messy" })).toHaveAttribute("aria-checked", "true");
    // The messy one is named as itself: the heading (the wallet chip on phones) and the tab title.
    await expect(page).toHaveTitle(/Messy example · Lowtide$/);
    await expect(
      (desktop ? page.getByRole("heading", { level: 1 }) : page.getByTestId("wallet-chip")).first(),
    ).toContainText("Messy example");
    await expect(theSwitch(page).getByRole("radio", { name: "Messy" })).toBeFocused();
    await page.keyboard.press("Home");
    await expect(page).toHaveURL(new RegExp(`/w/${SIMPLE}$`));
    await theSwitch(page).getByRole("radio", { name: "Messy" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${MESSY}$`));
    expect(errors).toEqual([]);
  });

  test("its options are the same width, so picking the other one moves nothing beside it", async ({ page }, info) => {
    await mockBoth(page);
    await page.goto(`/w/${SIMPLE}`);
    const measure = async () => {
      const sw = theSwitch(page);
      await expect(sw.getByRole("radio", { checked: true })).toBeVisible();
      const opts = await sw.getByRole("radio").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
      const box = (await sw.boundingBox())!;
      const fresh = page.getByTestId("example-switch").locator("visible=true").locator("xpath=following-sibling::*[1]");
      const next = info.project.name === "desktop" ? (await fresh.boundingBox())?.x : null;
      return { opts, width: box.width, next };
    };
    const simple = await measure();
    expect(simple.opts[0]).toBeCloseTo(simple.opts[1]!, 1);
    await theSwitch(page).getByRole("radio", { name: "Messy" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${MESSY}$`));
    await expect(theSwitch(page).getByRole("radio", { name: "Messy" })).toHaveAttribute("aria-checked", "true");
    expect(await measure()).toEqual(simple);
  });

  test("only on the example reports, never on a wallet's", async ({ page }) => {
    await mockBoth(page);
    await page.goto(`/w/${MESSY}/holdings`);
    await expect(page.getByTestId("holding-row").locator("visible=true").first()).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "Example basket" })).toHaveCount(0);
  });
});

test.describe("the messy report, from the recorded fixture", () => {
  test("shows every status, and the transfer tax after the taxed token's amount", async ({ page, errors }, info) => {
    const r = messyReport();
    await mockWallet(page, MESSY, r);
    await page.goto(`/w/${MESSY}`);
    const desktop = info.project.name === "desktop";
    if (!desktop) await page.getByRole("link", { name: /^See all/ }).click();
    const rows = page.getByTestId("holding-row").locator("visible=true");
    await expect(rows).toHaveCount(r.holdings.length);
    const statuses = await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-status")));
    for (const s of ["lookalike", "no_buyers", "price_slips", "sells_in_full", "dead"])
      expect(statuses, s).toContain(s);
    for (const word of ["Lookalike", "No buyers", "Price slips", "Sells in full", "Dead"])
      await expect(rows.filter({ hasText: word }).first()).toBeVisible();
    // The taxed row: "{amount} ZCAT · 3% token fee" (the warn part says the fee); on phones "3% token fee" on its own
    // line under the amount, with no dot.
    const zcat = r.holdings.find((h) => h.token.symbol === "ZCAT")!;
    const pct = `${zcat.transferFeeBps.value! / 100}%`;
    const taxed = rows.filter({ hasText: zcat.token.name });
    const tax = taxed.getByTestId("transfer-tax").locator("visible=true");
    await expect(tax).toHaveCount(1);
    await expect(tax).toHaveText(`· ${pct} token fee`);
    if (!desktop) {
      expect(await tax.evaluate((e) => (e as HTMLElement).innerText.trim())).toBe(`${pct} token fee`);
      const amount = (await taxed.getByText(/ ZCAT$/).boundingBox())!;
      expect((await tax.boundingBox())!.y, "the fee under the amount").toBeGreaterThanOrEqual(
        amount.y + amount.height - 1,
      );
    }
    if (desktop) await expect(taxed).toContainText(`${formatTokenAmount(zcat.amount.raw, zcat.amount.decimals)} ZCAT`);
    const warn = await tax.evaluate((e) => getComputedStyle(e).color);
    const fg = await taxed.evaluate((e) => getComputedStyle(e).color);
    expect(warn).not.toBe(fg);
    // Only the taxed token carries the line.
    await expect(page.getByTestId("transfer-tax").locator("visible=true")).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("What we see names the lookalike in its third line, on every width", async ({ page }) => {
    const r = messyReport();
    await mockWallet(page, MESSY, r);
    await page.goto(`/w/${MESSY}`);
    const look = r.holdings.find((h) => h.reasons.some((x) => x.code === "lookalike"))!;
    const words = look.reasons.find((x) => x.code === "lookalike")!.text;
    expect(words).toMatch(/^Same symbol as Pepe \(PEPE\), a bigger coin/);
    const lines = page.getByTestId("what-we-see").locator("visible=true").getByTestId("see-line");
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(2)).toHaveText(words);
    await expect(lines.nth(2)).toHaveAttribute("data-tone", "down");
    await expect(lines.nth(2)).toBeVisible();
    await expect(page.getByTestId("what-we-see").locator("visible=true")).not.toContainText("test sale");
  });

  test("the example line and the wallet menu say which example it is, and offer the other", async ({ page }, info) => {
    await mockBoth(page);
    await page.goto(`/w/${MESSY}`);
    const label = page.getByTestId("example-label").locator("visible=true").first();
    await expect(label).toHaveText(`Example${EXAMPLE_MESSY_LABEL}`);
    if (info.project.name === "desktop") return; // the wallet menu sheet is the phone's
    await page.getByRole("button", { name: /wallet menu/ }).click();
    const menu = page.getByTestId("wallet-menu");
    await expect(menu).toContainText("Messy · Real tokens with example amounts.");
    await menu.getByRole("button", { name: "Open the simple example" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${SIMPLE}$`));
    // The simple one's words, up to its recording time (shown in the visitor's clock).
    await expect(page.getByTestId("example-label").locator("visible=true").first()).toContainText(
      `Example${exampleReport().example!.label.replace(/ \d.*UTC$/, "")}`,
    );
    await page.getByRole("button", { name: /wallet menu/ }).click();
    await expect(page.getByTestId("wallet-menu")).toContainText("Simple · Real tokens with example amounts.");
    await expect(page.getByTestId("wallet-menu").getByRole("button", { name: "Open the messy example" })).toBeVisible();
    expect(EXAMPLE_LABEL).toBe("Real tokens, live quotes, example amounts.");
  });

  test("the share sheet and its link say it is the example basket", async ({ page, context }) => {
    const r = messyLive();
    await mockBoth(page, r);
    await page.goto(`/w/${MESSY}`);
    const pct = r.share!.pctReal;
    await page
      .getByRole("button", { name: `Share ${pct}%` })
      .locator("visible=true")
      .first()
      .click();
    const sheet = page.getByRole("dialog", { name: `Share ${pct}%` });
    await expect(sheet.getByTestId("share-text")).toContainText(`This example basket is ${pct}% real.`);
    await catchCopies(page);
    await sheet.getByRole("button", { name: "Copy text" }).click();
    const text = await copiedText(page);
    expect(text).toMatch(new RegExp(`/s/${pct}\\?example=1(&|$)`));
    const page2 = await context.newPage();
    await page2.goto(`/s/${pct}?example=1`);
    await expect(page2.getByRole("heading", { level: 1 })).toContainText("This example basket");
  });
});

test.describe("Check a wallet's example cards", () => {
  test("one card per example, one under the other, with its live ring and line; the sheet fits the screen", async ({
    page,
    errors,
  }) => {
    const simple = exampleReport();
    const messy = messyLive();
    await mockBoth(page, messy, simple);
    await page.goto("/w");
    const dialog = page.getByRole("dialog", { name: "Check a wallet" });
    const cards = dialog.getByTestId("example-card");
    await expect(dialog.getByRole("heading", { level: 3, name: "Or open an example" })).toBeVisible();
    await expect(dialog.getByTestId("example-cards")).toContainText("Real tokens, example amounts");
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toHaveAttribute("href", `/w/${SIMPLE}`);
    await expect(cards.nth(1)).toHaveAttribute("href", `/w/${MESSY}`);
    await expect(cards.nth(0)).toContainText(`Simple example${simple.holdings.length} tokens · ${pctOf(simple)}% real`);
    await expect(cards.nth(1)).toContainText(`Messy example${messy.holdings.length} tokens · ${pctOf(messy)}% real`);
    const a = (await cards.nth(0).boundingBox())!;
    const b = (await cards.nth(1).boundingBox())!;
    expect(b.y).toBeGreaterThan(a.y + a.height);
    expect(Math.round(a.width)).toBe(Math.round(b.width));
    const panel = (await dialog.locator(".lt-sheet-panel").boundingBox())!;
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.y + panel.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await expect(dialog.getByRole("button", { name: "How we protect you" })).toHaveCount(0);
    await cards.nth(1).click();
    await expect(page).toHaveURL(new RegExp(`/w/${MESSY}$`));
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("loading keeps the card's size; an example that cannot be had says what it is, without a number", async ({
    page,
    errors,
  }) => {
    await mockWallet(page, SIMPLE, "hang");
    await mockWallet(page, MESSY, apiError.coingeckoDown);
    await page.goto("/w");
    const cards = page.getByRole("dialog", { name: "Check a wallet" }).getByTestId("example-card");
    await expect(cards.nth(0)).toHaveAttribute("data-state", "loading");
    await expect(cards.nth(1)).toHaveAttribute("data-state", "unavailable");
    await expect(cards.nth(1)).toContainText("Messy exampleLive quotes, example amounts");
    const h0 = (await cards.nth(0).boundingBox())!.height;
    const h1 = (await cards.nth(1).boundingBox())!.height;
    expect(Math.abs(h0 - h1)).toBeLessThan(1);
    expect(unexpected(errors)).toEqual([]);
  });
});

test.describe("landing: the peek switch and the S2 line", () => {
  test("Messy asks for its snapshot once, on the first tap, and the card shows its numbers", async ({
    page,
    errors,
  }) => {
    await mockLanding(page);
    const asked: string[] = [];
    await page.route(
      (u) => u.pathname === `/api/wallet/${MESSY}`,
      (r) => {
        asked.push(r.request().url());
        return r.fulfill({ status: 200, contentType: "application/json", path: MESSY_FIXTURE_PATH });
      },
    );
    await page.goto("/");
    const peek = page.getByTestId("peek");
    const sw = peek.getByRole("radiogroup", { name: "Example basket" });
    await expect(sw.getByRole("radio", { name: "Simple" })).toHaveAttribute("aria-checked", "true");
    await expect(peek.getByTestId("peek-value")).toBeVisible();
    // The switch sits first in the summary head, above "If sold now".
    // Measured once both are on screen: the label can be swapped in a moment after the value.
    const label = peek.locator(".sg-sum-label");
    await expect(label).toBeVisible();
    await expect
      .poll(async () => {
        const [s, l] = [await sw.boundingBox(), await label.boundingBox()];
        return s && l ? { above: s.y + s.height <= l.y, height: Math.round(s.height) } : null;
      })
      .toEqual({ above: true, height: 44 });
    expect(asked).toEqual([]);
    await sw.getByRole("radio", { name: "Messy" }).click();
    await expect(sw.getByRole("radio", { name: "Messy" })).toHaveAttribute("aria-checked", "true");
    await expect(peek).toHaveAttribute("data-example", MESSY);
    await settled(page);
    const messy = messyReport();
    await expect(peek.locator(".sg-sum-meta")).toContainText(new RegExp(`^Example · quoted ${LOCAL_TIME}$`));
    await expect(peek.getByTestId("peek-value")).toContainText(
      messy.totals.ifSoldNowUsd.value!.toLocaleString("en-US", { maximumFractionDigits: 0 }).split(",")[0]!,
    );
    await sw.getByRole("radio", { name: "Simple" }).click();
    await sw.getByRole("radio", { name: "Messy" }).click();
    await settled(page);
    expect(asked).toHaveLength(1);
    // The ask box's example stays on Simple.
    await expect(page.getByTestId("s1").getByRole("link", { name: "Try the example" })).toHaveAttribute(
      "href",
      `/w/${SIMPLE}`,
    );
    expect(errors).toEqual([]);
  });

  test("the peek switch keeps the keyboard focus through the swap and the drain; a click keeps it too", async ({
    page,
    errors,
  }, info) => {
    await mockLanding(page);
    await page.route(
      (u) => u.pathname === `/api/wallet/${MESSY}`,
      (r) => r.fulfill({ status: 200, contentType: "application/json", path: MESSY_FIXTURE_PATH }),
    );
    await page.goto("/");
    const peek = page.getByTestId("peek");
    const sw = peek.getByRole("radiogroup", { name: "Example basket" });
    const simple = sw.getByRole("radio", { name: "Simple", exact: true });
    const messy = sw.getByRole("radio", { name: "Messy", exact: true });
    await expect(peek.getByTestId("peek-value")).toBeVisible();
    await settled(page);
    // From the switch's top to the bottom of the summary head: the same for either basket, so nothing below moves.
    const head = () =>
      peek.evaluate((el) => {
        const s = el.querySelector("[data-testid=peek-switch]")!.getBoundingClientRect();
        const h = el.querySelector(".sg-sum-head")!.getBoundingClientRect();
        return Math.round(h.bottom - s.top);
      });
    // The designed height within 2 px; then exactly the same after every swap.
    const height = await head();
    expectNear(height, info.project.name === "desktop" ? 172 : 164, "the peek's head");
    const widths = () => sw.getByRole("radio").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    const before = await widths();
    expect(before[0]).toBeCloseTo(before[1]!, 1);
    const on = async (radio: typeof simple, example: string) => {
      await expect(radio).toHaveAttribute("aria-checked", "true");
      await expect(peek).toHaveAttribute("data-example", example);
      await expect(radio).toBeFocused();
    };
    // The messy basket is asked for on the first swap, not before.
    const messyIn = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/wallet/${MESSY}`);
    await simple.focus();
    await page.keyboard.press("ArrowRight");
    await on(messy, MESSY);
    // Still there once the new basket's numbers are in and its drain has run.
    await messyIn;
    await expect(messy).toBeFocused();
    await settled(page);
    await expect(messy).toBeFocused();
    expect(await head()).toBe(height);
    expect(await widths()).toEqual(before);
    await page.keyboard.press("ArrowLeft");
    await on(simple, SIMPLE);
    await page.keyboard.press("End");
    await on(messy, MESSY);
    await settled(page);
    await expect(messy).toBeFocused();
    await page.keyboard.press("Home");
    await on(simple, SIMPLE);
    await settled(page);
    await expect(simple).toBeFocused();
    await messy.click();
    await on(messy, MESSY);
    await settled(page);
    await expect(messy).toBeFocused();
    expect(errors).toEqual([]);
  });

  test("the peek switch is set like the landing's other switch: 14/18, 400 off and 600 on", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const sw = page.getByTestId("peek").getByRole("radiogroup", { name: "Example basket" });
    const type = await sw.getByRole("radio").evaluateAll((els) =>
      els.map((e) => {
        const c = getComputedStyle(e);
        return [e.getAttribute("aria-checked"), c.fontSize, c.lineHeight, c.fontWeight];
      }),
    );
    expect(type).toEqual([
      ["true", "14px", "18px", "600"],
      ["false", "14px", "18px", "400"],
    ]);
  });

  test("S2 ends its lead with a line into the messy example", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const link = page.getByTestId("s2").getByRole("link", { name: "Real wallets are messy. Open an example" });
    await expect(link).toHaveAttribute("href", `/w/${MESSY}`);
    await link.scrollIntoViewIfNeeded();
    const box = (await link.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    // On one line from 390 px up. Narrower, it breaks between its two sentences, never leaving a word or the arrow
    // alone on the second line.
    for (const width of [1440, 1024, 768, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 900 });
      // The rows the words sit on, from each text node's line boxes.
      const lines = await link.evaluate((a) => {
        const tops: number[] = [];
        const walk = document.createTreeWalker(a, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (!n.textContent!.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of range.getClientRects())
            if (r.width > 0 && !tops.some((t) => Math.abs(t - r.top) < 4)) tops.push(r.top);
        }
        return tops.length;
      });
      expect({ width, lines }).toEqual({ width, lines: width >= 390 ? 1 : 2 });
      const go = link.locator(".sg-lead-more-go");
      const goLines = await go.evaluate((e) => new Set([...e.getClientRects()].map((r) => Math.round(r.top))).size);
      expect(goLines).toBe(1);
    }
  });
});

test.describe("layout and accessibility", () => {
  test("no sideways scroll from 320 to 1920, light and dark", async ({ page }) => {
    test.slow();
    await mockBoth(page);
    await mockLanding(page);
    await startWithPick(page, "auto");
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        for (const url of [`/w/${MESSY}`, `/w/${SIMPLE}`, "/w", "/"]) {
          await page.goto(url);
          await page.waitForLoadState("networkidle");
          const over = await sideways(page);
          expect(over, `${url} at ${width} ${theme}`).toBeLessThanOrEqual(0);
        }
      }
    }
  });

  test("axe finds nothing serious on the messy report and Check a wallet's cards", async ({ page }) => {
    await mockBoth(page);
    await page.goto(`/w/${MESSY}`);
    await page.waitForLoadState("networkidle");
    await settled(page);
    await expectNoSeriousA11y(page);
    // The sheet over the landing (whose own motion runs on): once both cards have their numbers and it has slid in.
    await page.goto("/w");
    const dialog = page.getByRole("dialog", { name: "Check a wallet" });
    await expect(dialog.locator('[data-testid="example-card"][data-state="ready"]')).toHaveCount(2);
    await dialog.evaluate((el) =>
      Promise.all(
        el
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => null)),
      ),
    );
    await expectNoSeriousA11y(page);
  });
});
