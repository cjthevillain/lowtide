/**
 * "Fuller, not cluttered": the wallet's "Where the gap comes from", "What we see", count pills and 24h line;
 * the token page's pool activity; Check's starting screen (ask card, Recently checked, In this wallet, Trading now and
 * New pools). Each at 390, 1024 and 1440 px. Every /api answer is a route mock: the wallet and token data are TEST
 * DATA from app-data.ts (the recorded example basket), the market lists are CoinGecko's recorded answers run through
 * the engine's own filters, the round trips are synthetic test data.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from "./fixtures";
import {
  apiError,
  exampleReport,
  marketLists,
  marketListsDown,
  marketListsFlagged,
  roundTripFor,
  roundTripNoRoute,
  tokenDetail,
  tokenInfo,
  walletCheckAt,
  walletReport,
  walletSellingAt,
} from "./app-data";
import { mockCheck, mockMarketLists, mockToken, mockTokenInfo, mockWallet, mockWalletSequence } from "./app-mock";
import { formatHours, formatPctChange, formatUsdCompact, formatUsdWhole } from "../src/lib/format";
import { whatWeSee } from "../src/components/app/data/insights";
import { changeSince, sparkCaption } from "../src/components/app/data/history";
import type { MarketList } from "../src/contracts";

const WIDTHS = [390, 1024, 1440] as const;
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const DELIA = mintOf("DELIA");
const SOL = mintOf("SOL");
const visible = (page: Page, testId: string) => page.getByTestId(testId).locator("visible=true").first();
const desktopOnly = test.skip;

/** The wallet in view (kept in the tab), then Check through the nav (no page load). */
async function checkWithWallet(page: Page) {
  await mockWallet(page, TEST_WALLET, walletReport());
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(visible(page, "hero-value")).toBeVisible();
  await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
  await expect(page.getByTestId("check-start")).toBeVisible();
}

