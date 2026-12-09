/**
 * Start screen and wallet report, phone and desktop. Every /api answer is a route mock with TEST DATA from
 * app-data.ts (built from the recorded example basket), an error body, a dropped connection or a request left open.
 */
import type { Page } from "@playwright/test";
import {
  TEST_WALLET,
  catchCopies,
  copiedText,
  expect,
  expectNoSeriousA11y,
  expectTokenColor,
  resizeTo,
  settled,
  stableLayout,
  test,
  visible,
} from "../fixtures";
import {
  apiError,
  emptyReport,
  exampleReport,
  jupiterSlowReport,
  marketLists,
  nothingQuotedReport,
  partialReport,
  rentAtSolPrice,
  retotal,
  roundTrip,
  shownTotals,
  staleReport,
  statesReport,
  tokenDetail,
  tokenInfo,
  walletReport,
} from "../support/app-data";
import {
  mockCheck,
  mockMarketLists,
  mockToken,
  mockTokenInfo,
  mockWallet,
  mockWalletSequence,
} from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";
import { messyLive } from "../support/messy-data";
import { acrossDesktopLine, framesSince, watchCountedNumbers } from "../support/app-motion";
import { formatUsd, formatUsdWhole, formatUtc, pctRealWhole } from "../../src/lib/format";
import { localWhen } from "../../src/components/app/ui/local-time";
import type { WalletReport } from "../../src/contracts";
import { FRESHNESS_TTL_SEC } from "../../src/contracts/rules";
import { NO_SCRIPT_LINE } from "../../src/components/landing/NoScript";

const pctOf = (r: WalletReport) => `${pctRealWhole(r.totals.pctReal.value!)}%`;
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

/** The gap card's History option (desktop): the history body it keeps from the History card. */
async function showHistory(page: Page) {
  await page
    .getByTestId("gap-switch")
    .getByRole("tab", { name: /^History/ })
    .click();
  await expect(page.getByTestId("gap-card")).toHaveAttribute("data-view", "history");
}

