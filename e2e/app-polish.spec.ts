/**
 * Dashboard polish (4 Dec): Watch with no wallet in view (pick one, what alerts look like, the starting rules), the
 * token page with no trades and its flagged tiles, the example basket's label, and the Appearance row at the foot of
 * the phone token page. Every /api answer is a route mock with TEST DATA from app-data.ts.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from "./fixtures";
import { exampleReport, marketLists, tokenDetail, walletReport, watchConfig } from "./app-data";
import { mockMarketLists, mockToken, mockWallet } from "./app-mock";
import { mockWatchApi } from "./watch-mock";
import { EXAMPLE_LABEL } from "../src/engine/example-basket";
import type { Reason, Tile, TokenDetail, WalletReport } from "../src/contracts";

const BAD_ADDRESS = "That is not a Solana address. Check it and paste again.";
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const top = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

// ---------------------------------------------------------------- Watch with no wallet in view

test.describe("watch with no wallet in view", () => {
  test("three cards at 320, 390, 768 and 1440 px, light and dark: no sideways scroll, axe clean", async ({
    page,
    errors,
  }, info) => {
    test.skip(info.project.name === "mobile", "one window, resized through every width and theme");
    test.setTimeout(120_000);
    await mockWatchApi(page, { config: watchConfig() });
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
    test.skip(info.project.name === "mobile", "one window, resized through every size");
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
      if (info.project.name === "mobile") expect(g.pillTop).toBeGreaterThanOrEqual(g.titleBottom);
      else expect(g.pillTop).toBeLessThan(g.titleBottom);
    }
  });
});

// ---------------------------------------------------------------- token page

const AT = "2026-12-04T04:21:00.000Z";
const said = (code: string, tone: Reason["tone"], text: string, source: Reason["source"] = "coingecko"): Reason => ({
  code,
  tone,
  text,
  source,
  at: AT,
});
const tile = (id: Tile["id"], label: string, value: number, unit: Tile["unit"]): Tile => ({
  id,
  label,
  value: { value, source: "coingecko", at: AT },
  unit,
});
const ZERO = { buys: 0, sells: 0, buyers: 0, sellers: 0 };

/** Ted Crypto as a dead token with a pool that did not trade in 24 hours (TEST DATA shaped like the live page). */
function deadTed(
  r: WalletReport,
  flags: { age: number; top10: number; creator: number } = { age: 39.5, top10: 97.9, creator: 95.2 },
): TokenDetail {
  const d = tokenDetail(r, "TED");
  const h = d.holding;
  h.status = "dead";
  h.reasons = [
    said(
      "screen_above_pools",
      "warn",
      "Your screen value is bigger than all the money in this token’s pools ($0.0000008).",
    ),
    said("pool_empty", "bad", "The biggest pool holds $0.0000008 and traded under $1.00 in 24 hours."),
  ];
  d.reasons = [
    ...h.reasons,
    said("pool_age", "warn", "The pool opened 40 hours ago."),
    said("top10", "warn", "The top 10 wallets hold 98% of the supply."),
    said("creator_share", "warn", "The creator holds 95% of the supply."),
  ];
  d.tiles = [
    tile("pool_size", "Pool size", 0.0000008, "usd"),
    tile("volume_24h", "24h volume", 0, "usd"),
    tile("pool_age", "Pool age", flags.age, "hours"),
    tile("holders", "Holders", 21, "count"),
    tile("top10_holders", "Top 10 holders", flags.top10, "pct"),
    tile("creator_share", "Creator share", flags.creator, "pct"),
  ];
  // The recorded TED / SOL pool, with no trades in any window.
  d.poolActivity = {
    ...d.poolActivity!,
    trades: { m5: ZERO, h1: ZERO, h6: ZERO, h24: ZERO },
    priceChangePct: { m5: 0, h1: 0, h6: 0 },
  };
  return d;
}

async function openToken(page: Page, d: TokenDetail, r = walletReport()) {
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, mintOf("TED"), d);
  await page.goto(`/w/${TEST_WALLET}/t/${mintOf("TED")}`);
  await expect(page.getByTestId("token-view")).toBeVisible();
}