test.describe("wallet: where the gap comes from, what we see, count pills, 24h", () => {
  desktopOnly(({ isMobile }) => isMobile, "one window, resized to each width");

  test("each new card at 390, 1024 and 1440 px, in the phone order on phones", async ({ page, errors }) => {
    test.setTimeout(90_000);
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    const sentences = whatWeSee(r);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}`);
      const gap = page.getByTestId("gap-card");
      await expect(gap.getByRole("heading", { name: "Where the gap comes from" })).toBeVisible();
      await expect(gap).toContainText("What each token loses if sold now");
      await expect(gap).toHaveAttribute("data-view", "token");
      const rows = gap.getByTestId("gap-row");
      await expect(rows).toHaveCount(4);
      await expect(rows.nth(0)).toContainText("Ted Crypto");
      await expect(rows.nth(0)).toContainText("No buyers right now");
      await expect(rows.nth(1)).toContainText("Price slips as you sell");
      await expect(rows.nth(3)).toContainText("Jupiter, Bonk, Wrapped SOL");
      await expect(rows.nth(3)).toContainText("Sell in full, small slips");
      const shares = await rows.locator('[aria-hidden="true"]', { hasText: /^\d+%$/ }).allTextContents();
      expect(
        shares.reduce((a, t) => a + Number(t.replace("%", "")), 0),
        `${width} px: shares add up to 100`,
      ).toBe(100);
      // The smallest row still draws a bar (6 px minimum).
      const fill = rows.nth(3).locator("span.absolute");
      expect((await fill.boundingBox())!.width).toBeGreaterThanOrEqual(6);

      const see = page.getByTestId("what-we-see");
      await expect(see.getByRole("heading", { name: "What we see" })).toBeVisible();
      await expect(see.getByTestId("see-line")).toHaveText(sentences.map((s) => s.text));
      await expect(see.getByTestId("see-line").first()).toHaveText("No sell route came back for Ted Crypto.");
      await expect(see.getByTestId("see-line").first()).toHaveAttribute("data-tone", "down");

      const pills = visible(page, "count-pills");
      await expect(pills.locator("li")).toHaveText(["3 sell in full", "2 price slips", "1 no buyers"]);
      await expect(page.locator("main")).not.toContainText("6 tokens ·");

      if (width === 390) {
        // Phone order: summary, gap card, what we see, holdings (count pills under the title), credit.
        const y = async (el: ReturnType<Page["getByTestId"]>) => (await el.boundingBox())!.y;
        const order = [
          await y(visible(page, "summary")),
          await y(gap),
          await y(see),
          await y(pills),
          await y(visible(page, "attribution")),
        ];
        expect(order, "phone order").toEqual([...order].sort((a, b) => a - b));
        // One check: nothing to switch to, so no History row.
        await expect(gap.getByTestId("gap-toggle")).toHaveCount(0);
      } else {
        // The 24h line under On screen, from each row's CoinGecko change.
        const table = page.getByTestId("holdings-table");
        const fort = r.holdings.find((h) => h.token.symbol === "INFINITE")!;
        await expect(
          table.getByTestId("holding-row").filter({ hasText: "FORTNITE INFINITE" }).getByTestId("change-24h"),
        ).toHaveText(`${formatPctChange(fort.change24hPct.value!)} in 24h`);
        // One check: the card is By token and its title row, without the By token / History switch.
        await expect(gap.getByTestId("gap-switch")).toHaveCount(0);
        await expect(gap.getByRole("tablist")).toHaveCount(0);
        const s = (await visible(page, "summary").boundingBox())!;
        const g = (await gap.boundingBox())!;
        if (width === 1440) expect(Math.round(g.y), "beside the summary").toBe(Math.round(s.y));
        else expect(g.y, "under the summary").toBeGreaterThanOrEqual(s.y + s.height);
      }
      await expect(visible(page, "attribution")).toContainText("Powered by CoinGecko API");
      await expectNoSeriousA11y(page);
    }
    expect(errors).toEqual([]);
  });

  test("the By token / History switch comes with the second check: mouse and keyboard; History shows the values (no second title)", async ({
    page,
  }) => {
    const start = Date.now() - 600_000;
    await mockWalletSequence(page, TEST_WALLET, [
      walletCheckAt(1, new Date(start).toISOString()),
      walletCheckAt(2, new Date(start + 300_000).toISOString(), 0.99),
    ]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    const gap = page.getByTestId("gap-card");
    await expect(gap.getByTestId("gap-rows")).toBeVisible();
    await expect(gap.getByTestId("gap-switch")).toHaveCount(0);
    await visible(page, "freshness").getByRole("button", { name: "Refresh" }).click();
    const tabs = gap.getByTestId("gap-switch").getByRole("tab");
    await expect(tabs).toHaveText(["By token", "History · 2 checks"]);
    await tabs.nth(1).click();
    await expect(gap).toHaveAttribute("data-view", "history");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(gap.getByTestId("gap-sub")).toHaveText("On screen and if sold now, check by check");
    // Two checks from 1280 px: the line chart.
    await expect(gap.getByTestId("history-chart").locator("svg")).toBeVisible();
    await expect(gap).not.toContainText("On screen vs if sold now");
    await expect(gap).not.toContainText("History starts today");
    await expect(gap.getByTestId("gap-rows")).toBeHidden();
    // Keyboard: arrows move and pick, Home and End go to the ends; focus follows.
    await page.keyboard.press("ArrowLeft");
    await expect(gap).toHaveAttribute("data-view", "token");
    await expect(gap.getByTestId("gap-sub")).toHaveText("What each token loses if sold now");
    await expect(tabs.nth(0)).toBeFocused();
    await page.keyboard.press("End");
    await expect(gap).toHaveAttribute("data-view", "history");
    await expect(tabs.nth(1)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(gap).toHaveAttribute("data-view", "token");
    await page.keyboard.press("ArrowRight");
    await expect(gap).toHaveAttribute("data-view", "history");
    await expectNoSeriousA11y(page);
    // The pick holds for the session: from 1024 px the same card shows the strip's values.
    await page.setViewportSize({ width: 1024, height: 900 });
    await expect(page.getByTestId("history-strip").getByTestId("history-values")).toBeVisible();
    await expect(page.getByTestId("history-strip")).not.toContainText("On screen vs if sold now");
    // Phones: the link row at the bottom toggles it.
    await page.setViewportSize({ width: 390, height: 844 });
    const toggle = gap.getByTestId("gap-toggle");
    await expect(toggle).toHaveText("By token");
    await expect(gap.getByTestId("gap-sub")).toHaveText("On screen and if sold now, check by check");
    await expect(gap).not.toContainText("On screen vs if sold now");
    await toggle.click();
    await expect(gap).toHaveAttribute("data-view", "token");
    await expect(toggle).toHaveText("History · 2 checks");
    await toggle.click();
    await expect(gap).toHaveAttribute("data-view", "history");
  });

  test("What we see on desktop: the title inside its card, inset like the lines, the dividers under it", async ({
    page,
  }, info) => {
    test.skip(info.project.name === "mobile", "desktop widths");
    await mockWallet(page, TEST_WALLET, walletReport());
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}`);
      const see = page.getByTestId("what-we-see");
      const m = await see.evaluate((card) => {
        const r = (el: Element) => el.getBoundingClientRect();
        const h = card.querySelector("h2")!;
        const lines = [...card.querySelectorAll('[data-testid="see-line"]')];
        const dot = lines[0]!.querySelector("span")!;
        return {
          bg: getComputedStyle(card).backgroundColor,
          inside: r(h).top >= r(card).top && r(h).bottom <= r(card).bottom,
          top: Math.round(r(h).top - r(card).top),
          inset: Math.round(r(h).left + parseFloat(getComputedStyle(h).paddingLeft) - r(dot).left),
          below: lines.every((l) => r(l).top >= r(h).bottom),
          listBg: getComputedStyle(card.querySelector("ul")!).backgroundColor,
        };
      });
      expect(m.bg, `${width} px: the section is the card`).not.toBe("rgba(0, 0, 0, 0)");
      expect(m.listBg, `${width} px: one card, not a card in a card`).toBe("rgba(0, 0, 0, 0)");
      expect(m.inside, `${width} px: the title inside the card`).toBe(true);
      expect(m.top, `${width} px: 24 from the card's top`).toBe(24);
      expect(m.inset, `${width} px: the title lines up with the lines' first column`).toBe(0);
      expect(m.below, `${width} px: the lines and their dividers start under the title`).toBe(true);
      await expect(see.getByRole("heading", { level: 2 })).toHaveText("What we see");
    }
    await expectNoSeriousA11y(page);
  });

  test("nothing lost if sold now: one line, no bars", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletSellingAt(100));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("gap-empty")).toHaveText(
      "Nothing lost if sold now: every token sells in full at the screen price.",
    );
    await expect(page.getByTestId("gap-row")).toHaveCount(0);
  });
});