test.describe("addresses that are not wallets", () => {
  test("a token address pasted as a wallet opens Check with that token, quoted at $100, from the field, a link or a token page (test data)", async ({
    page,
    errors,
    isMobile,
  }) => {
    const DELIA = mintOf("DELIA");
    await mockWallet(page, DELIA, apiError.notAWallet);
    await mockToken(page, mintOf("JUP"), apiError.notAWallet);
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await mockMarketLists(page, marketLists());
    await mockCheck(page, (usd: number) => roundTrip(usd));
    const note = page.getByTestId("mint-note");
    const onCheck = async () => {
      await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&usd=100$`));
      await expect(page.getByTestId("round-trip").getByRole("heading", { level: 2 }).first()).toContainText(
        "Put in $100",
      );
      await expect(page.getByTestId("empty-state")).toHaveCount(0);
      // On the redirected visit only: why this is Check, under the title, not announced.
      await expect(note).toHaveText("That’s a token address, so it opened in Check.");
      await expect(note).not.toHaveAttribute("role");
      await expect(note).not.toHaveAttribute("aria-live");
    };
    // Pasted in Check a wallet: Check replaces the wallet URL, so Back returns to the page the sheet was opened over.
    await mockLanding(page);
    await mockWallet(page, "example-messy", messyLive());
    await page.goto("/w");
    const dialog = page.getByRole("dialog", { name: "Check a wallet" });
    await dialog.getByRole("textbox", { name: "Solana address" }).fill(DELIA);
    await dialog.getByRole("button", { name: "Check wallet" }).click();
    await onCheck();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    // A wallet link to it, and a token page under it.
    await page.goto(`/w/${DELIA}`);
    await onCheck();
    await page.goto(`/w/${DELIA}/t/${mintOf("JUP")}`);
    await onCheck();
    await expectNoSeriousA11y(page);
    // The next check takes it away, and an ordinary visit to the same token never shows it.
    if (isMobile) await page.getByRole("button", { name: "Change the amount" }).click();
    await page.getByTestId("review").click();
    await expect(page).toHaveURL(/usd=/);
    await expect(note).toHaveCount(0);
    await page.goto(`/check?mint=${DELIA}`);
    await expect(page.getByTestId("round-trip")).toBeVisible();
    await expect(note).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("the mint note: an accent-tint row as wide as the column, the info icon in accent (test data)", async ({
    page,
  }, info) => {
    const DELIA = mintOf("DELIA");
    await mockWallet(page, DELIA, apiError.notAWallet);
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.goto(`/w/${DELIA}`);
    const note = page.getByTestId("mint-note");
    await expect(note).toBeVisible();
    await expectTokenColor(note, "background-color", "--color-accent-tint");
    await expect(note).toHaveCSS("font-size", "15px");
    await expectTokenColor(note.locator("svg"), "color", "--color-accent");
    expect(await note.locator("svg").getAttribute("width")).toBe("20");
    const n = (await note.boundingBox())!;
    // Phones open on the $100 result, so the column under the note is the round trip's.
    const column = page.getByRole("region", { name: info.project.name.startsWith("mobile") ? "Round trip" : "Amount" });
    const col = (await column.boundingBox())!;
    // Under the title, as wide as the column below it (the left column from 1024 px).
    expect(Math.round(n.width)).toBe(Math.round(col.width));
    expect(n.y + n.height).toBeLessThanOrEqual(col.y);
    if (info.project.name === "desktop") expect(n.width).toBeLessThanOrEqual(440);
  });

  test("another address that is not a wallet (a token account) says so, with Check another wallet (test data)", async ({
    page,
    errors,
  }) => {
    // TEST DATA: the test key answered as a token account.
    const account = TEST_WALLET;
    await mockWallet(page, account, apiError.notAWalletAccount);
    await page.goto(`/w/${account}`);
    const state = page.getByTestId("empty-state");
    await expect(state.getByRole("heading")).toHaveText("That’s not a wallet address");
    await expect(state).toContainText(
      "It’s a Solana address, but not one that holds tokens like a wallet. Check it and paste again.",
    );
    await expect(state.getByRole("button", { name: "Try again" })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`/w/${account}$`));
    await expectNoSeriousA11y(page);
    // Another address is pasted in Check a wallet, over this page.
    await mockWallet(page, "example-basket", exampleReport());
    await mockWallet(page, "example-messy", messyLive());
    await state.getByRole("button", { name: "Check another wallet" }).click();
    const dialog = page.getByRole("dialog", { name: "Check a wallet" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Solana address" })).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`/w/${account}$`));
    expect(errors).toEqual([]);
  });
});

test.describe("wallet page without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("says the landing’s line in the landing’s look, in place of the loading words", async ({ page }) => {
    await page.goto(`/w/${TEST_WALLET}`);
    const line = page.getByTestId("report-noscript");
    await expect(line).toHaveText(NO_SCRIPT_LINE);
    await expect(line).toBeVisible();
    for (const [prop, value] of [
      ["font-size", "15px"],
      ["line-height", "22px"],
      ["font-weight", "400"],
      ["text-align", "center"],
    ])
      await expect(line).toHaveCSS(prop!, value!);
    await expect(page.getByTestId("report-loading-words")).toBeHidden();
  });

  test("shows the header, On screen, the line and the credit; no skeleton cards that never fill", async ({ page }) => {
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      await page.goto(`/w/${TEST_WALLET}`);
      await expect(page.getByTestId("report-noscript")).toBeVisible();
      await expect(page.getByText("On screen", { exact: true }).first()).toBeVisible();
      for (const card of await page.getByTestId("skeleton-card").all()) await expect(card).toBeHidden();
      await expect(page.locator("main .lt-skeleton:visible")).toHaveCount(0);
      const credit = page.locator("main").getByTestId("attribution");
      await expect(credit).toBeVisible();
      await expect(credit).toContainText("Powered by CoinGecko API");
      await expect(credit.getByRole("link", { name: "CoinGecko API" })).toHaveAttribute("href", /coingecko\.com/);
    }
  });
});

test.describe("wallet report", () => {
  test("shows the live totals, % real, the gap and the rows from the payload", async ({ page, errors }, info) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const summary = visible(page, "summary");
    await expect(summary.getByTestId("hero-value")).toContainText(formatUsd(shownTotals(r).ifSoldNow));
    await expect(summary.getByTestId("on-screen-line")).toContainText(
      `On screen ${formatUsd(shownTotals(r).onScreen)}`,
    );
    // The gap is a loss, written with a real minus sign.
    await expect(summary.getByTestId("on-screen-line")).toContainText("−$");
    await expect(
      summary
        .getByRole("img", { name: `${pctOf(r)} real` })
        .locator("visible=true")
        .first(),
    ).toBeVisible();
    await expect(summary).toContainText("Price slips as you sell");
    await expect(summary).toContainText("No buyers right now");
    await expect(summary.getByTestId("fee-line")).toContainText("Network fee, paid separately: under $0.01 per sale.");
    await expect(visible(page, "freshness")).toHaveAttribute("data-state", "live");
    await expect(visible(page, "freshness")).toContainText("Live · updated");
    await expect(page.getByTestId("example-label")).toHaveCount(0);

    const rows = page.getByTestId("holding-row").locator("visible=true");
    if (info.project.name.startsWith("mobile")) {
      // Phones show five rows and a link to the rest.
      await expect(rows).toHaveCount(5);
      await expect(page.getByRole("link", { name: "See all 6" })).toBeVisible();
    } else {
      await expect(rows).toHaveCount(6);
      // One check: the gap card is By token, with no History switch until a second check.
      await expect(page.getByTestId("gap-card")).toHaveAttribute("data-view", "token");
      await expect(page.getByTestId("gap-switch")).toHaveCount(0);
    }
    await expect(rows.first()).toContainText("Ted Crypto");
    await expect(rows.first()).toContainText("No buyers");
    // Three empty accounts; a plain close takes two (the third still holds withheld fees).
    await expect(page.getByTestId("cleanup-card")).toContainText("2 empty accounts");
    await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
      "Powered by CoinGecko API",
    );
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("phone: See all lists every token", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "phone list");
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByRole("link", { name: "See all 6" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}/holdings$`));
    await expect(page.getByTestId("holding-row")).toHaveCount(6);
    await expectNoSeriousA11y(page);
  });

  test("desktop: the table sorts by column and a row opens the token panel", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "desktop table");
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf("DELIA"), tokenDetail(r, "DELIA"));
    await page.goto(`/w/${TEST_WALLET}`);
    const table = page.getByTestId("holdings-table");
    const first = table.getByTestId("holding-row").first();
    const real = table.getByRole("columnheader", { name: "% real" });
    await expect(real).toHaveAttribute("aria-sort", "ascending");
    await expect(first).toContainText("Ted Crypto");
    await real.getByRole("button").click();
    await expect(real).toHaveAttribute("aria-sort", "descending");
    await expect(first).toContainText("Wrapped SOL");
    await table.getByRole("button", { name: "If sold now" }).click();
    await expect(table.getByRole("columnheader", { name: "If sold now" })).toHaveAttribute("aria-sort", "descending");
    await expect(first).toContainText("Delia");

    await table.getByRole("link", { name: "Delia" }).click();
    await expect(page).toHaveURL(new RegExp(`/t/${mintOf("DELIA")}$`));
    const panel = page.getByRole("complementary", { name: "Token" });
    await expect(panel.getByTestId("exit-chart")).toBeVisible();
    await expect(page.getByTestId("holdings-compact")).toBeVisible();
    // The name and the symbol are read as two words, not run together.
    await expect(panel.getByRole("heading", { level: 1 })).toHaveAccessibleName("Delia DELIA");
    await expectNoSeriousA11y(page);
    await panel.getByRole("link", { name: /Close/ }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
  });

  test("the example basket is labelled and dated, with real tokens", async ({ page }) => {
    const r = exampleReport();
    await mockWallet(page, "example-basket", r);
    await page.goto("/w/example-basket");
    // The label's recording time is the visitor's clock, as in the header; UTC is its tooltip.
    const utc = formatUtc(r.example!.recordedAt!);
    const label = page.getByTestId("example-label");
    await expect(label).toContainText(`${r.example!.label.slice(0, -utc.length)}${localWhen(r.example!.recordedAt!)}`);
    await expect(label.locator("time")).toHaveAttribute("title", utc);
    await expect(visible(page, "freshness")).toContainText("Recorded");
    await expect(visible(page, "hero-value")).toContainText(formatUsd(shownTotals(r).ifSoldNow));
    await expectNoSeriousA11y(page);
  });

  test("the live example basket (no recording date) is labelled and keeps a history like any wallet", async ({
    page,
  }) => {
    // Shaped like the engine's live example run: example amounts, live sources, no recordedAt. Test data.
    const r = walletReport();
    r.address = "example-basket";
    r.example = { label: "Real tokens, live quotes, example amounts.", recordedAt: null };
    for (const h of r.holdings) h.amount.source = "example";
    await mockWallet(page, "example-basket", retotal(r));
    await page.goto("/w/example-basket");
    await expect(page.getByTestId("example-label")).toContainText("Real tokens, live quotes, example amounts.");
    await expect(visible(page, "freshness")).toContainText("Live · updated");
    // Like any wallet, one check shows By token only; the history (and its switch) comes with the second.
    await expect(page.getByTestId("gap-card")).toHaveAttribute("data-view", "token");
    await expect(page.getByTestId("gap-switch")).toHaveCount(0);
    await expect(page.getByTestId("gap-toggle")).toHaveCount(0);
    await expect(page.getByTestId("gap-card")).not.toContainText("recorded");
  });

  test("rows out of the total keep their reason, and nothing unknown is shown as 0 (test data)", async ({ page }) => {
    const r = statesReport();
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const out = page.getByTestId("out-of-totals");
    await expect(out.getByRole("heading", { name: "Not in the total" })).toBeVisible();
    const jup = out.getByTestId("out-row").filter({ hasText: "Jupiter" });
    await expect(jup).toContainText("This is not the same as no buyers.");
    await expect(jup).toContainText("Not available");
    await expect(jup).not.toContainText("$0");
    await expect(out).toContainText("2 more token accounts have no price we can read");
    const rows = page.getByTestId("holding-row").locator("visible=true");
    await expect(rows.filter({ hasText: "FORTNITE INFINITE" })).toHaveAttribute("data-status", "lookalike");
    await expect(rows.filter({ hasText: "Ted Crypto" })).toHaveAttribute("data-status", "dead");
    await expect(visible(page, "hero-value")).toContainText(formatUsd(shownTotals(r).ifSoldNow));
    await expectNoSeriousA11y(page);
  });

  test("a slow source shows the banner with the age of the value", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, jupiterSlowReport());
    await page.goto(`/w/${TEST_WALLET}`);
    const banner = page.getByTestId("source-health-banner");
    await expect(banner).toContainText("Sell quotes are slow right now");
    await expect(banner).toContainText("showing the last value from");
    // One way to ask again: the banner's Retry, a 44 px pill; the header has no Refresh while the banner shows.
    const retry = banner.getByRole("button", { name: "Retry" });
    expect(Math.round((await retry.boundingBox())!.height)).toBe(44);
    await expect(visible(page, "freshness")).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh" })).toHaveCount(0);
    // The dot sits on the middle of the words' first line.
    const words = (await banner.locator("p").boundingBox())!;
    const dot = (await banner.locator("p").locator("xpath=preceding-sibling::span[1]").boundingBox())!;
    expect(Math.round(dot.y + dot.height / 2 - words.y)).toBe(10);
    // The line sits in a status region, so a screen reader reads it out when it appears.
    await expect(
      page.locator('[role="status"][data-testid="source-health"]').getByTestId("source-health-banner"),
    ).toBeVisible();
    await expectNoSeriousA11y(page);
  });

  test("the banner's status region is in the page before there is anything to say", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("hero-value").locator("visible=true")).toBeVisible();
    const region = page.locator('[role="status"][data-testid="source-health"]');
    await expect(region).toBeAttached();
    await expect(region).toBeEmpty();
  });

  test("until the server's snapshot has expired the label stays Live with no Refresh, as a press couldn't bring newer quotes", async ({
    page,
  }) => {
    // A 22 s old snapshot whose quotes are just past their 40 s target (served from before on a 429, say): the server
    // would still hand back the same snapshot, so a press couldn't bring newer ones yet.
    const r = walletReport(22);
    r.freshness.jupiter.fetchedAt = new Date(Date.now() - (FRESHNESS_TTL_SEC.jupiter + 5) * 1000).toISOString();
    for (const f of Object.values(r.freshness)) f.state = "recent";
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    const fresh = visible(page, "freshness");
    await expect(fresh).toHaveAttribute("data-state", "live");
    await expect(fresh).toContainText("Live · updated");
    await expect(fresh.getByRole("button", { name: "Refresh" })).toHaveCount(0);
  });

  test("stale numbers say so and Refresh gets new ones", async ({ page }, info) => {
    let calls = 0;
    // The refresh is a new snapshot, so the history gets a second check.
    const second = walletReport(1);
    second.snapshotId = "snap_e2e_wallet_0002";
    for (const h of second.holdings) h.snapshotId = second.snapshotId;
    await page.route(`**/api/wallet/${TEST_WALLET}`, (route) => {
      calls += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(calls === 1 ? staleReport() : second),
      });
    });
    await page.goto(`/w/${TEST_WALLET}`);
    const fresh = visible(page, "freshness");
    await expect(fresh).toHaveAttribute("data-state", "stale");
    await expect(fresh).toContainText("Updated 10 min ago");
    await fresh.getByRole("button", { name: "Refresh" }).click();
    await expect(visible(page, "freshness")).toHaveAttribute("data-state", "live");
    expect(calls).toBe(2);
    if (info.project.name !== "desktop") return;
    // Two checks: the line chart in the card from 1280 px; the strip (1024 to 1279 px) shows the latest values with
    // their change and a spark.
    await showHistory(page);
    const card = page.getByTestId("history-card");
    await expect(page.getByTestId("gap-switch")).toContainText("History · 2 checks");
    await expect(card).not.toContainText("On screen vs if sold now");
    await expect(card.getByTestId("history-chart").locator("svg")).toHaveCount(1);
    await page.setViewportSize({ width: 1024, height: 900 });
    const strip = page.getByTestId("history-strip");
    await expect(strip.getByTestId("history-change")).toHaveText([/ since \d\d:\d\d$/, / since \d\d:\d\d$/]);
    await expect(strip.getByTestId("history-values")).toContainText(formatUsdWhole(second.totals.ifSoldNowUsd.value!));
    await expect(strip.getByTestId("history-spark").locator("svg")).toHaveCount(1);
    await expectNoSeriousA11y(page);
  });

  test("a wallet with no tokens says so and still offers the clean-up (test data)", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, emptyReport());
    await page.goto(`/w/${TEST_WALLET}`);
    const state = page.getByTestId("empty-state");
    await expect(state.getByRole("heading")).toHaveText("No tokens to price here");
    await expect(state).toContainText(
      "This address holds no tokens we can price. It may be new, emptied, or mistyped.",
    );
    await expect(state.getByRole("button", { name: "Check another wallet" })).toHaveAttribute(
      "aria-haspopup",
      "dialog",
    );
    await expect(page.getByTestId("cleanup-card")).toBeVisible();
    await expect(page.getByTestId("hero-value")).toHaveCount(0);
    await expectNoSeriousA11y(page);
  });

  test("an empty wallet has no status or Refresh, and offers the example and Check (test data)", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, emptyReport());
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(`/w/${TEST_WALLET}`);
      const state = page.getByTestId("empty-state");
      await expect(state.getByRole("heading")).toHaveText("No tokens to price here");
      await expect(page.getByTestId("freshness")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Refresh" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /^Share/ })).toHaveCount(0);
      const actions = state.getByTestId("empty-wallet-actions");
      const example = actions.getByRole("link", { name: "Try the example basket" });
      const check = actions.getByRole("link", { name: "Check a token instead" });
      const another = actions.getByRole("button", { name: "Check another wallet" });
      await expect(example).toHaveAttribute("href", "/w/example-basket");
      await expect(check).toHaveAttribute("href", "/check");
      await expect(another).toHaveAttribute("aria-haspopup", "dialog");
      const [e, c, a, card] = await Promise.all([
        example.boundingBox(),
        check.boundingBox(),
        another.boundingBox(),
        state.boundingBox(),
      ]);
      expect(e!.height, `${width} px: 44 px buttons`).toBeGreaterThanOrEqual(44);
      expect(c!.height).toBeGreaterThanOrEqual(44);
      if (width === 1440) {
        expect(Math.round(e!.y), "a row from 1024 px").toBe(Math.round(c!.y));
        expect(c!.x - (e!.x + e!.width), "8 px apart").toBeCloseTo(8, 0);
      } else {
        expect(c!.y - (e!.y + e!.height), "a stack below 1024 px, 8 px apart").toBeCloseTo(8, 0);
        expect(Math.round(e!.width), "full width inside the card's padding").toBe(Math.round(card!.width - 48));
      }
      expect(a!.y, "Check another wallet after the buttons").toBeGreaterThan(c!.y + c!.height);
      expect(a!.height, "Check another wallet: 44 px to tap").toBeGreaterThanOrEqual(44);
      const wrap = await another.evaluate((el) => el.parentElement!.getBoundingClientRect().height);
      expect(wrap, "its row is 44 px tall").toBeGreaterThanOrEqual(44);
      await expectNoSeriousA11y(page);
    }
  });

  const failures: [string, unknown, RegExp, boolean][] = [
    ["busy (429)", apiError.rateLimited, /Busy right now.*Try again in 30 seconds/s, true],
    [
      "a source down (503)",
      apiError.jupiterDown,
      /Sell quotes are down right now.*This is not the same as no buyers/s,
      true,
    ],
    ["offline", "network", /You seem to be offline/, true],
    ["our side failed (500)", apiError.internal, /Something went wrong/, true],
  ];
  for (const [name, reply, words, retry] of failures) {
    test(`a failed load reads as its own state: ${name}`, async ({ page, errors }) => {
      await mockWallet(page, TEST_WALLET, reply);
      await page.goto(`/w/${TEST_WALLET}`);
      const state = page.getByTestId("empty-state");
      await expect(state).toContainText(words);
      await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(retry ? 1 : 0);
      if (retry) {
        // The standard 44 px secondary pill with a 15 px label, like the other buttons.
        const again = page.getByRole("button", { name: "Try again" });
        expect(Math.round((await again.boundingBox())!.height)).toBe(44);
        await expect(again).toHaveCSS("font-size", "15px");
      }
      await expect(page.getByTestId("hero-value")).toHaveCount(0);
      await expect(page.getByText("No buyers", { exact: true })).toHaveCount(0);
      await expectNoSeriousA11y(page);
      expect(errors).toEqual([]);
    });
  }

  // Each in the neutral tone: the icon in fg-2 on the surface-3 circle, and no Try again (asking again changes nothing).
  const states: [string, unknown, string, string, "info" | "warning", boolean][] = [
    [
      "too many accounts (422)",
      apiError.tooManyAccounts,
      "Too big to read here",
      "This wallet has 2,803 token accounts, and Lowtide reads up to 500 on the public Solana RPC. It’s a size limit, not an outage.",
      "info",
      true,
    ],
    [
      "no CoinGecko key (local run)",
      apiError.keyMissing,
      "No CoinGecko API key",
      // The setup steps (.env.local, the README) show only in a dev build; this is the production build.
      "This site has no CoinGecko API key set up right now, so prices can’t load. Please check back later.",
      "info",
      false,
    ],
    [
      "a CoinGecko key turned down (local run)",
      apiError.keyRejected,
      "CoinGecko didn’t accept the key",
      "CoinGecko didn’t accept this site’s API key, so prices can’t load. Please check back later.",
      "warning",
      false,
    ],
  ];
  for (const [name, reply, title, body, icon, another] of states) {
    test(`a wallet that cannot be read says why: ${name}`, async ({ page, errors }) => {
      await mockWallet(page, TEST_WALLET, reply);
      await page.goto(`/w/${TEST_WALLET}`);
      const state = page.getByTestId("empty-state");
      await expect(state.getByRole("heading")).toHaveText(title);
      await expect(state).toContainText(body);
      await expect(state.getByRole("button", { name: "Try again" })).toHaveCount(0);
      await expect(state.getByRole("button", { name: "Check another wallet" })).toHaveCount(another ? 1 : 0);
      const circle = state.locator("span").first();
      await expectTokenColor(circle, "background-color", "--color-surface-3");
      await expectTokenColor(circle, "color", "--color-fg-2");
      const iconPath = await state.locator("svg path").first().getAttribute("d");
      expect(iconPath).toBe(icon === "info" ? "M12 11v5M12 8v.1" : "M12 4 3 19h18z");
      await expect(page.getByTestId("hero-value")).toHaveCount(0);
      await expectNoSeriousA11y(page);
      expect(errors).toEqual([]);
    });
  }

  test("Try again after a failure loads the report", async ({ page }) => {
    let calls = 0;
    await page.route(`**/api/wallet/${TEST_WALLET}`, (route) => {
      calls += 1;
      const r = calls === 1 ? apiError.rateLimited : { status: 200, body: walletReport() };
      return route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
    });
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(visible(page, "hero-value")).toBeVisible();
  });

  test("the page asks for the report once: the HTML sends the request, the app uses that answer", async ({
    page,
    errors,
  }) => {
    const urls = await mockWalletSequence(page, TEST_WALLET, [walletReport()], 200);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "hero-value")).toBeVisible();
    // The app takes the early answer once (a reload of the data, Try again or refresh, asks again): once it has, and
    // the network is quiet, every request the page made is in.
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __ltEarly?: unknown }).__ltEarly))
      .toBeUndefined();
    await page.waitForLoadState("networkidle");
    expect(urls.map((u) => new URL(u).pathname)).toEqual([`/api/wallet/${TEST_WALLET}`]);
    expect(errors).toEqual([]);
  });

  test("a short busy wait is tried again by itself", async ({ page }) => {
    await mockWalletSequence(page, TEST_WALLET, [apiError.pollBusy, walletReport()]);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("empty-state")).toContainText("Too many checks at once. Trying again in 1 second.");
    await expect(visible(page, "hero-value")).toBeVisible();
  });

  test("while loading, the skeleton holds the shape and says so, in the server HTML too", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, "hang");
    const res = await page.goto(`/w/${TEST_WALLET}`);
    expect(await res!.text()).toContain("Getting prices and live sell quotes for each token in this wallet");
    await expect(page.getByTestId("report-loading")).toBeVisible();
    await expect(page.getByTestId("report-loading")).toHaveAttribute("aria-busy", "true");
    await expect(page.getByTestId("report-loading-words")).toHaveText(
      "Getting prices and live sell quotes for each token in this wallet",
    );
    await expect(page.getByTestId("report-loading-words")).toBeVisible();
    // The no-JavaScript line is in the server HTML, never drawn with JavaScript on.
    await expect(page.getByText(NO_SCRIPT_LINE)).toHaveCount(0);
    await expect(page.getByTestId("hero-value")).toHaveCount(0);
    await expectNoSeriousA11y(page);
  });

  test("a partial report shows the quoted rows, Checking for the rest, then fills in from the same snapshot (test data)", async ({
    page,
    errors,
  }, info) => {
    const partial = partialReport(2);
    const full = walletReport();
    full.snapshotId = partial.snapshotId;
    const urls = await mockWalletSequence(page, TEST_WALLET, [partial, full], 300);
    // The poll's answer waits until the partial report has been checked, however slow the browser is.
    let fillIn!: () => void;
    const held = new Promise<void>((r) => (fillIn = r));
    await page.route(/\/api\/wallet\/[^/?]+\?snapshot=/, async (route) => {
      await held;
      await route.fallback();
    });
    await page.goto(`/w/${TEST_WALLET}`);
    const progress = visible(page, "progress");
    await expect(progress).toContainText("Checking sell quotes · 2 of 6");
    await expect(progress).toContainText("Checking sell quotes, 2 of 6");
    const rows = page.getByTestId("holding-row").locator("visible=true");
    const checking = rows.and(page.locator('[data-status="pending"]'));
    await expect(checking).toHaveCount(info.project.name.startsWith("mobile") ? 3 : 4);
    await expect(checking.first()).toContainText("Checking");
    await expect(checking.first()).toContainText("Getting a sell quote");
    // The words live on the rows they are about: no note under the hero that would jump away.
    await expect(page.getByTestId("partial-note")).toHaveCount(0);
    await expect(visible(page, "on-screen-line")).toContainText(" so far");
    // The two loss lines can still grow: a dash each, never a figure that looks final.
    const legend = visible(page, "summary").locator("dl");
    await expect(legend.getByTestId("breakdown-pending")).toHaveCount(2);
    await expect(legend).not.toContainText("$");
    await expect(visible(page, "gap-card").locator('[data-kind="checking"]').first()).toContainText(
      "At screen price for now",
    );
    if (!info.project.name.startsWith("mobile")) {
      // One Checking pill, drawn as in Holdings (with its dot), ending on the gap card's % column.
      const gap = visible(page, "gap-card");
      const pill = gap.locator('[data-kind="checking"]').first().getByText("Checking", { exact: true });
      await expect(pill.locator("span[aria-hidden]")).toHaveCount(1);
      const shareEdge = (await gap
        .locator('[data-kind]:not([data-kind="checking"]) [data-testid="gap-share"]')
        .first()
        .boundingBox())!;
      const p = (await pill.boundingBox())!;
      expect(Math.round(p.x + p.width)).toBe(Math.round(shareEdge.x + shareEdge.width));
    }
    // A partial % real is not shared, and rows still checking are not "not in the total".
    await expect(page.getByRole("button", { name: /^Share/ })).toHaveCount(0);
    await expect(page.getByTestId("out-of-totals")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    // The poll asks for the same snapshot, and the full report replaces the partial one.
    fillIn();
    await expect(page.getByTestId("progress")).toHaveCount(0);
    await expect(checking).toHaveCount(0);
    await expect(visible(page, "hero-value")).toContainText(formatUsd(shownTotals(full).ifSoldNow));
    await expect(visible(page, "freshness")).toContainText("Live · updated");
    await expect(legend.getByTestId("breakdown-pending")).toHaveCount(0);
    expect(urls.length).toBe(2);
    expect(urls[1]).toContain(`?snapshot=${partial.snapshotId}`);
    await expect(
      page
        .getByRole("button", { name: /^Share/ })
        .locator("visible=true")
        .first(),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("with no quote in yet, the hero shows the screen value under On screen, never Not available or a made-up 0 (test data)", async ({
    page,
  }, info) => {
    const none = nothingQuotedReport();
    await mockWalletSequence(page, TEST_WALLET, [none, "hang"]);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "progress")).toContainText("Checking sell quotes · 0 of 6");
    // Each row's screen value to the cent, then added up, as the summary adds them.
    const screen =
      none.holdings
        .filter((h) => h.status === "checking")
        .reduce((a, h) => a + Math.round(h.onScreenUsd.value! * 100), 0) / 100;
    await expect(visible(page, "hero-value").locator("[aria-hidden]")).toHaveText(formatUsd(screen));
    await expect(page.locator("#sold-now").locator("visible=true")).toHaveAccessibleName("On screen");
    await expect(page.getByTestId("hero-pending")).toHaveCount(0);
    await expect(visible(page, "summary").getByTestId("on-screen-line")).toBeHidden();
    await expect(visible(page, "summary")).not.toContainText("Not available");
    await expect(
      visible(page, "summary").getByRole("img", { name: "% real: still checking" }).locator("visible=true"),
    ).toHaveText("–");
    if (info.project.name.startsWith("mobile"))
      await expect(visible(page, "score-row")).toContainText("Checkingsell quotes on the way");
    else await expect(visible(page, "summary")).toContainText("% real so far");
    await expectNoSeriousA11y(page);
  });

  test("polls that keep failing stop, keep the rows quoted so far and offer Try again (test data)", async ({
    page,
  }) => {
    const partial = partialReport(2);
    const full = walletReport();
    full.snapshotId = partial.snapshotId;
    const urls = await mockWalletSequence(page, TEST_WALLET, [
      partial,
      apiError.pollBusy,
      apiError.pollBusy,
      apiError.pollBusy,
      apiError.pollBusy,
      full,
    ]);
    await page.goto(`/w/${TEST_WALLET}`);
    const stopped = page.getByTestId("refresh-error");
    await expect(stopped).toContainText("Sell quotes stopped coming in", { timeout: 15_000 });
    await expect(stopped).toContainText("Showing the tokens checked so far.");
    await expect(
      page.getByTestId("holding-row").locator("visible=true").and(page.locator('[data-status="pending"]')).first(),
    ).toBeVisible();
    await stopped.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("refresh-error")).toHaveCount(0);
    await expect(visible(page, "hero-value")).toContainText(formatUsd(shownTotals(full).ifSoldNow));
    // Try again picks up the same snapshot.
    expect(urls.at(-1)).toContain(`?snapshot=${partial.snapshotId}`);
  });

  const asDust = (r: WalletReport, symbol: string) =>
    Object.assign(
      r.holdings.find((h) => h.token.symbol === symbol)!,
      {
        quote: { kind: "not_quoted", reason: "dust" },
        status: "not_checked",
        sellNowUsd: { value: null, reason: "not_requested", source: "jupiter" },
        lostUsd: { value: null, reason: "not_requested" },
        pctReal: { value: null, reason: "not_requested" },
        exitDoor: { kind: "unknown", reason: "not_requested" },
        crossCheck: { kind: "not_checked", reason: "not_requested" },
        feesInQuote: null,
        inTotals: false,
        notInTotalsReason: "not_quoted",
      },
    );

  test("rows we chose not to quote are listed apart with the reason (test data)", async ({ page }) => {
    const r = walletReport();
    asDust(r, "Bonk");
    await mockWallet(page, TEST_WALLET, retotal(r));
    await page.goto(`/w/${TEST_WALLET}`);
    const row = page.getByTestId("out-of-totals").getByTestId("out-row").filter({ hasText: "Bonk" });
    await expect(row).toContainText("Worth under $0.01 on screen, so we did not ask for a quote.");
    await expect(row).toContainText("Not checked");
  });

  test("many dust rows fold into one line that opens on request (test data)", async ({ page }) => {
    const r = walletReport();
    for (const s of ["Bonk", "SOL", "JUP"]) asDust(r, s);
    await mockWallet(page, TEST_WALLET, retotal(r));
    await page.goto(`/w/${TEST_WALLET}`);
    const group = page.getByTestId("dust-group");
    const toggle = group.getByRole("button", { name: /3\stokens worth under \$0\.01 each/ });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("dust-row")).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByTestId("dust-row")).toHaveCount(3);
    await expectNoSeriousA11y(page);
  });

  test("If sold now and % real count up once: not again on a resize across 1024 px, nor on the way back from a token", async ({
    page,
  }) => {
    const r = walletReport();
    const sold = formatUsd(shownTotals(r).ifSoldNow);
    const pct = String(pctRealWhole(r.totals.pctReal.value!));
    await watchCountedNumbers(page);
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf("DELIA"), tokenDetail(r, "DELIA"));
    await page.goto(`/w/${TEST_WALLET}`);
    const summary = visible(page, "summary");
    await expect(summary.getByTestId("hero-value").locator("[aria-hidden]").first()).toHaveText(sold);
    await expect(
      summary
        .getByRole("img", { name: `${pct}% real` })
        .locator("visible=true")
        .first(),
    ).toHaveText(pct);
    const first = await framesSince(page, "summary");
    // The first time, it counts up from below.
    expect(first.hero.length).toBeGreaterThan(1);

    const size = page.viewportSize()!;
    for (const width of [acrossDesktopLine(size.width), size.width]) {
      // The layout swaps and the summary is mounted again; a count from below would draw as the new layout comes in.
      await resizeTo(page, width, size.height);
      expect(await framesSince(page, "summary"), `after a resize to ${width} px`).toEqual({
        hero: [sold],
        gauge: [pct],
      });
    }
    // A full-page screenshot (the page grows to its whole height, then back).
    await page.screenshot({ fullPage: true });
    await stableLayout(page);
    expect(await framesSince(page, "summary"), "after a full-page screenshot").toEqual({ hero: [sold], gauge: [pct] });

    // To a token and back: the report is shown again with the same numbers, so nothing moves.
    await page.getByRole("link", { name: "Delia" }).locator("visible=true").first().click();
    await expect(page).toHaveURL(new RegExp(`/t/${mintOf("DELIA")}$`));
    const token = tokenDetail(r, "DELIA");
    await expect(page.getByTestId("token-hero").getByTestId("hero-value").locator("[aria-hidden]")).toHaveText(
      formatUsd(token.holding.sellNowUsd.value!),
    );
    await framesSince(page); // the token's own count-up
    await page.goBack();
    await expect(visible(page, "summary").getByTestId("hero-value").locator("[aria-hidden]").first()).toHaveText(sold);
    await settled(page);
    const back = await framesSince(page, "summary");
    expect(back.hero, "If sold now, shown again").toEqual([sold]);
    expect(back.gauge, "% real, shown again").toEqual([pct]);
  });

  test("with reduced motion the numbers appear at once", async ({ page }) => {
    const r = walletReport();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await watchCountedNumbers(page);
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "summary").getByTestId("hero-value")).toBeVisible();
    await settled(page);
    expect(await framesSince(page, "summary")).toEqual({
      hero: [formatUsd(shownTotals(r).ifSoldNow)],
      gauge: [String(pctRealWhole(r.totals.pctReal.value!))],
    });
  });

  test("the share sheet shows the percentage only, square or wide", async ({ page }) => {
    const r = walletReport();
    // A report with no leak to name (share/card.spec.ts covers the leak and its switch).
    r.share = { ...r.share!, leak: null };
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await page
      .getByRole("button", { name: `Share ${pctOf(r)}` })
      .locator("visible=true")
      .first()
      .click();
    const sheet = page.getByRole("dialog", { name: `Share ${pctOf(r)}` });
    await expect(sheet).toContainText("Only the percentage is shared. No amounts, no address.");
    const card = sheet.getByTestId("share-card");
    await expect(card).toContainText(pctOf(r));
    await expect(card).not.toContainText("$");
    await expect(sheet).not.toContainText(TEST_WALLET);
    await expect(sheet).not.toContainText(TEST_WALLET.slice(0, 4) + "…");
    await expect(sheet.getByTestId("share-text")).toContainText(`My wallet is ${pctOf(r)} real.`);
    await expect(sheet.getByRole("radio", { name: "Square" })).toBeChecked();
    await sheet.getByRole("radio", { name: "Wide" }).click();
    await expect(sheet.getByRole("radio", { name: "Wide" })).toBeChecked();
    await expectNoSeriousA11y(page);
    // The copied text links the share page for the server's percentage, nothing else.
    await catchCopies(page);
    await sheet.getByRole("button", { name: "Copy text" }).click();
    await expect(sheet).toContainText("Copied.");
    const copied = await copiedText(page);
    expect(copied).toMatch(
      new RegExp(
        `^My wallet is ${r.share!.pctReal}% real\\. Check yours on Lowtide\\. https?://[^/]+/s/${r.share!.pctReal}$`,
      ),
    );
    // Where the browser has no share menu (desktop here), the first button copies the link alone: a different job.
    if (!test.info().project.use.isMobile) {
      // A link icon, not the share (upload) arrow: this button copies, it does not open a share menu.
      await expect(sheet.getByRole("button", { name: "Copy link" }).locator("svg")).toHaveAttribute(
        "data-icon",
        "link",
      );
      await sheet.getByRole("button", { name: "Copy link" }).click();
      await expect(sheet).toContainText("Link copied.");
      expect(await copiedText(page)).toMatch(new RegExp(`^https?://[^/]+/s/${r.share!.pctReal}$`));
      await expect(sheet.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
    }
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test("Share follows the server: the sheet shows its payload, and no payload means no Share (test data)", async ({
    page,
  }) => {
    const r = walletReport();
    // The share payload's % real (the report's, rounded down) is what the button and the card show; no leak line here.
    r.share = { ...r.share!, leak: null };
    const pct = r.share.pctReal;
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await page
      .getByRole("button", { name: `Share ${pct}%` })
      .locator("visible=true")
      .first()
      .click();
    await expect(page.getByRole("dialog", { name: `Share ${pct}%` }).getByTestId("share-card")).toContainText(
      String(pct),
    );
    await page.keyboard.press("Escape");
    // A report still filling in has no share payload yet.
    const none = partialReport(2);
    expect(none.share).toBeNull();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockWallet(page, TEST_WALLET, none);
    await page.reload();
    await expect(visible(page, "hero-value")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Share/ })).toHaveCount(0);
  });

  test("the network fee and the rent back in dollars at SOL’s price; in SOL when that price is not known (test data)", async ({
    page,
  }) => {
    const r = walletReport();
    // TEST DATA: the fixture's rent at a made-up SOL price of $200; a network fee of $0.034 a sale.
    const c = rentAtSolPrice(r, 200).cleanup as Extract<typeof r.cleanup, { emptyAccounts: number }>;
    r.totals.fees.networkFeePerSaleUsd = {
      value: 0.034,
      source: "lowtide",
      from: ["solana_rpc", "coingecko"],
      at: r.snapshotAt,
    };
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "fee-line")).toContainText("Network fee, paid separately: about $0.03 per sale.");
    const money = `$${((Number(c.closableLamports) / 1e9) * 200).toFixed(2)}`;
    // The card and its sheet count what a plain close can close (the account holding fees is left out).
    await expect(page.getByTestId("cleanup-card")).toContainText(`About ${money} back`);
    await page.getByTestId("cleanup-card").click();
    await expect(page.getByTestId("cleanup-back")).toHaveText(`Close 2 empty accounts · about ${money} back`);
    await page.keyboard.press("Escape");
    // No SOL price: the SOL words, as before.
    const sol = walletReport();
    sol.totals.fees.networkFeePerSaleUsd = { value: null, reason: "no_price", source: "coingecko" };
    sol.totals.fees.networkFeeUsd = { value: null, reason: "no_price", source: "coingecko" };
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockWallet(page, TEST_WALLET, sol);
    await page.reload();
    await expect(visible(page, "fee-line")).toContainText("Network fee, paid separately: about 0.000005 SOL per sale.");
    await expect(page.getByTestId("cleanup-card")).toContainText("SOL back");
  });

  test("the clean-up sheet shows the empty accounts and never asks to sign", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByTestId("cleanup-card").click();
    const sheet = page.getByRole("dialog", { name: "Clean up" });
    await expect(sheet).toContainText("A small extra, not a payout.");
    // Each account with its own rent; the Token-2022 account that still holds withheld fees is left out of the close.
    const card = sheet.getByTestId("light-cleanup");
    await expect(card.getByRole("heading")).toHaveText("Empty accounts");
    await expect(card).toContainText("Close 2 empty accounts · about 0.004078 SOL back");
    await expect(sheet.getByTestId("withheld-note")).toContainText("1 account is left out");
    // The rents grouped are the fold's first line, not on the card.
    await expect(card.getByTestId("rent-groups")).toHaveCount(0);
    const list = sheet.getByTestId("cleanup-accounts");
    // The card closes 2 of the 3, so the fold says "all" to show the 2 are part of the 3.
    await expect(list.locator("summary")).toHaveText("See all 3 empty accounts");
    await list.locator("summary").click();
    // One line for the rents (the two closable accounts hold the same); the rows keep their exact amounts.
    await expect(list.getByTestId("rent-groups")).toHaveText("Each holds 0.0020 SOL.");
    expect(await list.evaluate((d) => d.querySelector("summary + *")?.getAttribute("data-testid"))).toBe("rent-groups");
    await expect(list.getByTestId("cleanup-account")).toHaveCount(3);
    await expect(list.getByTestId("cleanup-account").first()).toContainText("0.0021576 SOL");
    await expect(list.getByTestId("cleanup-account").first()).toContainText("Holds fees, left out");
    await expect(list.getByTestId("cleanup-account").nth(1)).toContainText("JUP");
    // Nothing to burn, connect or sign here.
    await expect(sheet.getByTestId("cleanup-sign-note")).toHaveText(
      "Closing accounts takes a signature in your wallet app. Lowtide shows this only and never asks you to sign.",
    );
    await expect(sheet.getByRole("switch")).toHaveCount(0);
    await expect(sheet.getByRole("button", { name: /Connect|Review clean-up/ })).toHaveCount(0);
    for (const gone of ["Deep clean-up", "burns", "Connect to clean up", "Light clean-up"])
      await expect(sheet).not.toContainText(gone);
    // A plain card: no accent border.
    expect(await card.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
    await expectNoSeriousA11y(page);
  });

  test("the empty accounts' rent line is one line: a range when the rents differ (test data)", async ({ page }) => {
    const r = walletReport();
    // Many closable accounts with different rents: still one line, the smallest and the largest.
    const c = r.cleanup!;
    if (!("accounts" in c) || !c.accounts) throw new Error("the test wallet lists its empty accounts");
    const base = c.accounts[1]!;
    const safe = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const many = Array.from({ length: 30 }, (_, i) => ({
      ...base,
      account: `${base.account.slice(0, -2)}${safe[i % 24]}${safe[Math.floor(i / 24)]}`,
      lamports: String(1_461_600 + i * 20_000),
    }));
    const rent = many.reduce((s, a) => s + BigInt(a.lamports), 0n).toString();
    r.cleanup = {
      ...c,
      emptyAccounts: many.length,
      accounts: many,
      reclaimableLamports: rent,
      closableAccounts: many.length,
      closableLamports: rent,
    };
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByTestId("cleanup-card").click();
    const list = page.getByRole("dialog", { name: "Clean up" }).getByTestId("cleanup-accounts");
    await list.locator("summary").click();
    const line = list.getByTestId("rent-groups");
    await expect(line).toHaveText("Each holds 0.0015 to 0.0020 SOL.");
    const lines = await line.evaluate((el) => {
      const cs = getComputedStyle(el);
      const inner = el.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      return Math.round(inner / parseFloat(cs.lineHeight));
    });
    expect(lines).toBe(1);
    // The rows keep their exact amounts.
    await expect(list.getByTestId("cleanup-account").first()).toContainText("0.0014616 SOL");
    await expect(list.getByTestId("cleanup-account").last()).toContainText("0.0020416 SOL");
  });

  test("phone: the wallet menu says the wallet is read-only", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "phone chip");
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByTestId("wallet-chip").click();
    const menu = page.getByRole("dialog");
    await expect(menu).toContainText("Read-only");
    await expectNoSeriousA11y(page);
  });
});