test.describe("token page: no trades, no repeats", () => {
  test("0 buys and 0 sells: one block instead of the totals and the table; the tiles carry their flags", async ({
    page,
    errors,
  }) => {
    await openToken(page, deadTed(walletReport()));
    const card = page.getByTestId("pool-activity");
    await expect(card.getByTestId("pool-no-trades")).toHaveText([
      "No trades in the last 24 hours0 buys and 0 sells, so there is nothing to split by hour.",
    ]);
    await expect(card.getByTestId("pool-totals")).toHaveCount(0);
    await expect(card.getByTestId("pool-window")).toHaveCount(0);
    await expect(card.getByRole("table")).toHaveCount(0);
    await expect(card.getByRole("heading")).toHaveText("Pool activity · Ted Crypto");
    await expect(card.getByTestId("pool-credit")).toContainText("Pool data: CoinGecko API");

    const tiles = page.getByTestId("tiles");
    await expect(tiles.locator('[data-tile="pool_age"]')).toContainText("40 hours");
    await expect(tiles.locator('[data-tile="pool_age"]').getByTestId("tile-flag")).toHaveText(
      "Opened in the last 2 days",
    );
    await expect(tiles.locator('[data-tile="top10_holders"]').getByTestId("tile-flag")).toHaveText(
      "Half or more of the supply",
    );
    await expect(tiles.locator('[data-tile="creator_share"]').getByTestId("tile-flag")).toHaveText(
      "10% or more of the supply",
    );
    await expect(tiles.getByTestId("tile-flag")).toHaveCount(3);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("captions only past the engine’s lines: 48 hours, 49.9% and 10% (test data)", async ({ page }) => {
    await openToken(page, deadTed(walletReport(), { age: 48, top10: 49.9, creator: 10 }));
    const tiles = page.getByTestId("tiles");
    await expect(tiles.getByTestId("tile-flag")).toHaveCount(1);
    await expect(tiles.locator('[data-tile="creator_share"]').getByTestId("tile-flag")).toHaveText(
      "10% or more of the supply",
    );
    await expect(tiles.locator('[data-tile="pool_age"]')).toContainText("2 days");
  });

  test("What we see leaves out the tiles’ lines and the pool line, which moves into the status card", async ({
    page,
  }) => {
    await openToken(page, deadTed(walletReport()));
    await expect(page.getByTestId("status-body")).toHaveText(
      "No sell route came back. The biggest pool holds $0.0000008 and traded under $1.00 in 24 hours. The price on screen is the last trade, not an offer.",
    );
    const see = page.getByTestId("what-we-see");
    await expect(see).toContainText(
      "Your screen value is bigger than all the money in this token’s pools ($0.0000008).",
    );
    for (const gone of [
      "The pool opened",
      "The top 10 wallets",
      "The creator holds",
      "The biggest pool holds",
      "No route to sell",
    ])
      await expect(see).not.toContainText(gone);
  });

  test("no buyers: the pool line goes into the card too, and the row’s “no route” line with it (test data)", async ({
    page,
  }) => {
    const r = walletReport();
    const d = deadTed(r);
    d.holding.status = "no_buyers";
    d.holding.reasons = [
      said("no_route", "bad", "No route came back for a sale of this size right now.", "jupiter"),
      said("pool_size", "neutral", "The biggest pool still holds $12,000."),
      said(
        "small_sale_routes",
        "neutral",
        "A smaller sale, 1% of the bag, does find a route: it pays $3.90.",
        "jupiter",
      ),
    ];
    d.holding.biggestPoolReserveUsd = { value: 12_000, source: "coingecko", at: AT };
    d.reasons = [...d.holding.reasons];
    await openToken(page, d, r);
    await expect(page.getByTestId("status-card")).toContainText("No buyers right now");
    await expect(page.getByTestId("status-body")).toHaveText(
      "No sell route came back for Ted Crypto. Its biggest pool still holds $12K. The price on screen is the last trade, not an offer.",
    );
    const see = page.getByTestId("what-we-see");
    await expect(see.getByRole("listitem")).toHaveText([
      "A smaller sale, 1% of the bag, does find a route: it pays $3.90.",
    ]);
  });

  test("the “Last 24 hours” chip stays on one line at 320 px; the title gives way", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "phone widths");
    await page.setViewportSize({ width: 320, height: 700 });
    await openToken(page, deadTed(walletReport()));
    const chip = page.getByTestId("pool-chip");
    await expect(chip).toHaveCSS("white-space", "nowrap");
    expect((await chip.boundingBox())!.height).toBeLessThanOrEqual(28);
    const card = (await page.getByTestId("pool-activity").boundingBox())!;
    const c = (await chip.boundingBox())!;
    expect(c.x + c.width).toBeLessThanOrEqual(card.x + card.width);
    expect(await sideways(page)).toBe(0);
  });

  test("the phone token page ends with the Appearance row, above the tab bar", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "below 1024 px only");
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      await openToken(page, deadTed(walletReport()));
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const row = page.getByTestId("appearance-row");
      await expect(row).toBeInViewport();
      const r = (await row.boundingBox())!;
      const tabs = (await page.getByRole("navigation", { name: "Tabs" }).boundingBox())!;
      expect(r.y + r.height, `${width} px`).toBeLessThanOrEqual(tabs.y);
      // It is the last thing on the page, under the credit.
      const credit = (await page.getByTestId("attribution").locator("visible=true").last().boundingBox())!;
      expect(r.y, `${width} px`).toBeGreaterThan(credit.y + credit.height);
    }
  });
});

