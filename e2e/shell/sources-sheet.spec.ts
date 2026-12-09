/**
 * "Where this data came from": the Sources sheet on the wallet, token and Check screens, phone and desktop. It opens
 * from the freshness label (a button) and from the credit's Sources link, and tells each source's status (health
 * first, then freshness), its read time against its refresh target, any problem line with Retry, and what the screen
 * used it for. Every /api answer is a route mock with TEST DATA (sources-data.ts, built on app-data.ts).
 */
import type { Locator, Page } from "@playwright/test";
import {
  TEST_WALLET,
  expect,
  expectNoSeriousA11y,
  expectTokenColor,
  settled,
  stableLayout,
  startWithPick,
  test,
} from "../fixtures";
import { exampleReport, tokenDetail, walletReport } from "../support/app-data";
import {
  mockCheck,
  mockMarketLists,
  mockToken,
  mockTokenInfo,
  mockWallet,
  mockWalletSequence,
} from "../support/app-mock";
import {
  degradedReport,
  downReport,
  keyProblemLists,
  liveExample,
  liveInfo,
  liveLists,
  liveReport,
  liveRoundTrip,
  outOfDateReport,
  readAgo,
  recentReport,
  coingeckoSlowReport,
  troubledExample,
} from "../support/sources-data";
import { EXAMPLE_LABEL } from "../../src/engine/example-basket";
import { FRESHNESS_TTL_SEC } from "../../src/contracts/rules";

type Source = "coingecko" | "jupiter" | "solana_rpc";

const JUP_TARGET = FRESHNESS_TTL_SEC.jupiter;
/** Jupiter's meta line: the read time (a pattern) and its refresh target. */
const jupMeta = (read: string) => new RegExp(`^${read} · refresh target ${JUP_TARGET}s$`);

const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
const sheetOf = (page: Page) => page.getByRole("dialog", { name: "Where this data came from" });
const tile = (page: Page, source: Source) => sheetOf(page).getByTestId(`source-${source}`);
const labelButton = (page: Page) =>
  page
    .getByRole("button", { name: /^Where this data came from\./ })
    .locator("visible=true")
    .first();
const sourcesLink = (page: Page) =>
  page.getByRole("button", { name: "Sources", exact: true }).locator("visible=true").first();
const isPhone = (page: Page) => page.viewportSize()!.width < 1024;

/** The words of "Used here for", exactly. */
const USED = {
  wallet: {
    coingecko: [
      "Token prices",
      "24h change",
      "Money in pools",
      "24h volume",
      "Top pool",
      "USDC price",
      "Top 500 coins (lookalike check)",
    ],
    jupiter: ["Sell quotes for each whole bag", "How each sale trades", "Test sales for Clean sale"],
    solana_rpc: ["Balances", "Token accounts", "Token details (decimals, transfer-fee settings)", "Network fee"],
  },
  exampleRpc: ["Token details (decimals, transfer-fee settings)", "Network fee"],
  token: {
    coingecko: [
      "Price and 24h change",
      "The pools each sale trades through",
      "Pool fee, size, age, volume",
      "Pool price, last 24 hours",
      "Holders",
      "Top 10 share",
      "Creator holds",
      "Top 500 coins (lookalike check)",
    ],
    jupiter: ["Sell quote for the whole amount", "How each sale trades", "Test sales for Clean sale"],
    solana_rpc: ["Balance", "Token details (decimals, transfer-fee settings)", "Network fee"],
  },
  checkBefore: [
    "Trading now on Solana",
    "New pools on Solana",
    "Pool size, age, 24h volume",
    "Token name, price and pools, once you paste one",
  ],
  checkAfter: {
    coingecko: [
      "Token name, price and 24h change",
      "Pools (first 20, 3 largest shown)",
      "Liquidity and 24h volume",
      "Holders, top 10 and creator",
      "Top 500 coins (lookalike check)",
      "Trending and New lists",
    ],
    jupiter: ["Buy quote", "Sell-back quote", "How each buy and sale trades"],
    solana_rpc: ["Token program", "Token fee", "Token controls"],
  },
} as const;

