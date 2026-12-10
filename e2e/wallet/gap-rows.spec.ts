/**
 * Fixes on the wallet's "Where the gap comes from": rows that net a gain or come to $0.00, rows that add up
 * to the summary's gap to the cent, the History view's own subtitle and its body right under the head without a second
 * title, the card at its natural height below 1280 px and as tall as the summary from 1280 px. At 390, 1024 and 1440 px
 * (800 px too for the History view). Every /api answer is a route mock with
 * TEST DATA from app-data.ts (the recorded example basket, with made-up sell ratios and check times).
 */
import type { Locator, Page } from "@playwright/test";
import bs58 from "bs58";
import type { Holding, WalletReport } from "../../src/contracts";
import {
  TEST_WALLET,
  expect,
  expectNoSeriousA11y,
  expectTokenColor,
  resizeTo,
  startWithPick,
  test,
  visible,
} from "../fixtures";
import {
  retotal,
  smallTokenLike,
  walletCheckAt,
  walletReport,
  walletWithGains,
  walletWithMixedGroup,
} from "../support/app-data";
import { mockWallet, mockWalletSequence } from "../support/app-mock";
import { formatLoss } from "../../src/lib/format";
import { gapRows } from "../../src/components/app/data/insights";

const WIDTHS = [390, 1024, 1440] as const;
const BY_TOKEN = "What each token loses if sold now";
const HISTORY = "On screen and if sold now, check by check";
/** "−$401.74" → 40174 lost; "+$7.08" → −708; "$0.00" → 0 (whole cents of a loss). */
const lossCents = (text: string) => -Math.round(Number(text.replace(/[$,+]/g, "").replace("−", "-")) * 100);

