/**
 * A token page with nothing to show twice: no trades in 24 hours (one block instead of the totals and the table), the
 * flagged tiles and their captions, the pool line moved into the status card, a token Jupiter does not trade with a
 * pool nobody traded (one figure on every screen), and the Appearance row at the foot of the phone page. Every /api
 * answer is a route mock with TEST DATA from app-data.ts, shaped like the live pages.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, scrollToY, sideways, stableLayout, test } from "../fixtures";
import { exampleReport, tokenDetail, walletReport } from "../support/app-data";
import { mockToken, mockWallet } from "../support/app-mock";
import type { Reason, Tile, TokenDetail, WalletReport } from "../../src/contracts";

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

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
      "Your screen value is more than all this token’s pools have to sell into ($0.0000008).",
    ),
    said(
      "pool_empty",
      "bad",
      "Its biggest pool has $0.0000008 to sell into, and under $1.00 traded there in 24 hours.",
    ),
  ];
  d.reasons = [
    ...h.reasons,
    said("pool_age", "warn", "The pool opened 40 hours ago."),
    said("top10", "warn", "The top 10 wallets hold 98% of the supply."),
    said("creator_share", "warn", "The creator holds 95% of the supply."),
  ];
  d.tiles = [
    tile("pool_size", "Money to sell into", 0.0000008, "usd"),
    tile("volume_24h", "24h volume", 0, "usd"),
    tile("pool_age", "Pool age", flags.age, "hours"),
    tile("holders", "Holders", 21, "count"),
    tile("top10_holders", "Top 10 holders", flags.top10, "pct"),
    tile("creator_share", "Creator holds", flags.creator, "pct"),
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

test.describe("no trades, no repeats", () => {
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
      "No buyer came back. Its biggest pool has $0.0000008 to sell into, and under $1.00 traded there in 24 hours. The price on screen is the last trade, not an offer.",
    );
    const see = page.getByTestId("what-we-see");
    await expect(see).toContainText(
      "Your screen value is more than all this token’s pools have to sell into ($0.0000008).",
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
      said("no_route", "bad", "No buyer came back for a sale of this size right now.", "jupiter"),
      said("pool_size", "neutral", "Its biggest pool still has $12,000 to sell into."),
      said(
        "small_sale_routes",
        "neutral",
        "A smaller sale, 1% of the bag, does find a buyer: it pays $3.90.",
        "jupiter",
      ),
    ];
    d.holding.biggestPoolReserveUsd = { value: 12_000, source: "coingecko", at: AT };
    d.reasons = [...d.holding.reasons];
    await openToken(page, d, r);
    await expect(page.getByTestId("status-card")).toContainText("No buyers right now");
    await expect(page.getByTestId("status-body")).toHaveText(
      "No buyer came back for Ted Crypto. Its biggest pool still has $12K to sell into. The price on screen is the last trade, not an offer.",
    );
    const see = page.getByTestId("what-we-see");
    await expect(see.getByRole("listitem")).toHaveText([
      "A smaller sale, 1% of the bag, does find a buyer: it pays $3.90.",
    ]);
  });

  test("the “Last 24 hours” chip stays on one line at 320 px; the title gives way", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "phone widths");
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
    test.skip(!info.project.name.startsWith("mobile"), "below 1024 px only");
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      await openToken(page, deadTed(walletReport()));
      // Scrolled once the page has stopped growing, so the foot is still the foot when it is measured.
      await stableLayout(page);
      await scrollToY(page, "end");
      await stableLayout(page);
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
    said("no_route", "bad", "No buyer came back for a sale of this size right now.", "jupiter"),
    said("pool_size", "neutral", "Its biggest pool still has $22.93 to sell into."),
  ];
  const d = tokenDetail(r, "TED");
  d.reasons = [...d.holding.reasons];
  d.tiles = [
    {
      id: "pool_size",
      label: "Money to sell into",
      value: { value: 22.93, source: "coingecko", at: AT },
      unit: "usd",
      idle: true,
    },
    tile("volume_24h", "24h volume", 0, "usd"),
    tile("pool_age", "Pool age", 900, "hours"),
    tile("holders", "Holders", 21, "count"),
    tile("top10_holders", "Top 10 holders", 40, "pct"),
    tile("creator_share", "Creator holds", 2, "pct"),
  ];
  return { r, d };
}

const PAPER_WORDS =
  "Jupiter marks Ted Crypto as not tradable, so no sell quote came back. Its biggest pool has $22.93 to sell into, but nobody traded there in the last 24 hours.";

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
    await expect(size.getByTestId("tile-idle")).toHaveText("No trades in 24h");
    await expect(size.getByTestId("tile-idle")).toHaveCSS("font-size", "13px");
    // The paper figure is nowhere, and neither is the row's own "no route" or pool line.
    await expect(page.locator("main")).not.toContainText("$601K");
    await expect(page.locator("main")).not.toContainText("600,6");
    await expect(page.locator("main")).not.toContainText("No buyer came back for");
    if (info.project.name.startsWith("mobile")) {
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        // Two lines at most for "No trades in 24h" in the three-column tiles, and the tiles keep one height.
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
      "Its biggest pool has $22.93 to sell into, but only $0.42 traded there in the last 24 hours.",
    );
  });
});