const sentence = (items: readonly string[]) =>
  `Used here for: ${items.map((t) => (/^[A-Z]{2}/.test(t) ? t : t[0]!.toLowerCase() + t.slice(1))).join(", ")}.`;

/** The tile's "Used here for": chips from 1024 px, one sentence below. */
async function expectUsed(page: Page, t: Locator, items: readonly string[]) {
  if (isPhone(page)) {
    await expect(t.getByTestId("source-sentence")).toBeVisible();
    await expect(t.getByTestId("source-sentence")).toHaveText(sentence(items));
    await expect(t.getByTestId("source-chips")).toBeHidden();
  } else {
    const chips = t.getByTestId("source-chips");
    await expect(chips).toBeVisible();
    await expect(chips.locator(":scope > span")).toHaveText(["Used here for", ...items]);
    await expect(t.getByTestId("source-sentence")).toBeHidden();
  }
}

async function expectTile(
  page: Page,
  source: Source,
  pill: string,
  meta: string | RegExp,
  opts: { problem?: string | RegExp | null; used?: readonly string[] } = {},
) {
  const t = tile(page, source);
  await expect(t.getByTestId("source-pill")).toHaveText(pill);
  await expect(t.getByTestId("source-meta")).toHaveText(meta);
  if (opts.problem) await expect(t.getByTestId("source-problem")).toContainText(opts.problem);
  else await expect(t.getByTestId("source-problem")).toHaveCount(0);
  if (opts.used) await expectUsed(page, t, opts.used);
  else await expect(t.locator('[data-testid="source-chips"], [data-testid="source-sentence"]')).toHaveCount(0);
}

async function openWallet(page: Page, address: string, payload: unknown) {
  await mockWallet(page, address, payload);
  await page.goto(`/w/${address}`);
  await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
}

async function openFromLink(page: Page) {
  await sourcesLink(page).click();
  await expect(sheetOf(page)).toBeVisible();
}