test.describe("wallet: the merged row says its mix", () => {
  test('"Mostly sell in full · 1 no buyers · 1 dead", in the majority’s colour, whole at every width', async ({
    page,
    errors,
  }, info) => {
    const r = walletWithMixedGroup();
    const merged = gapRows(r).rows.find((x) => x.merged)!;
    expect(merged.tokens.map((h) => h.token.symbol)).toContain("SOL");
    await mockWallet(page, TEST_WALLET, r);
    const widths = info.project.name.startsWith("mobile") ? [390, 320] : [1440];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}`);
      const row = page.getByTestId("gap-card").getByTestId("gap-row").last();
      const reason = row.getByTestId("gap-reason");
      await expect(reason).toHaveText("Mostly sell in full · 1 no buyers · 1 dead");
      await expect(row).not.toContainText("No buyers right now");
      // Never cut short: no ellipsis, nothing hidden sideways; two counts fit on one line at 390 and wrap to two at 320.
      const box = await reason.evaluate((el) => ({
        over: el.scrollWidth - el.clientWidth,
        ws: getComputedStyle(el).whiteSpace,
        lines: Math.round(el.getBoundingClientRect().height / 16),
      }));
      expect(box.over, `${width} px`).toBeLessThanOrEqual(0);
      expect(box.ws).not.toBe("nowrap");
      if (width <= 390) expect(box.lines, `${width} px: lines`).toBe(width === 320 ? 2 : 1);
      // The name line above still truncates.
      await expect(row.getByTestId("gap-name")).toHaveText(new RegExp(`^${merged.name}`));
      for (const [property, value] of [
        ["overflow", "hidden"],
        ["text-overflow", "ellipsis"],
        ["white-space", "nowrap"],
      ])
        await expect(row.getByTestId("gap-name")).toHaveCSS(property!, value!);
      // The merged row holds several kinds of loss, so its bar is neutral, never the worst token's colour.
      const fill = row.getByTestId("gap-track").locator("span.rounded-pill");
      if (merged.kind === "loss") await expectTokenColor(fill, "background-color", "--color-fg-3");
    }
    expect(errors).toEqual([]);
  });

  test("one count fits on one line at 390", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "phone width");
    const r = walletWithMixedGroup();
    r.holdings = r.holdings.filter((h) => h.token.name !== "Empty Pool");
    await mockWallet(page, TEST_WALLET, retotal(r));
    await page.goto(`/w/${TEST_WALLET}`);
    const reason = page.getByTestId("gap-card").getByTestId("gap-row").last().getByTestId("gap-reason");
    await expect(reason).toHaveText("Mostly sell in full · 1 no buyers");
    expect(await reason.evaluate((el) => Math.round(el.getBoundingClientRect().height / 16))).toBe(1);
  });
});

/**
 * TEST DATA: the test wallet with a long tail of small tokens in its merged row, each worth a few cents: `sells` that
 * sell in full, `noBuyers` with no buyers and `dead` dead ones, made from Bonk and Ted Crypto with generated mints.
 */
function walletWithLongTail(sells: number, noBuyers: number, dead: number): WalletReport {
  const r = walletReport();
  const bonk = r.holdings.find((h) => h.token.symbol === "Bonk")!;
  const ted = r.holdings.find((h) => h.token.symbol === "TED")!;
  let n = 0;
  const small = (from: Holding, status: Holding["status"], pct: number): Holding => {
    n++;
    const token = { mint: bs58.encode(new Uint8Array(32).fill(100 + n)), name: `Tail ${n}`, symbol: `TAIL${n}` };
    return smallTokenLike(from, token, 0.05, pct, status, r.snapshotAt);
  };
  for (let i = 0; i < sells; i++) r.holdings.push(small(bonk, "sells_in_full", 99));
  for (let i = 0; i < noBuyers; i++) r.holdings.push(small(ted, "no_buyers", 0));
  for (let i = 0; i < dead; i++) r.holdings.push(small(ted, "dead", 0));
  return retotal(r);
}

/** A gap name's text on screen, without what only screen readers get. */
const onScreenText = (name: Locator) =>
  name.evaluate((el) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll(".sr-only").forEach((n) => n.remove());
    return copy.textContent;
  });

test.describe("wallet: the merged row's title", () => {
  test('3 tokens show their symbols and are heard by their names; 24 read "Other tokens", the badge carries the count and screen readers hear it', async ({
    page,
    errors,
  }) => {
    const basket = walletReport();
    const three = gapRows(basket).rows.at(-1)!;
    expect(three.tokens).toHaveLength(3);
    await mockWallet(page, TEST_WALLET, basket);
    await page.goto(`/w/${TEST_WALLET}`);
    const last = () => page.getByTestId("gap-card").getByTestId("gap-row").locator("visible=true").last();
    const symbols = three.tokens.map((h) => h.token.symbol).join(", ");
    const names = three.tokens.map((h) => h.token.name).join(", ");
    expect(symbols).toBe("JUP, Bonk, SOL");
    expect(await onScreenText(last().getByTestId("gap-name"))).toBe(symbols);
    await expect(last().getByTestId("gap-name").locator('[aria-hidden="true"]')).toHaveText(symbols);
    await expect(last().getByTestId("gap-name").locator(".sr-only")).toHaveText(names);

    await page.unrouteAll({ behavior: "ignoreErrors" });
    const r = walletWithLongTail(18, 3, 0);
    const merged = gapRows(r).rows.at(-1)!;
    expect(merged.tokens.length).toBeGreaterThanOrEqual(4);
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const name = last().getByTestId("gap-name");
    await expect(name).toHaveText(`Other tokens, ${merged.tokens.length} tokens`);
    await expect(name.locator(".sr-only")).toHaveText(`, ${merged.tokens.length} tokens`);
    await expect(last()).toContainText(`+${merged.tokens.length}`);
    // On screen it reads just "Other tokens": the count beside it is the badge.
    expect(await onScreenText(name)).toBe("Other tokens");
    expect(errors).toEqual([]);
  });

  /**
   * TEST DATA: the test wallet with long names, as on a real treasury: the third row "Marinade staked SOL (mSOL)"
   * (its symbol in brackets) and a merged row of two whose joined names (279 px) are wider than the name column.
   */
  function walletWithLongNames(): WalletReport {
    const r = walletReport();
    r.holdings = r.holdings.filter((h) => h.token.symbol !== "Bonk");
    const rename = (symbol: string, name: string, to: string) => {
      const h = r.holdings.find((x) => x.token.symbol === symbol)!;
      h.token = { ...h.token, name, symbol: to };
    };
    rename("INFINITE", "Marinade staked SOL (mSOL)", "mSOL");
    rename("JUP", "Jupiter Perps Liquidity Provider Token", "JLP");
    return retotal(r);
  }

  for (const theme of ["dark", "light"] as const)
    test(`no name is cut at 1440 and 390 px (${theme}): a single row drops its own "(SYM)", a merged row of 2 shows its symbols`, async ({
      page,
      errors,
    }, info) => {
      const r = walletWithLongNames();
      const { rows } = gapRows(r);
      expect(rows).toHaveLength(4);
      const merged = rows[3]!;
      expect(merged.tokens).toHaveLength(2);
      const want = ["Ted Crypto", "Delia", "Marinade staked SOL", merged.tokens.map((h) => h.token.symbol).join(", ")];
      expect(want[3]).toMatch(/^(JLP, SOL|SOL, JLP)$/);
      await startWithPick(page, theme);
      await mockWallet(page, TEST_WALLET, r);
      const width = info.project.name.startsWith("mobile") ? 390 : 1440;
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}`);
      const names = page.getByTestId("gap-card").getByTestId("gap-row").locator("visible=true").getByTestId("gap-name");
      await expect(names).toHaveCount(4);
      for (const [i, text] of want.entries())
        expect(await onScreenText(names.nth(i)), `${width} px row ${i}`).toBe(text);
      // Screen readers hear the names, in the same order.
      await expect(names.nth(3).locator(".sr-only")).toHaveText(merged.tokens.map((h) => h.token.name).join(", "));
      // Nothing cut: every name fits its column whole (no ellipsis).
      const over = await names.evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth));
      expect(over, `${width} px: no name cut`).toEqual([0, 0, 0, 0]);
      await expectNoSeriousA11y(page);
      expect(errors).toEqual([]);
    });
});