// ---------------------------------------------------------------- the example basket's label

test.describe("example label", () => {
  test("“Real tokens, live quotes, example amounts.”, the pill on one line, the sidebar chip “Example amounts”", async ({
    page,
  }, info) => {
    const r = exampleReport();
    r.example = { label: EXAMPLE_LABEL, recordedAt: null };
    await mockWallet(page, "example-basket", r);
    await page.goto("/w/example-basket");
    const label = page.getByTestId("example-label");
    await expect(label).toHaveText(`Example${EXAMPLE_LABEL}`);
    expect(EXAMPLE_LABEL).toBe("Real tokens, live quotes, example amounts.");
    const pill = label.locator("span").first();
    await expect(pill).toHaveText("Example");
    await expect(pill).toHaveCSS("white-space", "nowrap");
    await expect(pill).toHaveCSS("flex-shrink", "0");
    if (info.project.name === "mobile") {
      await page.setViewportSize({ width: 320, height: 700 });
      expect((await pill.boundingBox())!.height).toBeLessThanOrEqual(26);
      expect(await sideways(page)).toBe(0);
    } else {
      await expect(page.getByTestId("sidebar-wallet")).toContainText("Example basket");
      await expect(page.getByTestId("sidebar-wallet")).toContainText("Example amounts");
      await expect(page.getByTestId("sidebar-wallet")).not.toContainText("Labelled example");
    }
  });
});

// ---------------------------------------------------------------- not tradable, and a pool nobody traded

/**
 * TEST DATA in the shape seen live: a token Jupiter does not trade, whose one pool claims $600,695 at the last price
 * but traded nothing in 24 hours, in a token CoinGecko gives $22.93 of liquidity. One figure, $22.93, on every screen.
 */
function paperTed(): { r: WalletReport; d: TokenDetail } {
  const r = walletReport();
  const h = r.holdings.find((x) => x.token.symbol === "TED")!;
  if (h.quote.kind === "no_route") h.quote.noRouteReason = "not_tradable";
  h.biggestPoolReserveUsd = { value: 600_694.92, source: "coingecko", at: r.snapshotAt };
  h.liquidityUsd = { value: 22.93, source: "coingecko", at: r.snapshotAt };
  h.biggestPoolIdle = true;
  h.biggestPoolVolume24hUsd = { value: 0, source: "coingecko", at: r.snapshotAt };
  h.reasons = [
    said("no_route", "bad", "No route came back for a sale of this size right now.", "jupiter"),
    said("pool_size", "neutral", "The biggest pool still holds $22.93."),
  ];
  const d = tokenDetail(r, "TED");
  d.reasons = [...d.holding.reasons];
  d.tiles = [
    {
      id: "pool_size",
      label: "Pool size",
      value: { value: 22.93, source: "coingecko", at: AT },
      unit: "usd",
      idle: true,
    },
    tile("volume_24h", "24h volume", 0, "usd"),
    tile("pool_age", "Pool age", 900, "hours"),
    tile("holders", "Holders", 21, "count"),
    tile("top10_holders", "Top 10 holders", 40, "pct"),
    tile("creator_share", "Creator share", 2, "pct"),
  ];
  return { r, d };
}

const PAPER_WORDS =
  "Jupiter marks Ted Crypto as not tradable, so no sell quote came back. Its biggest pool holds $22.93, and nobody traded there in the last 24 hours.";