test.describe("ways in", () => {
  test("wallet: the freshness label is a button that opens the sheet; Esc closes it and focus comes back", async ({
    page,
    errors,
  }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[])
          if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    // The hero's count-up is the page's own entrance; with it still, nothing on the page may move from here on.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openWallet(page, TEST_WALLET, liveReport());
    await settled(page);
    await stableLayout(page);
    await page.evaluate(() => ((window as unknown as { __cls: number }).__cls = 0));
    const label = labelButton(page);
    await expect(label).toHaveAccessibleName(/^Where this data came from\. Live, updated \d+s ago\.$/);
    await expect(label).toHaveAttribute("aria-haspopup", "dialog");
    await expect(label).toContainText(/^Live · updated \d+s ago$/);
    // Only the label: the wrapper stays one 16 px line, and the padding is taken back so the text keeps its place.
    const fresh = page.getByTestId("freshness").locator("visible=true").first();
    expect(Math.round((await fresh.boundingBox())!.height)).toBe(16);
    const [btn, dot] = [(await label.boundingBox())!, (await label.locator("span").first().boundingBox())!];
    expect(Math.round(dot.x - btn.x)).toBe(10);
    expect(Math.round(btn.height)).toBe(44);
    if (!isPhone(page)) {
      const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
      expect(Math.round(dot.x - (title.x + title.width))).toBe(16);
    }

    await label.click();
    const sheet = sheetOf(page);
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("data-testid", "sources");
    await expect(sheet.getByText("What fed this screen, and how fresh it is.")).toBeVisible();
    await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["CoinGecko API", "Jupiter", "Solana RPC"]);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(label).toBeFocused();
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0);
    expect(errors).toEqual([]);
  });

  test("wallet: the Sources link in the credit opens it; the backdrop closes it and focus comes back", async ({
    page,
  }) => {
    await openWallet(page, TEST_WALLET, liveReport());
    const credit = page.getByTestId("attribution").locator("visible=true").last();
    await expect(credit).toContainText("Powered by CoinGecko API · Sell quotes: Jupiter · Sources");
    // Whole 16 px lines (desktop: the credit and the quote window; phones break it between its parts): the 44 px hit
    // area does not grow its line.
    expect(Math.round((await credit.boundingBox())!.height) % 16).toBe(0);
    if (!isPhone(page)) expect(Math.round((await credit.boundingBox())!.height)).toBe(32);
    const link = credit.getByRole("button", { name: "Sources" });
    await expect(link).toHaveAttribute("aria-haspopup", "dialog");
    // The ring hugs the word (one line tall); a finger still meets 44 px, through the link's ::after.
    expect(Math.round((await link.boundingBox())!.height)).toBeLessThan(24);
    const reach = await link.evaluate((el) => {
      // In the middle of the window, so both reach points are on screen (and clear of the phone's tab bar).
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      const at = (dy: number) =>
        el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2 + dy));
      return at(-21) && at(21);
    });
    expect(reach, "44 px for a finger").toBe(true);
    await link.click();
    await expect(sheetOf(page)).toBeVisible();
    await page.mouse.click(4, 4);
    await expect(sheetOf(page)).toBeHidden();
    await expect(link).toBeFocused();
  });

  test("Holdings page: its credit has Sources too, opening the wallet's sheet", async ({ page }) => {
    await openWallet(page, TEST_WALLET, liveReport());
    await page.goto(`/w/${TEST_WALLET}/holdings`);
    const credit = page.getByTestId("attribution").locator("visible=true").last();
    await expect(credit).toContainText("Powered by CoinGecko API · Sell quotes: Jupiter · Sources");
    await credit.getByRole("button", { name: "Sources" }).click();
    await expect(sheetOf(page)).toBeVisible();
  });

  test("Getting fresh quotes is not a button; Recorded … is", async ({ page }) => {
    let calls = 0;
    await page.route(new RegExp(`/api/wallet/${TEST_WALLET}(\\?.*)?$`), async (route) => {
      calls += 1;
      if (calls > 1) await new Promise((r) => setTimeout(r, 1500));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(calls > 1 ? liveReport() : recentReport()),
      });
    });
    await page.goto(`/w/${TEST_WALLET}`);
    const fresh = page.getByTestId("freshness").locator("visible=true").first();
    await fresh.getByRole("button", { name: "Refresh" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Getting fresh quotes" }).locator("visible=true").first(),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Where this data came from/ }).locator("visible=true")).toHaveCount(
      0,
    );
    await expect(labelButton(page)).toHaveAccessibleName(/^Where this data came from\. Live, updated \d+s ago\.$/);

    // The recorded example: the label says when it was recorded, and opens the sheet too.
    await openWallet(page, "example-basket", exampleReport());
    await expect(labelButton(page)).toHaveAccessibleName(
      // The visitor's clock, then the full UTC time.
      /^Where this data came from\. Recorded (\d+ Dec, )?\d\d:\d\d \(\d+ Dec 2026, \d\d:\d\d UTC\)\.$/,
    );
    await labelButton(page).click();
    await expect(sheetOf(page).getByTestId("sources-example")).toContainText("Example");
    await expect(sheetOf(page).getByTestId("sources-example")).toContainText(exampleReport().example!.label);
    // Nothing newer to fetch for a recording: the banner says how old it is, with no Refresh.
    await expect(sheetOf(page).getByTestId("sources-stale")).toBeVisible();
    await expect(sheetOf(page).getByTestId("sources-stale").getByRole("button")).toHaveCount(0);
  });

  test("token page: the Sources link (and the label from 1024 px) open the token sheet", async ({ page }) => {
    const r = liveReport();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
    await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
    await expect(page.getByTestId("token-view")).toBeVisible();
    const credit = page.getByTestId("token-view").getByTestId("attribution");
    await expect(credit).toContainText("Powered by CoinGecko API · Sell quotes: Jupiter · Sources");
    await credit.getByRole("button", { name: "Sources" }).click();
    await expect(sheetOf(page)).toBeVisible();
    await expectTile(page, "jupiter", "Live", jupMeta("Read \\d+s ago"), { used: USED.token.jupiter });
    await page.keyboard.press("Escape");
    await expect(credit.getByRole("button", { name: "Sources" })).toBeFocused();
    if (!isPhone(page)) {
      await labelButton(page).click();
      await expect(sheetOf(page)).toBeVisible();
      await expectTile(page, "coingecko", "Live", /^Read \d+s ago · refresh target 60s$/, {
        used: USED.token.coingecko,
      });
      await page.mouse.click(4, 4);
      await expect(sheetOf(page)).toBeHidden();
      await expect(labelButton(page)).toBeFocused();
    }
  });

  test("Check: the Sources link in the header, before and after a check", async ({ page }) => {
    await mockMarketLists(page, liveLists());
    await page.goto("/check");
    await expect(page.getByTestId("ask-card")).toBeVisible();
    const link = sourcesLink(page);
    if (isPhone(page)) {
      await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
        "Powered by CoinGecko API · Buy and sell quotes: Jupiter · Sources",
      );
    } else {
      const credit = page.getByTestId("attribution").locator("visible=true").first();
      await expect(credit).toContainText("Powered by CoinGecko API · SourcesBuy and sell quotes: Jupiter");
      await expect(credit.locator("span.block")).toHaveText("Buy and sell quotes: Jupiter");
    }
    await link.click();
    await expect(sheetOf(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheetOf(page)).toBeHidden();
    await expect(link).toBeFocused();

    await mockTokenInfo(page, DELIA, liveInfo());
    await mockCheck(page, liveRoundTrip());
    await page.goto(`/check?mint=${DELIA}&usd=500`);
    await expect(page.getByTestId("round-trip")).toBeVisible();
    // The page's credit: in the header from 1024 px, at the foot on phones (the verdict above the result has its own).
    const credits = page.getByTestId("attribution").locator("visible=true");
    await expect(isPhone(page) ? credits.last() : credits.first()).toContainText("Powered by CoinGecko API · Sources");
    await openFromLink(page);
    await page.mouse.click(4, 4);
    await expect(sheetOf(page)).toBeHidden();
    await expect(sourcesLink(page)).toBeFocused();
  });
});