test.describe("wallet: the merged row breaks only between its parts", () => {
  test.skip(({ isMobile }) => !isMobile, "phone widths");

  for (const [sells, noBuyers, dead, words] of [
    [36, 35, 0, "Mostly sell in full · 35 no buyers"],
    [24, 12, 10, "Mostly sell in full · 12 no buyers · 10 dead"],
    [4, 1, 2, "Mostly sell in full · 1 no buyers · 2 dead"],
  ] as const) {
    test(`"${words}" at 390 and 320 px: no part splits across lines`, async ({ page, errors }) => {
      await mockWallet(page, TEST_WALLET, walletWithLongTail(sells, noBuyers, dead));
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/w/${TEST_WALLET}`);
        const reason = page.getByTestId("gap-card").getByTestId("gap-row").last().getByTestId("gap-reason");
        await expect(reason).toHaveText(words);
        const parts = words.split(" · ");
        const seen = await reason.evaluate((el) => ({
          over: el.scrollWidth - el.clientWidth,
          parts: [...el.querySelectorAll("span")].map((s) => ({
            text: s.textContent!.trim(),
            lines: s.getClientRects().length,
          })),
        }));
        expect(seen.over, `${width} px: nothing hidden sideways`).toBeLessThanOrEqual(0);
        expect(
          seen.parts.map((p) => p.text),
          `${width} px`,
        ).toEqual(parts.map((p, i) => (i < parts.length - 1 ? `${p} ·` : p)));
        for (const p of seen.parts) expect(p.lines, `${width} px: "${p.text}" on one line`).toBe(1);
      }
      expect(errors).toEqual([]);
    });
  }
});

test.describe("wallet: gap rows that gain or come to $0.00", () => {
  test.skip(({ isMobile }) => isMobile, "one window, resized to each width");

  test('a gain reads "+$x" in the up colour over an empty track with "—"; $0.00 the same in its usual colour; the rows add up to the summary gap', async ({
    page,
    errors,
  }) => {
    test.setTimeout(90_000);
    // Bonk at 100%, Jupiter at 101%, Wrapped SOL at 102% (the merged row nets a gain), FORTNITE INFINITE at 100% ($0.00).
    const r = walletWithGains({ Bonk: 100, JUP: 101, SOL: 102, INFINITE: 100 });
    const want = gapRows(r).rows;
    expect(want.map((x) => x.kind)).toEqual(["loss", "loss", "zero", "gain"]);
    await mockWallet(page, TEST_WALLET, r);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}`);
      const gap = page.getByTestId("gap-card");
      await expect(gap).toHaveAttribute("data-view", "token");
      await expect(gap.getByTestId("gap-sub")).toHaveText(BY_TOKEN);
      const rows = gap.getByTestId("gap-row");
      await expect(rows).toHaveCount(4);
      await expect(rows.getByTestId("gap-amount")).toHaveText(want.map((x) => formatLoss(x.lossUsd)));

      const gain = rows.nth(3);
      await expect(gain).toHaveAttribute("data-kind", "gain");
      expect(await onScreenText(gain.getByTestId("gap-name"))).toBe("Bonk, JUP, SOL");
      // A group that sells in full and nets a gain says so (a net loss keeps "small slips").
      await expect(gain).toContainText("Sell in full, above screen price");
      await expect(gain).not.toContainText("small slips");
      await expect(gain.getByTestId("gap-amount")).toHaveText(/^\+\$\d+\.\d\d$/);
      await expectTokenColor(gain.getByTestId("gap-amount"), "color", "--color-up");
      const zero = rows.nth(2);
      await expect(zero).toHaveAttribute("data-kind", "zero");
      await expect(zero.getByTestId("gap-amount")).toHaveText("$0.00");
      await expectTokenColor(zero.getByTestId("gap-amount"), "color", "--color-fg-1");
      for (const row of [gain, zero]) {
        await expect(row.getByTestId("gap-share")).toHaveText("—");
        await expect(row.getByTestId("gap-track").locator(":scope > span"), `${width} px: an empty track`).toHaveCount(
          0,
        );
      }
      // The up colour is the theme's.
      const [amountColour, upColour] = await gain.getByTestId("gap-amount").evaluate((el) => {
        const probe = document.createElement("span");
        probe.style.color = "var(--color-up)";
        document.body.append(probe);
        const c = [getComputedStyle(el).color, getComputedStyle(probe).color];
        probe.remove();
        return c;
      });
      expect(amountColour).toBe(upColour);

      // Losing rows: a fill, a share of at least 1%, the shares adding up to 100.
      const shares: number[] = [];
      for (const i of [0, 1]) {
        await expect(rows.nth(i)).toHaveAttribute("data-kind", "loss");
        await expect(rows.nth(i).getByTestId("gap-track").locator(":scope > span")).toHaveCount(1);
        const t = await rows.nth(i).getByTestId("gap-share").locator('[aria-hidden="true"]').innerText();
        expect(t).toMatch(/^\d+%$/);
        shares.push(Number(t.replace("%", "")));
      }
      expect(Math.min(...shares)).toBeGreaterThanOrEqual(1);
      expect(
        shares.reduce((a, b) => a + b, 0),
        `${width} px: shares add up to 100`,
      ).toBe(100);

      // To the cent: the rows' amounts add up to the summary's gap (On screen minus If sold now).
      await expect(page.locator('[data-tide="moving"]')).toHaveCount(0);
      const line = await visible(page, "on-screen-line").innerText();
      const summary = lossCents(line.split(" · ")[1]!);
      const amounts = (await rows.getByTestId("gap-amount").allInnerTexts()).map(lossCents);
      expect(
        amounts.reduce((a, b) => a + b, 0),
        `${width} px: rows add up to ${line}`,
      ).toBe(summary);

      // Screen readers get the same words: the gain and the $0.00 row, and no 0% anywhere.
      const spoken = await gap.ariaSnapshot();
      expect(spoken).toContain(formatLoss(want[3]!.lossUsd));
      expect(spoken).toContain("$0.00");
      expect(spoken).not.toMatch(/(^|[^\d])0%/);
      expect(await gap.evaluate((el) => el.textContent)).not.toMatch(/(^|[^\d])0%/);
      await expectNoSeriousA11y(page);
    }
    expect(errors).toEqual([]);
  });
});

