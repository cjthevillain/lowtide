/**
 * How we calculate ("/how"): a page of its own in the landing's look, outside the app shell. The worked example is the
 * landing's example-basket snapshot, served here from fixtures/example-basket.json (TEST DATA: a recording of real
 * quotes, see landing-mock.ts); the rule numbers come from the contracts.
 */
import type { Page } from "@playwright/test";
import {
  TEST_WALLET,
  expect,
  expectNoSeriousA11y,
  expectTokenColor,
  resizeTo,
  scrollToY,
  settled,
  sideways,
  startWithPick,
  test,
} from "../fixtures";
import { fixture, mockLanding, unexpected } from "../support/landing-mock";
import { mockWallet } from "../support/app-mock";
import { walletReport } from "../support/app-data";
import {
  CROSS_CHECK_PROBE_USD,
  CROSS_CHECK_RULE_PARTS,
  CURVE_POINTS_TARGET,
  DEAD_RESERVE_USD,
  DEAD_VOLUME_24H_USD,
  DUST_LINE_USD,
  FRESHNESS_TTL_SEC,
  PRICE_CACHE_SEC,
  QUOTE_CACHE_SEC,
  SELLS_IN_FULL_LINE,
} from "../../src/contracts/rules";
import { formatLoss, formatUsd, moneyShown } from "../../src/lib/format";

const ANCHORS = ["example", "numbers", "sources", "status-words", "freshness", "missing", "limits"];
const OLD_ANCHORS = ["numbers", "status-words", "freshness", "missing", "limits"];
const example = (page: Page) => page.getByTestId("how-example");
const curly = (s: string) => s.replace(/"([^"]*)"/g, "“$1”");