test.describe("a token Jupiter does not trade, with a pool nobody traded", () => {
  test("the wallet line, the status card and the Pool size tile say it with one figure", async ({
    page,
    errors,
  }, info) => {
    const { r, d } = paperTed();
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const line = page.getByTestId("what-we-see").getByTestId("see-line").first();
    await expect(line).toHaveText(PAPER_WORDS);
    await expect(line).toHaveAttribute("data-tone", "down");
    await page.unrouteAll({ behavior: "ignoreErrors" });

    await openToken(page, d, r);
    await expect(page.getByTestId("status-card")).toContainText("No buyers right now");
    await expect(page.getByTestId("status-body")).toHaveText(
      `${PAPER_WORDS} The price on screen is the last trade, not an offer.`,
    );
    const size = page.getByTestId("tiles").locator('[data-tile="pool_size"]');
    await expect(size.locator("dd").first()).toHaveText("$22.93");
    await expect(size.getByTestId("tile-idle")).toHaveText("No trades in 24 h");
    await expect(size.getByTestId("tile-idle")).toHaveCSS("font-size", "13px");
    // The paper figure is nowhere, and neither is the row's own "no route" or pool line.
    await expect(page.locator("main")).not.toContainText("$601K");
    await expect(page.locator("main")).not.toContainText("600,6");
    await expect(page.locator("main")).not.toContainText("No route came back");
    if (info.project.name === "mobile") {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        // Two lines at most for "No trades in 24 h" in the three-column tiles, and the tiles keep one height.
        expect((await size.getByTestId("tile-idle").boundingBox())!.height).toBeLessThanOrEqual(33);
        // The tiles in its row keep one height.
        const row = await page
          .getByTestId("tiles")
          .locator("[data-tile]")
          .evaluateAll((els) => {
            const top = Math.round(els[0]!.getBoundingClientRect().top);
            return els
              .filter((e) => Math.round(e.getBoundingClientRect().top) === top)
              .map((e) => Math.round(e.getBoundingClientRect().height));
          });
        expect(row.length).toBeGreaterThan(1);
        expect(new Set(row).size).toBe(1);
        expect(await sideways(page)).toBe(0);
      }
    }
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("only a few cents traded: the line says how much", async ({ page }) => {
    const { r, d } = paperTed();
    const h = r.holdings.find((x) => x.token.symbol === "TED")!;
    h.biggestPoolVolume24hUsd = { value: 0.42, source: "coingecko", at: r.snapshotAt };
    d.holding.biggestPoolVolume24hUsd = h.biggestPoolVolume24hUsd;
    await openToken(page, d, r);
    await expect(page.getByTestId("status-body")).toContainText(
      "Its biggest pool holds $22.93, and only $0.42 traded there in the last 24 hours.",
    );
  });
});

// ---------------------------------------------------------------- How we calculate at the phone foot

test.describe("How we calculate at the foot of every app page", () => {
  test("below 1024 px: above the Appearance row, 4 px apart, in the row’s lane; links to /how", async ({
    page,
    errors,
  }, info) => {
    test.skip(info.project.name !== "mobile", "below 1024 px only");
    test.setTimeout(90_000);
    await mockWallet(page, TEST_WALLET, walletReport());
    await mockToken(page, mintOf("TED"), tokenDetail(walletReport(), "TED"));
    await mockMarketLists(page, marketLists());
    await mockWatchApi(page, { config: watchConfig() });
    const pages: [string, string][] = [
      [`/w/${TEST_WALLET}`, "hero-value"],
      [`/w/${TEST_WALLET}/t/${mintOf("TED")}`, "token-view"],
      [`/w/${TEST_WALLET}/holdings`, "foot-how"],
      ["/check", "ask-card"],
      ["/watch", "appearance-row"],
    ];
    for (const [width, height] of [
      [390, 844],
      [320, 568],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      for (const [path, ready] of pages) {
        await page.goto(path);
        await expect(page.getByTestId(ready).locator("visible=true").first(), path).toBeVisible();
        const link = page.getByTestId("foot-how");
        await expect(link, path).toBeVisible();
        await expect(link).toHaveText("How we calculate");
        await expect(link).toHaveAttribute("href", "/how");
        await expect(link).toHaveCSS("font-size", "15px");
        await expect(link).toHaveCSS("font-weight", "600");
        expect(await link.locator("svg").getAttribute("width")).toBe("18");
        const l = (await link.boundingBox())!;
        const row = (await page.getByTestId("appearance-row").boundingBox())!;
        expect(Math.round(l.height), path).toBeGreaterThanOrEqual(44);
        expect(Math.round(row.y - (l.y + l.height)), `${path}: 4 px above the row`).toBe(4);
        expect(Math.round(l.x), `${path}: the row's 16 px lane`).toBe(Math.round(row.x));
        expect(Math.round(row.x)).toBe(16);
        expect(await sideways(page)).toBe(0);
      }
    }
    // It opens How we calculate, a page of its own (no app foot there).
    await page.goto("/check");
    await page.getByTestId("foot-how").click();
    await expect(page).toHaveURL(/\/how$/);
    await expect(page.getByTestId("appearance-row")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("from 1024 px: not at the foot (the sidebar has it)", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "from 1024 px");
    await mockWallet(page, TEST_WALLET, walletReport());
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}`);
      await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
      await expect(page.getByTestId("foot-how")).toBeHidden();
      await expect(
        page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "How we calculate" }),
      ).toBeVisible();
    }
  });
});