test.describe("wallet: the History view inside the gap card", () => {
  test.skip(({ isMobile }) => isMobile, "one window, resized to each width");

  /**
   * The gap card in pixels: its height (and the summary's beside it), how far the History body starts under the head,
   * and the empty band under the body: to the card's bottom, or on phones, where the link row closes the card, to that
   * row (and from that row to the card's bottom).
   */
  async function measure(page: Page) {
    return page.evaluate(() => {
      const card = document.querySelector('[data-testid="gap-card"]')!;
      const r = (el: Element) => el.getBoundingClientRect();
      const head = card.querySelector("h2")!.parentElement!.parentElement!;
      const body = card.querySelector('[data-testid="history-strip"], [data-testid="history-card"]');
      const toggle = card.querySelector('[data-testid="gap-toggle"]');
      const end = toggle ? r(toggle).top : r(card).bottom;
      const summary = [...document.querySelectorAll('[data-testid="summary"]')].find((s) => r(s).height > 0)!;
      return {
        height: Math.round(r(card).height),
        summary: Math.round(r(summary).height),
        top: body ? Math.round(r(body).top - r(head).bottom) : null,
        band: body ? Math.round(end - r(body).bottom) : null,
        tail: toggle ? Math.round(r(card).bottom - r(toggle).bottom) : null,
      };
    });
  }

  async function show(page: Page, gap: Locator, view: "token" | "history", phone: boolean) {
    if (phone) await gap.getByTestId("gap-toggle").click();
    else
      await gap
        .getByTestId("gap-switch")
        .getByRole("tab")
        .nth(view === "token" ? 0 : 1)
        .click();
    await expect(gap).toHaveAttribute("data-view", view);
    await expect(gap.getByTestId("gap-sub")).toHaveText(view === "token" ? BY_TOKEN : HISTORY);
  }

  /**
   * History: the subtitle, no title block or divider inside the card, the body right under the head. Below 1280 px the
   * card takes its natural height (no empty band under the body; it grows back in By token); from 1280 px it keeps the
   * summary's height in both views.
   */
  async function historyThenSwitch(page: Page, width: number, checks: number) {
    const gap = page.getByTestId("gap-card");
    const phone = width < 1024;
    const at = `${width} px, ${checks} checks`;
    await expect(gap.getByTestId("gap-sub")).toHaveText(HISTORY);
    await expect(gap).not.toContainText("On screen vs if sold now");
    await expect(gap).not.toContainText(/Today · \d+ checks|History starts today/);
    await expect(gap.getByTestId("history-sub")).toHaveCount(0);
    await expect(gap.getByTestId("history-divider")).toHaveCount(0);
    // From 1280 px two or more checks are the line chart; otherwise the values (with the spark from 1024 to 1279 px).
    if (width >= 1280 && checks > 1) await expect(gap.getByTestId("history-chart").locator("svg")).toBeVisible();
    else await expect(visible(page, "history-values")).toBeVisible();
    if (width >= 1024 && width < 1280 && checks > 1)
      await expect(gap.getByTestId("history-spark").locator("svg")).toBeVisible();
    await expect(gap.getByTestId("gap-rows")).toBeHidden();
    await page.mouse.move(1, 1);
    const history = await measure(page);
    expect(history.top, `${at}: the body starts right under the head`).toBeGreaterThanOrEqual(0);
    expect(history.top!, `${at}: the body starts right under the head`).toBeLessThanOrEqual(24);
    if (width < 1280) {
      expect(history.band!, `${at}: no empty band under the body`).toBeLessThanOrEqual(32);
      if (phone) expect(history.tail!, `${at}: the link row closes the card`).toBeLessThanOrEqual(32);
    }
    await show(page, gap, "token", phone);
    await expect(gap.getByTestId("gap-rows")).toBeVisible();
    const token = await measure(page);
    if (width < 1280) expect(token.height, `${at}: the card grows back in By token`).toBeGreaterThan(history.height);
    else {
      expect(token.height, `${at}: the same height in both views`).toBe(history.height);
      expect(history.height, `${at}: as tall as the summary beside it`).toBe(history.summary);
    }
    await show(page, gap, "history", phone);
    expect((await measure(page)).height, `${at}: the same height back in History`).toBe(history.height);
  }

  test("3 checks: the History subtitle, the values right under the head without a second title, at 1024, 1440, 800 and 390 px", async ({
    page,
    errors,
  }) => {
    test.setTimeout(90_000);
    const replies = Array.from({ length: 3 }, (_, i) =>
      walletCheckAt(i + 1, new Date(Date.parse("2026-12-03T19:35:00Z") + i * 300_000).toISOString(), 1 - 0.004 * i),
    );
    await mockWalletSequence(page, TEST_WALLET, replies);
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    for (const n of [2, 3]) {
      await visible(page, "freshness").getByRole("button", { name: "Refresh" }).click();
      await expect(page.getByTestId("gap-switch").getByRole("tab").nth(1)).toHaveText(`History · ${n} checks`);
    }
    // From 3 checks the card opens on History.
    await expect(page.getByTestId("gap-card")).toHaveAttribute("data-view", "history");
    for (const width of [1024, 1440, 800, 390]) {
      await resizeTo(page, width, 900);
      await historyThenSwitch(page, width, 3);
      await expectNoSeriousA11y(page);
    }
    expect(errors).toEqual([]);
  });

  test("1 check: no History switch; the card is By token and its title row, at 390, 800, 1024 and 1440 px", async ({
    page,
    errors,
  }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    for (const width of [390, 800, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/${TEST_WALLET}`);
      const gap = page.getByTestId("gap-card");
      await expect(gap).toHaveAttribute("data-view", "token");
      await expect(gap.getByTestId("gap-sub")).toHaveText(BY_TOKEN);
      await expect(gap.getByTestId("gap-rows")).toBeVisible();
      await expect(gap.getByTestId("gap-switch")).toHaveCount(0);
      await expect(gap.getByTestId("gap-toggle")).toHaveCount(0);
      await expect(gap.getByRole("tabpanel")).toHaveCount(0);
      await expect(gap.getByTestId("history-card")).toHaveCount(0);
      await expect(gap.getByTestId("history-strip")).toHaveCount(0);
    }
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });
});