/** A colour token of the page, as the browser computes it. */
const ink = (page: Page, token: string) =>
  page.evaluate((t) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${t})`;
    document.querySelector(".hw")!.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, token);
const color = (page: Page, id: string) => page.getByTestId(id).evaluate((e) => getComputedStyle(e).color);

/** The example's four figures. */
const figures = (page: Page) =>
  Promise.all(
    ["how-on-screen", "how-slips", "how-no-buyers", "how-if-sold"].map((id) => page.getByTestId(id).textContent()),
  );

test.describe("How we calculate", () => {
  test("stands alone in the landing look: its nav and footer, the hero and credit, every section in order, no app shell", async ({
    page,
    errors,
  }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const res = await page.goto("/how");
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle("How we calculate · Lowtide");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How we calculate");
    await expect(page.locator(".sg.hw")).toHaveCount(1);
    // Not in the app: no sidebar, no tab bar, no Appearance control.
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expect(page.getByRole("radiogroup", { name: "Appearance" })).toHaveCount(0);
    // The landing's nav without its section links (the contents are this page's navigation), and no notch.
    const nav = page.getByRole("navigation", { name: "Site" });
    expect(await nav.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual(["/"]);
    await expect(nav.getByRole("link", { name: "Lowtide home" })).toBeVisible();
    await expect(page.getByTestId("theme-button")).toBeVisible();
    await expect(nav.getByTestId("nav-connect")).toBeVisible();
    await expect(page.locator(".nt")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Sections" })).toHaveCount(0);
    // The hero credit, then the sections in order.
    const credit = page.getByTestId("attribution").first();
    await expect(credit).toHaveText("Powered by CoinGecko API · Sell quotes: Jupiter · Balances: Solana");
    await expect(credit.getByRole("link", { name: "CoinGecko API" })).toHaveAttribute(
      "href",
      "https://www.coingecko.com/en/api",
    );
    expect(await page.locator(".hw-main > section").evaluateAll((s) => s.map((e) => e.id))).toEqual(ANCHORS);
    // CoinGecko is credited in the hero, the example, its source card and the footer.
    await expect(page.getByTestId("attribution").filter({ hasText: "Powered by CoinGecko API" })).toHaveCount(4);
    // The landing's footer, its section links back to the landing, and "Low tide now" from the same snapshot.
    const foot = page.getByTestId("s11");
    await expect(foot.getByRole("link", { name: "Share" })).toHaveAttribute("href", "/#share");
    await expect(foot.getByRole("link", { name: "What we found" })).toHaveAttribute("href", "/#research");
    await expect(foot.getByRole("link", { name: "Questions" })).toHaveAttribute("href", "/#faq");
    await expect(page.getByTestId("tide-now")).toContainText(
      `the example basket is ${Math.floor(fixture.totals.pctReal.value!)}% real`,
    );
    expect(unexpected(errors)).toEqual([]);
  });

  test("the header keeps the logo at the nav's left edge and the theme button and Connect wallet at its right", async ({
    page,
  }, info) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/how");
    const nav = page.getByRole("navigation", { name: "Site" });
    const box = async (l: ReturnType<Page["locator"]>) => (await l.boundingBox())!;
    const widths = info.project.name.startsWith("mobile") ? [390] : [1440, 1280, 1024, 768];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByTestId("nav-connect")).toBeVisible();
      const [n, logo, theme, connect, hero] = await Promise.all([
        box(nav),
        box(nav.getByRole("link", { name: "Lowtide home" })),
        box(page.getByTestId("theme-button")),
        box(page.getByTestId("nav-connect")),
        box(page.locator(".hw-hero")),
      ]);
      expect(Math.round(logo.x), `${width}: the logo at the left`).toBe(Math.round(n.x));
      expect(Math.round(connect.x + connect.width), `${width}: Connect at the right`).toBe(Math.round(n.x + n.width));
      expect(Math.round(connect.x - (theme.x + theme.width)), `${width}: the theme button 8 left of it`).toBe(8);
      // From 1280 the nav's edges are the content's, as the hero's.
      if (width >= 1280)
        expect([Math.round(n.x), Math.round(n.width)]).toEqual([Math.round(hero.x), Math.round(hero.width)]);
    }
  });

  test("the worked example is the example basket as read, to the cent, with its notes, gauge and legend", async ({
    page,
  }) => {
    await mockLanding(page);
    await page.goto("/how");
    const shown = moneyShown(fixture.totals, fixture.holdings);
    await expect(page.getByTestId("how-if-sold")).toHaveText(formatUsd(shown.ifSoldNow!));
    expect(await figures(page)).toEqual([
      formatUsd(shown.onScreen!),
      formatLoss(shown.priceSlips!),
      formatLoss(shown.noBuyers!),
      formatUsd(shown.ifSoldNow!),
    ]);
    const card = example(page);
    // The read time is in the visitor's clock, with the UTC time for screen readers.
    await expect(card.getByTestId("how-example-read")).toHaveText(
      /^The example basket, as read on \d{1,2} [A-Z][a-z]{2} 2026 · \d\d:\d\d \(2 Dec 2026, 18:13 UTC\)\. Its numbers move with the market\.$/,
    );
    await expect(card.getByTestId("how-example-read").locator("time")).toHaveAttribute(
      "title",
      "2 Dec 2026, 18:13 UTC",
    );
    await expect(card.getByText("Example basket · 6 tokens")).toBeVisible();
    await expect(
      card.getByText("Mostly Delia and FORTNITE INFINITE: selling a whole bag moves the price.", { exact: false }),
    ).toBeVisible();
    await expect(
      card.getByText("Ted Crypto: no buyer came back, but a pool still has money to sell into."),
    ).toBeVisible();
    const pct = Math.floor(fixture.totals.pctReal.value!);
    await expect(page.getByTestId("how-gauge")).toContainText(`${pct}% real`);
    await expect(page.getByTestId("how-gauge")).toContainText(
      `${formatUsd(shown.ifSoldNow!)} ÷ ${formatUsd(shown.onScreen!)}`,
    );
    const legend = await card.locator(".hw-legend li").allTextContents();
    expect(legend).toEqual([`Kept if sold now ${pct}%`, "Price slips 4%", "No buyers 11%"]);
    await expect(card.locator(".hw-bar i")).toHaveCount(3);
    await expect(card.getByRole("link", { name: "Show me on a wallet" })).toHaveAttribute("href", "/w/example-basket");
    // Known losses keep their warn and down ink.
    expect(await color(page, "how-slips")).toBe(await ink(page, "--warn-t"));
    expect(await color(page, "how-no-buyers")).toBe(await ink(page, "--down-t"));
    // The recording has no network fee: no fee sentence, only the credit.
    await expect(card.getByTestId("how-ex-credit")).toHaveText("Powered by CoinGecko API · Sell quotes: Jupiter");
  });

  test("a known network fee is said before the credit", async ({ page }) => {
    // TEST DATA: the recording with a made-up network fee of 5,000 lamports ($0.034) a sale.
    const r = structuredClone(fixture);
    const at = r.snapshotAt;
    r.totals.fees.networkFeePerSaleLamports = { value: 5000, source: "solana_rpc", at } as never;
    r.totals.fees.networkFeePerSaleUsd = {
      value: 0.034,
      source: "lowtide",
      from: ["solana_rpc", "coingecko"],
      at,
    } as never;
    await page.route(
      (u) => u.pathname === "/api/wallet/example-basket",
      (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(r) }),
    );
    await page.goto("/how");
    await expect(page.getByTestId("how-ex-credit")).toHaveText(
      "Network fee on top: about $0.03 per sale. Powered by CoinGecko API · Sell quotes: Jupiter",
    );
  });

  test("the receipt notes: under the label at 1440; across the whole row below 1024, so none is squeezed by the figure", async ({
    page,
  }, info) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/how");
    await expect(page.getByTestId("how-if-sold")).not.toHaveText("Not available");
    const rows = page.locator(".hw-rc-row");
    const phone = info.project.name.startsWith("mobile");
    for (const width of phone ? [390] : [768, 1023, 1024, 1440]) {
      if (!phone) await resizeTo(page, width, 900);
      for (let i = 0; i < 4; i++) {
        const row = rows.nth(i);
        const [box, label, value, note] = [
          (await row.boundingBox())!,
          (await row.locator("dt").boundingBox())!,
          (await row.locator(".hw-rc-v").boundingBox())!,
          (await row.locator(".hw-rc-note").boundingBox())!,
        ];
        const at = `${width}, row ${i + 1}`;
        expect(Math.abs(label.y - value.y), `${at}: label and figure on a line`).toBeLessThanOrEqual(2);
        expect(note.y, `${at}: the note under them`).toBeGreaterThanOrEqual(
          Math.max(label.y + label.height, value.y + value.height) - 1,
        );
        if (width < 1024) expect(Math.round(note.width), `${at}: the note across the row`).toBe(Math.round(box.width));
        else expect(note.x + note.width, `${at}: the note under the label`).toBeLessThan(value.x);
      }
      if (width < 1024) {
        // "Live Jupiter sell quotes for each whole amount" on one line; the Delia note in three at most.
        expect(
          (await rows.nth(3).locator(".hw-rc-note").boundingBox())!.height,
          `${width}: one line`,
        ).toBeLessThanOrEqual(19);
        expect(
          (await rows.nth(1).locator(".hw-rc-note").boundingBox())!.height,
          `${width}: three lines at most`,
        ).toBeLessThanOrEqual(3 * 18 + 1);
      }
    }
  });

  test("the hero credit: one line from 768, the CoinGecko part on a line of its own below", async ({ page }, info) => {
    await mockLanding(page);
    await page.goto("/how");
    const credit = page.getByTestId("attribution").first();
    const phone = info.project.name.startsWith("mobile");
    for (const width of phone ? [390] : [767, 768, 1023, 1024, 1440]) {
      if (!phone) await resizeTo(page, width, 900);
      const lines = Math.round((await credit.boundingBox())!.height / 16);
      expect(lines, `${width}`).toBe(width < 768 ? 2 : 1);
      await expect(credit).toHaveText("Powered by CoinGecko API · Sell quotes: Jupiter · Balances: Solana");
    }
  });

  test("while the example loads, and when it cannot load, each figure says Not available and the gauge is empty, never 0", async ({
    page,
    errors,
  }) => {
    // Held: the answer never comes.
    await page.route(
      (u) => u.pathname === "/api/wallet/example-basket",
      () => {},
    );
    await page.goto("/how");
    await expect(example(page)).toHaveAttribute("aria-busy", "true");
    expect(await figures(page)).toEqual(["Not available", "Not available", "Not available", "Not available"]);
    await expect(page.getByTestId("how-gauge")).toContainText("Not available");
    await expect(example(page).locator(".hw-gauge circle")).toHaveCount(1);
    // The bar is an empty track: the track colour, nothing filled in.
    await expectTokenColor(example(page).locator(".hw-bar"), "background-color", "--g-track");
    await expect(example(page).locator(".hw-bar > i")).toHaveCount(0);
    await expect(example(page).locator(".hw-legend")).not.toContainText("%");
    expect(await example(page).textContent()).not.toMatch(/\$0(\.00)?\b|(^|\D)0%/);
    // A missing figure is not a loss: the two deductions in plain ink (t2), not in warn or down ink.
    const t2 = await ink(page, "--t2");
    expect(await color(page, "how-slips")).toBe(t2);
    expect(await color(page, "how-no-buyers")).toBe(t2);
    // No fee known: no fee sentence, the credit stays.
    await expect(page.getByTestId("how-ex-credit")).toHaveText("Powered by CoinGecko API · Sell quotes: Jupiter");
    await expect(page.getByTestId("tide-now")).toHaveAttribute("data-state", "wait");
    // Down: the same, with what went wrong in the read line.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockLanding(page, "down");
    await page.reload();
    await expect(page.getByTestId("how-example-read")).toHaveText(
      "The example basket. CoinGecko API is not answering right now. Try again in a minute.",
    );
    expect(await figures(page)).toEqual(["Not available", "Not available", "Not available", "Not available"]);
    expect(await example(page).textContent()).not.toMatch(/\$0(\.00)?\b|(^|\D)0%/);
    expect(unexpected(errors)).toEqual([]);
  });

  test("prints the rule numbers from the contracts", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/how");
    // On screen is defined the same way as everywhere else: CoinGecko's price.
    await expect(
      page
        .locator(".hw-num-row")
        .filter({ has: page.locator("dt", { hasText: /^On screen$/ }) })
        .locator(".hw-num-text"),
    ).toHaveText("Your amount times CoinGecko’s price. This is the number most wallet apps show.");
    await expect(page.getByText(`A full sale keeps ${SELLS_IN_FULL_LINE}% or more of the screen price.`)).toBeVisible();
    await expect(
      page.getByText(
        `We ask for ${CURVE_POINTS_TARGET} sell quotes, from $${CROSS_CHECK_PROBE_USD} to the whole amount.`,
        { exact: false },
      ),
    ).toBeVisible();
    await expect(page.getByText(`${CURVE_POINTS_TARGET} quotes per token, for Clean sale`)).toBeVisible();
    await expect(
      page.getByText(
        `Sell quotes are asked each time you check, unless one is under ${QUOTE_CACHE_SEC}\u00a0seconds old, and prices are read again once ${PRICE_CACHE_SEC}\u00a0seconds old`,
        { exact: false },
      ),
    ).toBeVisible();
    await expect(page.getByText("pools for an hour, the coin list for a day", { exact: false })).toBeVisible();
    await expect(
      page.getByText(
        `Does its biggest pool hold under $${DEAD_RESERVE_USD} and trade under $${DEAD_VOLUME_24H_USD} in 24 hours?`,
      ),
    ).toBeVisible();
    for (const s of [CROSS_CHECK_RULE_PARTS.lead, CROSS_CHECK_RULE_PARTS.note])
      await expect(page.getByText(curly(s))).toBeVisible();
    await expect(page.getByText(CROSS_CHECK_RULE_PARTS.screenAbove.head)).toBeVisible();
    await expect(page.getByText(CROSS_CHECK_RULE_PARTS.quoteAbove.head)).toBeVisible();
    await expect(
      page.getByText(`Tokens worth under $${DUST_LINE_USD} on screen are not quoted.`, { exact: false }),
    ).toBeVisible();
    for (const [label, sec] of [
      ["Prices", FRESHNESS_TTL_SEC.coingecko],
      ["Sell quotes", FRESHNESS_TTL_SEC.jupiter],
      ["Balances", FRESHNESS_TTL_SEC.solana_rpc],
    ] as const)
      await expect(page.locator(".hw-tile").filter({ hasText: label })).toContainText(`${sec}\u00a0s`);
    await expect(page.locator(".hw-tile").filter({ hasText: "Prices" })).toContainText(
      `Read again once ${PRICE_CACHE_SEC}\u00a0seconds old. We aim to keep them under ${FRESHNESS_TTL_SEC.coingecko}\u00a0seconds old.`,
    );
    await expect(page.locator(".hw-tile").filter({ hasText: "Sell quotes" })).toContainText(
      `Asked when the page loads and when you refresh, unless one is under ${QUOTE_CACHE_SEC}\u00a0seconds old. We aim to keep them under ${FRESHNESS_TTL_SEC.jupiter}\u00a0seconds old.`,
    );
    await expect(page.getByText(/These are targets, not promises/)).toBeVisible();
    // Eight status words in the app's colours, and the Dead or No buyers steps.
    await expect(page.locator(".hw-status .sg-pill")).toHaveText([
      "Sells in full",
      "Price slips",
      "No buyers",
      "Dead",
      "Lookalike",
      "Not available",
      "Checking",
      "Not checked",
    ]);
    await expect(page.locator('.hw-status [data-status="dead"]')).toHaveAttribute("data-tone", "neutral");
    await expect(page.getByTestId("how-decision").locator('[data-status="dead"]')).toHaveCount(2);
    await expect(page.getByTestId("how-decision").locator('[data-status="no_buyers"]')).toHaveCount(1);
    await expect(page.locator("body")).not.toContainText(/\bsafe/i);
  });

  test("the contents stay in sight, follow the scroll, and each link lands its section clear of them", async ({
    page,
  }, info) => {
    const phone = info.project.name.startsWith("mobile");
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/how");
    const toc = page.getByTestId("how-contents");
    await expect(toc.locator("[aria-current]")).toHaveAttribute("href", "#example");
    for (const id of ANCHORS) {
      const link = toc.locator(`a[href="#${id}"]`);
      await link.click();
      await expect(page).toHaveURL(new RegExp(`/how#${id}$`));
      const top = await page.locator(`#${id}`).evaluate((e) => e.getBoundingClientRect().top);
      const bar = (await toc.boundingBox())!;
      if (phone) {
        // The chip row is stuck at the top; the section starts 18 under it.
        expect(Math.round(bar.y), `${id}: the row at the top`).toBe(0);
        expect(top, `${id}: clear of the row`).toBeGreaterThanOrEqual(bar.height);
      } else {
        // The column and the section level, 40 from the top.
        expect(Math.round(bar.y), `${id}: the column 40 from the top`).toBe(40);
        expect(Math.round(top), `${id}: 40 from the top`).toBe(40);
      }
      expect(top, `${id}: in view`).toBeLessThan(page.viewportSize()!.height / 2);
      await expect(toc.locator("[aria-current]"), id).toHaveAttribute("href", `#${id}`);
    }
    // Scrolling back up moves the current item with it.
    await page
      .locator("#numbers")
      .evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 40));
    await expect(toc.locator("[aria-current]")).toHaveAttribute("href", "#numbers");
    await expect(toc.locator("[aria-current]")).toBeInViewport();
  });

  for (const id of [...OLD_ANCHORS, "example", "sources"]) {
    test(`/how#${id} opens at its section`, async ({ page }) => {
      await mockLanding(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/how#${id}`);
      const section = page.locator(`#${id}`);
      await expect(section).toBeInViewport();
      const top = await section.evaluate((e) => e.getBoundingClientRect().top);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top).toBeLessThan(200);
    });
  }

  test("no sideways scroll from 320 to 1920, light and dark; the landing colours and bar in each", async ({
    page,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "one window, resized");
    test.setTimeout(90_000);
    await mockLanding(page);
    await startWithPick(page, "auto");
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto("/how");
      await expect(page.getByTestId("how-if-sold")).not.toHaveText("Not available");
      expect(await page.evaluate(() => document.documentElement.getAttribute("data-theme"))).toBe(theme);
      await expect(page.locator("html")).toHaveCSS(
        "background-color",
        theme === "light" ? "rgb(250, 250, 247)" : "rgb(12, 13, 16)",
      );
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
        "content",
        theme === "light" ? "#FAFAF7" : "#0C0D10",
      );
      for (const width of [320, 360, 390, 430, 768, 1023, 1024, 1100, 1279, 1280, 1440, 1920]) {
        await resizeTo(page, width, 900);
        expect(await sideways(page), `${theme} at ${width}`).toBe(0);
        // Every card stays inside the page.
        const over = await page
          .locator(".hw-card, .hw-dec")
          .evaluateAll(
            (els) =>
              els.filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).length,
          );
        expect(over, `${theme} at ${width}: cards inside`).toBe(0);
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
  });

  test("the widths: the 1440 sections from 1024 (with chips below 1280), the phone layout below 1024 at most 640 wide", async ({
    page,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "one window, resized");
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/how");
    await expect(page.getByTestId("how-if-sold")).not.toHaveText("Not available");
    const cols = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length);
    const flow = () => page.locator(".hw-flow").evaluate((e) => getComputedStyle(e).display);
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const toc = page.getByTestId("how-contents");
    // [width, the hero's width, the sections' width, source cards across, the steps, number-row columns]
    for (const [width, hero, main, cards, steps, numCols] of [
      [768, 640, 640, 1, "flex", 2],
      [1023, 640, 640, 1, "flex", 2],
      [1024, 928, 928, 3, "grid", 3],
      [1279, 936, 936, 3, "grid", 3],
      [1280, 1184, 920, 3, "grid", 3],
      [1440, 1200, 936, 3, "grid", 3],
      [1920, 1200, 936, 3, "grid", 3],
    ] as const) {
      const at = `${width}`;
      await resizeTo(page, width, 900);
      await scrollToY(page, 0);
      const [h, m] = [await box(".hw-hero"), await box(".hw-main")];
      expect(Math.round(h.width), `${at}: hero`).toBe(hero);
      expect(Math.round(m.width), `${at}: sections`).toBe(main);
      expect(Math.round(h.x + h.width / 2), `${at}: hero centred`).toBe(Math.round(width / 2));
      expect(await cols(".hw-srcs"), `${at}: source cards`).toBe(cards);
      expect(await flow(), `${at}: steps`).toBe(steps);
      expect(await cols(".hw-num-row"), `${at}: number rows`).toBe(numCols);
      const row = await toc.locator("ul").evaluate((e) => getComputedStyle(e).flexDirection);
      if (width >= 1280) {
        expect(row, `${at}: a column`).toBe("column");
        expect(Math.round(m.x - h.x), `${at}: the sections 264 in`).toBe(264);
      } else {
        // A row of chips under the hero; the first chip on the sections' edge; every chip fits, so no fade.
        expect(row, `${at}: a row`).toBe("row");
        expect(Math.round((await toc.locator("a").first().boundingBox())!.x), `${at}: first chip`).toBe(
          Math.round(m.x),
        );
        await expect(toc, `${at}: no fade`).not.toHaveAttribute("data-overflow");
        // Once scrolled, the row sticks at the very top (there is no notch here), and a section lands clear of it.
        await toc.locator('a[href="#sources"]').click();
        const bar = (await toc.boundingBox())!;
        expect(Math.round(bar.y), `${at}: the row at the top`).toBe(0);
        const top = await page.locator("#sources").evaluate((e) => e.getBoundingClientRect().top);
        expect(top, `${at}: clear of the row`).toBeGreaterThanOrEqual(bar.y + bar.height);
      }
    }
  });

  test("the chip row fades at the right edge only when its chips overflow", async ({ page }, info) => {
    test.skip(info.project.name === "desktop", "a phone");
    await mockLanding(page);
    await page.goto("/how");
    const toc = page.getByTestId("how-contents");
    await expect(toc).toHaveAttribute("data-overflow", "");
    expect(await toc.evaluate((e) => getComputedStyle(e, "::after").content)).not.toBe("none");
  });

  for (const theme of ["light", "dark"] as const) {
    test(`no serious a11y issues in ${theme}, with reduced motion`, async ({ page, errors }) => {
      await mockLanding(page);
      await startWithPick(page, theme);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.goto("/how");
      await expect(page.getByTestId("how-if-sold")).not.toHaveText("Not available");
      // Reduced motion: the page never arms its motion.
      await expect(page.locator("html")).not.toHaveClass(/lt-motion/);
      await expectNoSeriousA11y(page);
      expect(unexpected(errors)).toEqual([]);
    });
  }

  test("with motion on, every part shows once scrolled to, and the theme button switches the page", async ({
    page,
  }) => {
    await mockLanding(page);
    await startWithPick(page, "light");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
    await page.goto("/how");
    await expect(page.locator("html")).toHaveClass(/lt-motion/);
    await expectNoSeriousA11y(page);
    await page.getByTestId("theme-button").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#0C0D10");
    expect(await page.evaluate(() => localStorage.getItem("lowtide-theme"))).toBe("dark");
  });
});