test.describe("every state", () => {
  test("live: every source Live, with its read time, refresh target and uses", async ({ page }) => {
    await openWallet(page, TEST_WALLET, liveReport());
    await openFromLink(page);
    await expectTile(page, "coingecko", "Live", /^Read \d+s ago · refresh target 60s$/, {
      used: USED.wallet.coingecko,
    });
    await expectTile(page, "jupiter", "Live", jupMeta("Read \\d+s ago"), { used: USED.wallet.jupiter });
    await expectTile(page, "solana_rpc", "Live", /^Read \d+s ago · refresh target 30s$/, {
      used: USED.wallet.solana_rpc,
    });
    await expect(sheetOf(page).getByTestId("sources-stale")).toHaveCount(0);
    await expect(sheetOf(page).getByTestId("sources-example")).toHaveCount(0);
  });

  test("recent: past its target, Jupiter says Recent in the label’s amber", async ({ page }) => {
    await openWallet(page, TEST_WALLET, recentReport());
    await labelButton(page).click();
    await expectTile(page, "jupiter", "Recent", jupMeta("Read 5\\ds ago"), { used: USED.wallet.jupiter });
    await expectTokenColor(tile(page, "jupiter").getByTestId("source-pill"), "background-color", "--color-warn-tint");
    await expectTile(page, "coingecko", "Live", /^Read \d+s ago · refresh target 60s$/, {
      used: USED.wallet.coingecko,
    });
    await expect(sheetOf(page).getByTestId("sources-stale")).toHaveCount(0);
  });

  test("ages tick, and a pill changes once past both its target and the server's snapshot time", async ({ page }) => {
    // Jupiter crosses its 40 s target 4 s in; the 20 s old snapshot passes the 30 s snapshot time 10 s in.
    await openWallet(page, TEST_WALLET, readAgo(walletReport(20), { jupiter: JUP_TARGET - 4 }));
    await openFromLink(page);
    const pill = tile(page, "jupiter").getByTestId("source-pill");
    await expect(pill).toHaveText("Live");
    await expectTokenColor(pill, "background-color", "--color-up-tint");
    await expect(pill).toHaveText("Recent", { timeout: 15_000 });
    await expect(tile(page, "jupiter").getByTestId("source-meta")).toHaveText(jupMeta("Read (4\\d|5\\d)s ago"));
  });

  test("out of date: the banner, and its Refresh is the label’s", async ({ page }) => {
    const urls = await mockWalletSequence(page, TEST_WALLET, [outOfDateReport(), liveReport()]);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(labelButton(page)).toHaveAccessibleName(/^Where this data came from\. Updated 10\smin ago\.$/);
    await labelButton(page).click();
    const banner = sheetOf(page).getByTestId("sources-stale");
    await expect(banner).toContainText("These numbers are from 10 min ago.");
    for (const [s, ttl] of [
      ["coingecko", 60],
      ["jupiter", JUP_TARGET],
      ["solana_rpc", 30],
    ] as const)
      await expectTile(page, s, "Out of date", `Read 10 min ago · refresh target ${ttl}s`, { used: USED.wallet[s] });
    const before = urls.length;
    await banner.getByRole("button", { name: "Refresh" }).click();
    await expect.poll(() => urls.length).toBeGreaterThan(before);
    await expect(banner).toHaveCount(0);
    await expectTile(page, "jupiter", "Live", jupMeta("Read \\d+s ago"), { used: USED.wallet.jupiter });
  });

  test("slow, rate limited, showing a cached value: the problem line and Retry", async ({ page }) => {
    const urls = await mockWalletSequence(page, TEST_WALLET, [coingeckoSlowReport(), liveReport()]);
    await page.goto(`/w/${TEST_WALLET}`);
    await openFromLink(page);
    await expectTile(page, "coingecko", "Slow right now", "Read 2 min ago · refresh target 60s · rate limited", {
      problem: "Prices are slow right now · showing the last value from 2 min ago",
      used: USED.wallet.coingecko,
    });
    await expectTokenColor(tile(page, "coingecko").getByTestId("source-pill"), "background-color", "--color-warn-tint");
    await expectTokenColor(
      tile(page, "coingecko").getByTestId("source-problem"),
      "background-color",
      "--color-warn-tint",
    );
    await expectTile(page, "jupiter", "Live", jupMeta("Read \\d+s ago"), { used: USED.wallet.jupiter });
    const before = urls.length;
    await tile(page, "coingecko")
      .getByRole("button", { name: /^Retry/ })
      .click();
    await expect.poll(() => urls.length).toBeGreaterThan(before);
    await expectTile(page, "coingecko", "Live", /^Read \d+s ago · refresh target 60s$/, {
      used: USED.wallet.coingecko,
    });
  });

  test("partly down: the down tint and the server’s line", async ({ page }) => {
    await openWallet(page, TEST_WALLET, degradedReport());
    await openFromLink(page);
    await expectTile(page, "jupiter", "Partly down", jupMeta("Read \\d+s ago"), {
      problem: "Some sell quotes failed just now",
      used: USED.wallet.jupiter,
    });
    await expectTokenColor(tile(page, "jupiter").getByTestId("source-pill"), "background-color", "--color-down-tint");
    await expectTokenColor(
      tile(page, "jupiter").getByTestId("source-problem"),
      "background-color",
      "--color-down-tint",
    );
    await expect(tile(page, "jupiter").getByRole("button", { name: /^Retry/ })).toBeVisible();
  });

  test("down: the last quote’s age, the problem line and Retry", async ({ page }) => {
    const urls = await mockWalletSequence(page, TEST_WALLET, [downReport(), liveReport()]);
    await page.goto(`/w/${TEST_WALLET}`);
    await openFromLink(page);
    await expectTile(page, "jupiter", "Down right now", jupMeta("Last quote (6\\d|7\\d)s ago"), {
      problem: /^Sell quotes are down right now · showing the last value from (6\d|7\d)s ago/,
      used: USED.wallet.jupiter,
    });
    await expectTokenColor(tile(page, "jupiter").getByTestId("source-pill"), "background-color", "--color-down-tint");
    const before = urls.length;
    await tile(page, "jupiter")
      .getByRole("button", { name: /^Retry/ })
      .click();
    await expect.poll(() => urls.length).toBeGreaterThan(before);
    await expectTile(page, "jupiter", "Live", jupMeta("Read \\d+s ago"), { used: USED.wallet.jupiter });
  });

  for (const [keyStatus, line] of [
    ["missing", "No API key is set, so prices can’t load."],
    ["rejected", "CoinGecko didn’t accept the API key, so prices can’t load."],
  ] as const) {
    test(`the CoinGecko key ${keyStatus}: Down right now and why, with no Retry`, async ({ page }) => {
      await mockMarketLists(page, keyProblemLists(keyStatus));
      await page.goto("/check");
      await expect(page.getByTestId("ask-card")).toBeVisible();
      await openFromLink(page);
      const t = tile(page, "coingecko");
      await expect(t.getByTestId("source-pill")).toHaveText("Down right now");
      await expect(t.getByTestId("source-problem")).toHaveText(line);
      await expect(t.getByRole("button", { name: /^Retry/ })).toHaveCount(0);
      await expectNoSeriousA11y(page);
    });
  }

  test("example basket: the Example note, and Solana RPC read live with no balances", async ({ page }) => {
    await openWallet(page, "example-basket", liveExample());
    await labelButton(page).click();
    const note = sheetOf(page).getByTestId("sources-example");
    await expect(note).toHaveText(`Example${EXAMPLE_LABEL}`);
    await expectTile(page, "coingecko", "Live", /^Read \d+s ago · refresh target 60s$/, {
      used: USED.wallet.coingecko,
    });
    await expectTile(page, "jupiter", "Live", jupMeta("Read \\d+s ago"), { used: USED.wallet.jupiter });
    await expectTile(
      page,
      "solana_rpc",
      "Live",
      /^Read \d+s ago · refresh target 30s · amounts are fixed examples, so no balances were read$/,
      { used: USED.exampleRpc },
    );
  });

  test("token page: the token’s own sources, out of date, and Refresh asks again", async ({ page }) => {
    const r = outOfDateReport();
    await mockWallet(page, TEST_WALLET, r);
    let tokenCalls = 0;
    page.on("request", (q) => {
      if (q.url().includes(`/api/token/${DELIA}`)) tokenCalls += 1;
    });
    await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
    await page.goto(`/w/${TEST_WALLET}/t/${DELIA}`);
    await expect(page.getByTestId("token-view")).toBeVisible();
    await page.getByTestId("token-view").getByRole("button", { name: "Sources" }).click();
    await expect(sheetOf(page).getByTestId("sources-stale")).toContainText("These numbers are from 10 min ago.");
    for (const s of ["coingecko", "jupiter", "solana_rpc"] as const)
      await expectTile(page, s, "Out of date", /^Read 10\smin ago · refresh target \d+s$/, { used: USED.token[s] });
    const before = tokenCalls;
    await sheetOf(page).getByTestId("sources-stale").getByRole("button", { name: "Refresh" }).click();
    await expect.poll(() => tokenCalls).toBeGreaterThan(before);
  });

  test("token page, example basket: no Balance", async ({ page }) => {
    const r = liveExample();
    await mockWallet(page, "example-basket", r);
    await mockToken(page, DELIA, tokenDetail(r, "DELIA"));
    await page.goto(`/w/example-basket/t/${DELIA}`);
    await expect(page.getByTestId("token-view")).toBeVisible();
    await page.getByTestId("token-view").getByRole("button", { name: "Sources" }).click();
    await expectTile(
      page,
      "solana_rpc",
      "Live",
      /^Read \d+s ago · refresh target 30s · amounts are fixed examples, so no balances were read$/,
      {
        used: ["Token details (decimals, transfer-fee settings)", "Network fee"],
      },
    );
  });

  test("Check before a check: CoinGecko’s lists; Jupiter and Solana RPC not used yet", async ({ page }) => {
    await mockMarketLists(page, liveLists());
    await page.goto("/check");
    await expect(page.getByTestId("ask-card")).toBeVisible();
    await openFromLink(page);
    await expectTile(page, "coingecko", "Live", /^Read \d+s ago · refresh target 60s$/, { used: USED.checkBefore });
    await expectTile(
      page,
      "jupiter",
      "Not used yet",
      "Buy and sell quotes come when you check a token. The wallet list shows the last wallet check.",
    );
    await expectTile(
      page,
      "solana_rpc",
      "Not used yet",
      "Reads the token program and any token fee when you paste a token.",
    );
    await expectTokenColor(tile(page, "jupiter").getByTestId("source-pill"), "background-color", "--color-surface-3");
  });

  test("Check after a check: the token info and the round trip", async ({ page }) => {
    await mockTokenInfo(page, DELIA, liveInfo());
    await mockCheck(page, liveRoundTrip());
    await page.goto(`/check?mint=${DELIA}&usd=500`);
    await expect(page.getByTestId("round-trip")).toBeVisible();
    await openFromLink(page);
    await expectTile(page, "coingecko", "Live", /^Read \d+s ago · refresh target 60s$/, {
      used: USED.checkAfter.coingecko,
    });
    await expectTile(page, "jupiter", "Live", jupMeta("Read \\d+s ago"), {
      used: USED.checkAfter.jupiter,
    });
    await expectTile(page, "solana_rpc", "Live", /^Read \d+s ago · refresh target 30s$/, {
      used: USED.checkAfter.solana_rpc,
    });
  });
});

