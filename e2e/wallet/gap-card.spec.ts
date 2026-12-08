/**
 * The wallet's gap card: "Where the gap comes from" by token, "What we see", the count pills and the 24h line at 390,
 * 1024 and 1440 px, and the card's History view from the second check (the change lines, the spark and its caption).
 * Every /api answer is a route mock with TEST DATA from app-data.ts (the recorded example basket, with made-up check
 * times).
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, expectTokenColor, test, visible } from "../fixtures";
import { walletCheckAt, walletReport, walletSellingAt } from "../support/app-data";
import { mockWallet, mockWalletSequence } from "../support/app-mock";
import { formatPctChange, formatUsdWhole } from "../../src/lib/format";
import { whatWeSee } from "../../src/components/app/data/insights";
import { changeSince, sparkCaption } from "../../src/components/app/data/history";

const WIDTHS = [390, 1024, 1440] as const;

test.describe("where the gap comes from, what we see, the count pills and the 24h line", () => {
  test.skip(({ isMobile }) => isMobile, "one window, resized to each width");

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
    test.skip(info.project.name.startsWith("mobile"), "desktop widths");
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

test.describe("the gap card's History, from the second check", () => {
  test.skip(({ isMobile }) => isMobile, "desktop widths");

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
    await expectTokenColor(lines.nth(1), "color", "--color-down");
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