test.describe("How we calculate: the ways in", () => {
  test("from the landing: S8's link and the content links open the page, and Back returns", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    // The "Nothing hidden" band, the Questions link and the footer; the nav scrolls to the band instead.
    expect(await page.locator('a[href="/how"]').count()).toBeGreaterThanOrEqual(3);
    await expect(page.getByRole("navigation", { name: "Site" }).locator('a[href="/how"]')).toHaveCount(0);
    const band = page.getByTestId("s8").getByRole("link", { name: "Read how we calculate" });
    await expect(band).toHaveAttribute("href", "/how");
    await band.click();
    await expect(page).toHaveURL(/\/how$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("How we calculate");
    await expect(page.getByTestId("how-if-sold")).not.toHaveText("Not available");
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("What’s your wallet really worth?");
  });

  test("from the app: the header ? (from 1024) or the page foot (below) lands on the landing at S8, and Back returns to the app", async ({
    page,
  }, info) => {
    await mockLanding(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
    const link = info.project.name === "desktop" ? page.getByTestId("help-how") : page.getByTestId("foot-how");
    await expect(link).toHaveAttribute("href", "/#how-we-calculate");
    await link.click();
    await expect(page).toHaveURL(/\/#how-we-calculate$/);
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expectAtHidden(page);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
  });

  test("a fresh load of /#how-we-calculate lands at S8", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/#how-we-calculate");
    await expectAtHidden(page);
  });
});

/** The landing at S8: its heading in the top half of the window, clear of the notch, and still there once at rest. */
async function expectAtHidden(page: Page) {
  const title = page.getByTestId("s8").getByRole("heading", { level: 2 });
  await expect(title).toHaveText("Three numbers. Nothing hidden.");
  await expect(page.locator(".nt")).toHaveAttribute("data-on", "");
  const inPlace = () =>
    title.evaluate((h) => {
      const notch = [...document.querySelectorAll(".nt-bar, .nt-isl")]
        .filter((e) => getComputedStyle(e).display !== "none")
        .map((e) => e.getBoundingClientRect().bottom);
      const top = h.getBoundingClientRect().top;
      return top >= Math.max(...notch) + 8 && top < window.innerHeight / 2;
    });
  await expect.poll(inPlace).toBe(true);
  await settled(page);
  expect(await inPlace()).toBe(true);
}