test.describe("layout and access", () => {
  test("from 1024 px the sheet is 560 wide; the share sheet stays 480", async ({ page }) => {
    test.skip(isPhone(page), "the centred panel is from 1024 px");
    await openWallet(page, TEST_WALLET, liveReport());
    await openFromLink(page);
    // The panel's width once its opening animation (a small scale-up) has finished.
    const width = async (sheet: Locator) => {
      const el = sheet.locator(".lt-sheet-panel");
      await el.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
      return Math.round((await el.boundingBox())!.width);
    };
    expect(await width(sheetOf(page))).toBe(560);
    await page.keyboard.press("Escape");
    await expect(sheetOf(page)).toBeHidden();
    await page
      .getByRole("button", { name: /^Share \d+%$/ })
      .locator("visible=true")
      .first()
      .click();
    const share = page.getByTestId("share-sheet");
    await expect(share).toBeVisible();
    expect(await width(share)).toBe(480);
  });

  test("Used here for: chips from 1024 px, one sentence below", async ({ page }) => {
    test.skip(isPhone(page), "desktop widths");
    await openWallet(page, TEST_WALLET, liveReport());
    await page.setViewportSize({ width: 1024, height: 900 });
    await openFromLink(page);
    await expectUsed(page, tile(page, "coingecko"), USED.wallet.coingecko);
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1023, height: 900 });
    await openFromLink(page);
    await expectUsed(page, tile(page, "coingecko"), USED.wallet.coingecko);
  });

  test("the credit inside the sheet links to CoinGecko’s API page", async ({ page }) => {
    await openWallet(page, TEST_WALLET, liveReport());
    await openFromLink(page);
    const foot = sheetOf(page).getByTestId("sources-foot");
    await expect(foot.getByTestId("attribution")).toHaveText("Powered by CoinGecko API");
    const link = foot.getByRole("link", { name: "CoinGecko API" });
    await expect(link).toHaveAttribute("href", "https://www.coingecko.com/en/api");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(foot.getByRole("link", { name: "How we calculate" })).toHaveAttribute("href", "/how");
  });

  test("phone: the footer is one row at 390; at 320 each part stays on one line and the sheet scrolls inside", async ({
    page,
  }) => {
    test.skip(!isPhone(page), "phone");
    await openWallet(page, "example-basket", troubledExample());
    await openFromLink(page);
    const sheet = sheetOf(page);
    const panel = sheet.locator(".lt-sheet-panel");
    const foot = sheet.getByTestId("sources-foot");
    const parts = async () => ({
      credit: (await foot.getByTestId("attribution").boundingBox())!,
      how: (await foot.getByRole("link", { name: "How we calculate" }).boundingBox())!,
    });
    // Measured once the sheet has finished sliding up, or the two boxes come from different frames.
    const settled = () => panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await settled();
    await panel.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    let { credit, how } = await parts();
    expect(Math.round(credit.height), "the credit is one line").toBe(16);
    expect(Math.abs(credit.y + credit.height / 2 - (how.y + how.height / 2)), "one row at 390").toBeLessThan(2);
    await page.keyboard.press("Escape");

    await page.setViewportSize({ width: 320, height: 568 });
    await openFromLink(page);
    await settled();
    const sizes = await panel.evaluate((el) => ({
      scroll: el.scrollHeight,
      client: el.clientHeight,
      overflow: getComputedStyle(document.documentElement).overflow,
    }));
    expect(sizes.scroll, "the sheet scrolls inside").toBeGreaterThan(sizes.client);
    expect(sizes.overflow, "the page behind does not").toBe("hidden");
    await panel.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(foot).toBeInViewport();
    ({ credit, how } = await parts());
    const box = (await panel.boundingBox())!;
    expect(Math.round(credit.height), "the credit is one line").toBe(16);
    expect(Math.round(how.height)).toBe(44);
    expect(how.x + how.width, "nothing runs out of the sheet").toBeLessThanOrEqual(box.x + box.width - 16);
    expect(credit.x + credit.width).toBeLessThanOrEqual(box.x + box.width - 24);
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth), "no sideways scroll").toBe(true);
  });

  for (const theme of ["dark", "light"] as const) {
    test(`axe with the sheet open · ${theme}`, async ({ page }) => {
      await startWithPick(page, theme);
      await page.emulateMedia({ colorScheme: theme });
      await openWallet(page, "example-basket", troubledExample());
      await openFromLink(page);
      await expect(tile(page, "jupiter").getByTestId("source-problem")).toBeVisible();
      await expectNoSeriousA11y(page);
      await page.keyboard.press("Escape");
      await openWallet(page, TEST_WALLET, outOfDateReport());
      await openFromLink(page);
      await expect(sheetOf(page).getByTestId("sources-stale")).toBeVisible();
      await expectNoSeriousA11y(page);
      await page.keyboard.press("Escape");
      await mockMarketLists(page, liveLists());
      await page.goto("/check");
      await expect(page.getByTestId("ask-card")).toBeVisible();
      await openFromLink(page);
      await expectNoSeriousA11y(page);
    });
  }
});