test.describe("wallet: the history in the gap card with 2 or more checks (1024 to 1279 px, board C1 without its title block)", () => {
  desktopOnly(({ isMobile }) => isMobile, "desktop widths");

  /** TEST DATA: check i of the test wallet at `start` + i x 5 min, its values moving a little each time. */
  const checks = (n: number, start: string) =>
    Array.from({ length: n }, (_, i) =>
      walletCheckAt(
        i + 1,
        new Date(Date.parse(start) + i * 300_000).toISOString(),
        1 - 0.004 * i + (i % 3 === 1 ? 0.006 : 0),
      ),
    );
  const totalsOf = (r: ReturnType<typeof walletReport>) => ({
    onScreen: r.totals.onScreenUsd.value!,
    ifSold: r.totals.ifSoldNowUsd.value!,
  });

  async function refresh(page: Page, n: number) {
    await visible(page, "freshness").getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByTestId("gap-switch").getByRole("tab").nth(1)).toHaveText(`History · ${n} checks`);
  }

  /**
   * Inside the card at rest: a centred row of the two 104 stacks and a 40-high spark 120 to 240 wide, starting at the
   * card's left padding: no title block and no divider before them (the card's head names it).
   */
  async function stripLayout(page: Page, width: number) {
    const m = await page.getByTestId("history-strip").evaluate((strip) => {
      const r = (el: Element | null) => el!.getBoundingClientRect();
      const kids = [...strip.children].filter(
        (c) => getComputedStyle(c).position !== "absolute" && !c.classList.contains("sr-only"),
      ) as HTMLElement[];
      const cardEl = strip.closest('[data-testid="gap-card"]')!;
      const card = cardEl.getBoundingClientRect();
      const head = cardEl.querySelector("h2")!.getBoundingClientRect();
      const svg = strip.querySelector('[data-testid="history-spark"] svg')!;
      const all = [...strip.querySelectorAll("*")]
        .filter((e) => !e.closest(".sr-only"))
        .map((e) => e.getBoundingClientRect())
        .filter((b) => b.width > 0);
      return {
        kids: kids.map((k) => k.dataset.testid ?? k.tagName.toLowerCase()),
        mids: kids.map((k) => Math.round(r(k).top + r(k).height / 2)),
        left: Math.round(r(kids[0]!).left - head.left),
        stacks: [...strip.querySelectorAll('[data-testid="history-values"] > div')].map((d) => Math.round(r(d).width)),
        spark: [Math.round(r(svg).width), Math.round(r(svg).height)],
        inside: all.every((b) => b.left >= card.left - 0.5 && b.right <= card.right + 0.5),
      };
    });
    expect(m.kids, `${width} px: values and spark only`).toEqual(["history-values", "history-spark"]);
    expect(m.left, `${width} px: the values start at the card's padding`).toBe(0);
    expect(new Set(m.mids).size, `${width} px: items centred`).toBeLessThanOrEqual(2);
    expect(Math.max(...m.mids) - Math.min(...m.mids), `${width} px: items centred`).toBeLessThanOrEqual(1);
    expect(m.stacks).toEqual([104, 104]);
    expect(m.spark[1]).toBe(40);
    expect(m.spark[0], `${width} px: spark 120 to 240 wide`).toBeGreaterThanOrEqual(120);
    expect(m.spark[0]).toBeLessThanOrEqual(240);
    expect(m.inside, `${width} px: everything inside the card`).toBe(true);
  }

  test("1 check: no History yet; 2 checks get the change lines and the spark; 21 checks show the last 20, and the change lines start where the spark does", async ({
    page,
    errors,
  }) => {
    test.setTimeout(90_000);
    const replies = checks(21, "2026-12-01T10:00:00Z");
    await mockWalletSequence(page, TEST_WALLET, replies);
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    // One check: the card is By token only, with no switch.
    await expect(page.getByTestId("gap-rows")).toBeVisible();
    await expect(page.getByTestId("gap-switch")).toHaveCount(0);
    await expect(page.getByTestId("history-strip")).toHaveCount(0);

    // Two checks: the switch comes, and History shows the strip without its own title (the card's head names it).
    await refresh(page, 2);
    await page
      .getByTestId("gap-switch")
      .getByRole("tab", { name: /^History/ })
      .click();
    const strip = page.getByTestId("history-strip");
    await expect(strip).not.toContainText("On screen vs if sold now");
    await expect(page.getByTestId("gap-sub")).toHaveText("On screen and if sold now, check by check");
    const [a, b] = [totalsOf(replies[0]!), totalsOf(replies[1]!)];
    await expect(page.getByTestId("history-sub")).toHaveCount(0);
    await expect(page.getByTestId("history-divider")).toHaveCount(0);
    await expect(strip.getByTestId("history-values")).toContainText(formatUsdWhole(b.onScreen));
    await expect(strip.getByTestId("history-values")).toContainText(formatUsdWhole(b.ifSold));
    const lines = strip.getByTestId("history-change");
    await expect(lines).toHaveText([
      changeSince(b.onScreen, a.onScreen, replies[0]!.snapshotAt).text,
      changeSince(b.ifSold, a.ifSold, replies[0]!.snapshotAt).text,
    ]);
    await expect(lines.first()).toHaveText(/ since 10:00$/);
    await expect(page.getByTestId("history-spark")).toContainText("10:00 → 10:05 UTC");
    await expect(page.getByTestId("history-spark").locator("circle")).toHaveCount(4);
    await stripLayout(page, 1024);
    await expectNoSeriousA11y(page);

    // 20 checks: still against the first check (10:00).
    for (let n = 3; n <= 20; n++) await refresh(page, n);
    const twentieth = totalsOf(replies[19]!);
    await expect(lines).toHaveText([
      changeSince(twentieth.onScreen, a.onScreen, replies[0]!.snapshotAt).text,
      changeSince(twentieth.ifSold, a.ifSold, replies[0]!.snapshotAt).text,
    ]);
    await expect(page.getByTestId("history-spark")).toContainText("10:00 → 11:35 UTC");
    // 21 checks: the count says 21, the spark draws the last 20 (10:05 to 11:40), and the change lines compare with
    // the oldest of those (10:05), not with the first check.
    await refresh(page, 21);
    const last = totalsOf(replies[20]!);
    await expect(strip.getByTestId("history-values")).toContainText(formatUsdWhole(last.ifSold));
    await expect(lines).toHaveText([
      changeSince(last.onScreen, b.onScreen, replies[1]!.snapshotAt).text,
      changeSince(last.ifSold, b.ifSold, replies[1]!.snapshotAt).text,
    ]);
    await expect(lines.nth(1)).toHaveText(/^−\$\d[\d,]* since 10:05$/);
    await expect(lines.nth(0)).toHaveText(/ since 10:05$/);
    await expect(lines.nth(1)).toHaveClass(/text-down/);
    await expect(page.getByTestId("history-spark").locator("circle")).toHaveCount(40);
    await expect(page.getByTestId("history-spark")).toContainText(
      sparkCaption(
        replies.slice(1).map((r) => ({ snapshotId: r.snapshotId, at: r.snapshotAt, onScreenUsd: 0, ifSoldNowUsd: 0 })),
      ),
    );
    await expect(page.getByTestId("history-spark")).toContainText("10:05 → 11:40 UTC");
    // The latest check's dots are the bigger ones.
    const radii = await page
      .getByTestId("history-spark")
      .locator("circle")
      .evaluateAll((cs) => cs.map((c) => Number(c.getAttribute("r"))));
    expect(radii.filter((x) => x === 3)).toHaveLength(2);
    await stripLayout(page, 1024);
    await page.setViewportSize({ width: 1279, height: 900 });
    await stripLayout(page, 1279);
    // From 1280 px the card keeps its line chart.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByTestId("history-chart").locator("svg")).toHaveCount(1);
    await expect(page.getByTestId("history-strip")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("checks across midnight UTC: the change lines and the caption start at the same check; the lines draw in over 600 ms, at rest with reduced motion", async ({
    page,
  }) => {
    const replies = checks(3, "2026-12-01T23:50:00Z");
    await mockWalletSequence(page, TEST_WALLET, replies);
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    await refresh(page, 2);
    await refresh(page, 3);
    // From 3 checks the card opens on History by itself.
    await expect(page.getByTestId("gap-card")).toHaveAttribute("data-view", "history");
    await expect(page.getByTestId("gap-sub")).toHaveText("On screen and if sold now, check by check");
    await expect(page.getByTestId("history-sub")).toHaveCount(0);
    await expect(page.getByTestId("history-change")).toHaveText([/ since 23:50$/, / since 23:50$/]);
    await expect(page.getByTestId("history-spark")).toContainText("23:50 → 00:00 UTC");
    const motion = () =>
      page
        .getByTestId("history-spark")
        .locator("path.lt-draw")
        .evaluateAll((ps) =>
          ps.map((p) => `${getComputedStyle(p).animationName} ${getComputedStyle(p).animationDuration}`),
        );
    expect(await motion()).toEqual(["lt-draw 0.6s", "lt-draw 0.6s"]);
    await page.emulateMedia({ reducedMotion: "reduce" });
    // Back to By token and History again: the strip enters again, now at rest.
    await page.getByTestId("gap-switch").getByRole("tab", { name: "By token" }).click();
    await page
      .getByTestId("gap-switch")
      .getByRole("tab", { name: /^History/ })
      .click();
    expect((await motion()).every((m) => m.startsWith("none"))).toBe(true);
    expect(
      await page
        .getByTestId("history-spark")
        .locator("path.lt-draw")
        .first()
        .evaluate((p) => getComputedStyle(p).strokeDasharray),
    ).toBe("none");
    await expectNoSeriousA11y(page);
  });
});

test.describe("token page: pool activity", () => {
  desktopOnly(({ isMobile }) => isMobile, "one window, resized to each width");

  test("the biggest pool’s trades at 390, 1024 and 1440 px, with the credit; left out when there is none", async ({
    page,
    errors,
  }) => {
    const r = walletReport();
    const detail = tokenDetail(r, "DELIA");
    const a = detail.poolActivity!;
    expect(a).toBeTruthy();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, DELIA, detail);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
      const card = visible(page, "pool-activity");
      await expect(card.getByRole("heading", { name: "Pool activity · Delia" })).toBeVisible();
      await expect(card).toContainText(`Its biggest pool, ${a.pool.name}`);
      await expect(card).toContainText("Last 24 hours");
      await expect(card.getByTestId("pool-totals")).toContainText(`${a.trades.h24.buys.toLocaleString("en-US")} buys`);
      await expect(card.getByTestId("pool-totals")).toContainText(
        `by ${a.trades.h24.sellers.toLocaleString("en-US")} wallets`,
      );
      await expect(card.getByTestId("pool-window")).toHaveCount(3);
      await expect(card.getByTestId("pool-window").first()).toContainText("5 min");
      await expect(card.getByTestId("pool-credit")).toHaveText("Pool data: CoinGecko API");
      await expectNoSeriousA11y(page);
    }
    // SOL's biggest pool is another token's (MONERO / SOL): no card, never placeholder numbers.
    await mockToken(page, SOL, tokenDetail(r, "SOL"));
    await page.goto(`/w/${TEST_WALLET}/t/${SOL}`);
    await expect(visible(page, "exit-chart")).toBeVisible();
    await expect(page.getByTestId("pool-activity")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test.describe("check: the starting screen", () => {
  const lists = marketLists();
  const trending = lists.trending as MarketList;
  const fresh = lists.new as MarketList;

  test("the lists at 390, 1024 and 1440 px; no quote before a tap", async ({ page, errors, isMobile }) => {
    test.skip(isMobile, "one window, resized to each width");
    test.setTimeout(90_000);
    await mockMarketLists(page, lists);
    const asked = await mockCheck(page, (usd: number, mint: string) => roundTripFor(mint, usd));
    await checkWithWallet(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      await expect(page.getByTestId("ask-card").getByRole("heading", { name: "Pick a token to check" })).toBeVisible();
      if (width === 390) {
        const tabs = page.getByTestId("market-switch").getByRole("tab");
        await expect(tabs).toHaveText(["Trading now", "New pools"]);
        await expect(page.getByTestId("market-card-trending")).toContainText("Trading now on Solana");
        await expect(visible(page, "market-trending").getByTestId("market-row")).toHaveCount(6);
        await tabs.first().focus();
        await page.keyboard.press("ArrowRight");
        await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
        await expect(page.getByTestId("market-card-new")).toContainText("New pools on Solana");
        await expect(page.getByTestId("market-new").getByTestId("market-row").first()).toContainText(
          fresh.rows[0]!.token.symbol,
        );
        await tabs.first().click();
        await expect(page.getByTestId("wallet-chips").getByTestId("wallet-chip")).toHaveCount(
          walletReport().holdings.length,
        );
        await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
          "Powered by CoinGecko API · Buy and sell quotes: Jupiter",
        );
      } else {
        await expect(page.getByTestId("market-card-trending")).toContainText("Trading now on Solana");
        await expect(page.getByTestId("market-card-new")).toContainText("New pools on Solana");
        await expect(page.getByTestId("market-trending").getByTestId("market-row")).toHaveCount(6);
        await expect(page.getByTestId("market-new").getByTestId("market-row")).toHaveCount(6);
        const t = (await page.getByTestId("market-card-trending").boundingBox())!;
        const n = (await page.getByTestId("market-card-new").boundingBox())!;
        expect(Math.round(t.y), "side by side").toBe(Math.round(n.y));
        expect(Math.abs(t.width - n.width), "equal cards").toBeLessThan(2);
        if (width === 1440) {
          const w = (await page.getByTestId("wallet-card").boundingBox())!;
          expect(Math.round(w.y)).toBe(Math.round(t.y));
          await expect(page.getByTestId("wallet-card").getByTestId("wallet-row")).toHaveCount(6);
          await expect(page.getByTestId("wallet-card")).toContainText("Status from the wallet check");
        } else {
          await expect(page.getByTestId("wallet-chips")).toBeVisible();
        }
        await expect(page.getByTestId("market-card-trending")).toContainText(`Listed by CoinGecko · `);
        await expect(page.getByTestId("market-card-new")).toContainText(`Newest first, listed by CoinGecko · `);
        await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
          "Powered by CoinGecko API",
        );
      }
      // The first row in CoinGecko's order: symbol, "Pool $41K · 26 days old", 24h volume.
      const row = trending.rows[0]!;
      const first = page.getByTestId("market-trending").getByTestId("market-row").first();
      await expect(first).toContainText(row.token.symbol);
      const hours = (Date.parse(trending.at) - Date.parse(row.pool.createdAt!)) / 3_600_000;
      await expect(first).toContainText(
        `Pool ${formatUsdCompact(row.pool.reserveUsd.value!)} · ${formatHours(hours)} old`,
      );
      await expect(first).toContainText(formatUsdCompact(row.volume24hUsd.value!));
      await expectNoSeriousA11y(page);
    }
    expect(asked, "no quote before a tap").toEqual([]);
    // A tap runs Check for that token at $100.
    await page.setViewportSize({ width: 1440, height: 900 });
    const row = trending.rows[1]!;
    await mockTokenInfo(page, row.token.mint, tokenInfo("DELIA"));
    await page.getByTestId("market-trending").getByTestId("market-row").nth(1).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${row.token.mint}&usd=100$`));
    expect(asked).toEqual([`/api/check?mint=${row.token.mint}&usd=100`]);
    await expect(page.getByTestId("round-trip")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("flags after the symbol; a checked token’s Dead or No buyers replaces its volume (this tab, then Recently checked)", async ({
    page,
    errors,
  }) => {
    // TEST DATA: the recorded lists with a Lookalike and a 2.5% transfer fee set on two rows, and two synthetic checks
    // that found no route (app-data.ts).
    const flagged = marketListsFlagged();
    const t = flagged.trending as MarketList;
    const [dead, dry] = [t.rows[3]!, t.rows[4]!];
    await mockMarketLists(page, flagged);
    for (const r of [dead, dry]) await mockTokenInfo(page, r.token.mint, tokenInfo("DELIA"));
    await mockCheck(page, (usd: number, mint: string) =>
      mint === dead.token.mint
        ? roundTripNoRoute(dead, "dead", "buy", usd)
        : roundTripNoRoute(dry, "no_buyers", "sell", usd),
    );
    await page.goto("/check");
    const rows = page.getByTestId("market-trending").getByTestId("market-row");
    await expect(rows).toHaveCount(6);
    const look = rows.nth(1).getByTestId("lookalike-flag");
    const fee = rows.nth(2).getByTestId("transfer-fee-flag");
    await expect(look).toHaveText("Lookalike");
    await expect(fee).toHaveText("Transfer fee 2.5%");
    // A pill, never a filter: every row stays; only the flagged rows carry one.
    await expect(page.getByTestId("market-trending").getByTestId("lookalike-flag")).toHaveCount(1);
    await expect(page.getByTestId("market-trending").getByTestId("transfer-fee-flag")).toHaveCount(1);
    for (const [i, flag] of [
      [1, look],
      [2, fee],
    ] as const) {
      const box = (await flag.boundingBox())!;
      expect(Math.round(box.height)).toBe(20);
      expect(
        await flag.evaluate((el) =>
          [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight, getComputedStyle(el).paddingLeft].join(" "),
        ),
      ).toBe("12px 400 8px");
      // After the symbol, gap 8.
      const sym = (await rows.nth(i).getByText(t.rows[i]!.token.symbol, { exact: true }).boundingBox())!;
      expect(Math.round(box.x - (sym.x + sym.width))).toBe(8);
    }
    await expectNoSeriousA11y(page);
    const checkAndBack = async (i: number) => {
      await rows.nth(i).click();
      await expect(page.getByTestId("round-trip")).toBeVisible();
      await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
      await expect(page.getByTestId("check-start")).toBeVisible();
    };
    const volume = (i: number) => formatUsdCompact(t.rows[i]!.volume24hUsd.value!);
    await expect(rows.nth(3)).toContainText(volume(3));
    // No route to buy: Dead in place of the volume.
    await checkAndBack(3);
    await expect(rows.nth(3)).toContainText("Dead");
    await expect(rows.nth(3)).not.toContainText(volume(3));
    // Bought, but no route back: No buyers.
    await checkAndBack(4);
    await expect(rows.nth(4)).toContainText("No buyers");
    await expect(rows.nth(4)).not.toContainText(volume(4));
    await expect(rows.nth(0)).toContainText(volume(0));
    await expectNoSeriousA11y(page);
    // A new page load: the buy with no route was only noted in this tab; the other is in Recently checked.
    await page.reload();
    await expect(rows).toHaveCount(6);
    await expect(rows.nth(4)).toContainText("No buyers");
    await expect(rows.nth(3)).toContainText(volume(3));
    await expect(rows.nth(3)).not.toContainText("Dead");
    expect(errors).toEqual([]);
  });

  test("a list CoinGecko could not give says Not available right now and keeps the credit; never sample rows", async ({
    page,
  }) => {
    await mockMarketLists(page, marketListsDown("new"));
    await page.goto("/check");
    if (await page.getByTestId("market-switch").isVisible()) {
      await expect(page.getByTestId("market-trending").getByTestId("market-row")).toHaveCount(6);
      await page.getByTestId("market-switch").getByRole("tab", { name: "New pools" }).click();
      await expect(page.getByTestId("market-card-new").getByTestId("market-unavailable")).toHaveText(
        "Not available right now",
      );
      await expect(page.getByTestId("market-card-new")).toContainText("Newest first, listed by CoinGecko");
    } else {
      await expect(page.getByTestId("market-card-trending").getByTestId("market-row")).toHaveCount(6);
      await expect(page.getByTestId("market-card-new").getByTestId("market-unavailable")).toHaveText(
        "Not available right now",
      );
      await expect(page.getByTestId("market-card-new")).toContainText("Newest first, listed by CoinGecko");
      await expect(page.getByTestId("market-card-new").getByTestId("market-row")).toHaveCount(0);
    }
    // The whole route down (an error answer): both lists say so.
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockMarketLists(page, apiError.rateLimited);
    await page.goto("/check");
    await expect(page.getByTestId("market-unavailable").locator("visible=true").first()).toHaveText(
      "Not available right now",
    );
    await expect(page.getByTestId("market-row")).toHaveCount(0);
    await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
      "Powered by CoinGecko API",
    );
    await expectNoSeriousA11y(page);
  });

  test("Recently checked keeps the last 3 results on this device, newest first, and reopens one with fresh quotes", async ({
    page,
    isMobile,
  }) => {
    await mockMarketLists(page, lists);
    const asked = await mockCheck(page, (usd: number, mint: string) => roundTripFor(mint, usd));
    await checkWithWallet(page);
    await expect(page.getByTestId("recent-checks")).toHaveCount(0);
    const tap = (name: string) =>
      page
        .getByTestId(isMobile ? "wallet-chip" : "wallet-row")
        .filter({ hasText: name })
        .first()
        .click();
    for (const name of ["Delia", "Jupiter", "Bonk", "Ted Crypto"]) {
      await tap(name);
      await expect(page.getByTestId("round-trip")).toBeVisible();
      await page.getByRole("link", { name: "Check", exact: true }).locator("visible=true").first().click();
      await expect(page.getByTestId("check-start")).toBeVisible();
    }
    // Recently checked is a line in the ask card from 1024 px and its own rows below that; CSS shows one.
    const recent = page.getByTestId("recent-check").locator("visible=true");
    await expect(recent).toHaveCount(3);
    await expect(recent.nth(0)).toContainText("Ted Crypto · $100 in, ");
    await expect(recent.nth(1)).toContainText("Bonk");
    await expect(recent.nth(2)).toContainText("Jupiter");
    await expect(recent.nth(0)).toContainText(/\d+%$/);
    // Kept on this device: still there after a new page load.
    await page.reload();
    await expect(recent).toHaveCount(3);
    await expectNoSeriousA11y(page);
    const before = asked.length;
    await recent.nth(1).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${mintOf("Bonk")}&usd=100$`));
    await expect(page.getByTestId("round-trip")).toBeVisible();
    expect(asked.length).toBe(before + 1);
  });

  test("loading: six skeleton rows per list, with no shimmer under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockMarketLists(page, "hang");
    await page.goto("/check");
    const loading = page.getByTestId("market-loading").locator("visible=true").first();
    await expect(loading.locator("li")).toHaveCount(6);
    const anim = await loading
      .locator(".lt-skeleton")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(anim).toBe("none");
  });
});
