/**
 * Check before you buy: pick a token (or paste one: its token info comes first), the amount, the round trip "if the
 * price stays the same". Watch has its own specs (e2e/watch/).
 * Every /api answer is a route mock with TEST DATA from app-data.ts. The round trip is synthetic test data.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, expectTokenColor, test } from "../fixtures";
import {
  apiError,
  exampleReport,
  marketLists,
  roundTrip,
  roundTripFailed,
  roundTripUsdc,
  tokenInfo,
  tokenInfoUsdc,
  walletReport,
} from "../support/app-data";
import { mockCheck, mockMarketLists, mockTokenInfo, mockWallet } from "../support/app-mock";
import { formatPrice, formatUsd, formatUsdCompact } from "../../src/lib/format";

/** The design's words, exactly. */
import { ADDRESS_INVALID as NOT_AN_ADDRESS, TOKEN_NAME_TYPED } from "../../src/components/app/ui/address-field";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
const nav = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).locator("visible=true").first();

/** Open the wallet first: Check and Watch use the wallet in view (kept in this tab only). */
async function walletInView(page: Page) {
  await mockWallet(page, TEST_WALLET, walletReport());
  await page.goto(`/w/${TEST_WALLET}`);
  await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
}

test.describe("check before you buy", () => {
  test("no token yet: the ask card, and a pasted address is checked before use, then quoted at $100", async ({
    page,
    errors,
    isMobile,
  }) => {
    await mockMarketLists(page, marketLists());
    const asked = await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.goto("/check");
    const ask = page.getByTestId("ask-card");
    await expect(ask.getByRole("heading", { name: "Pick a token to check" })).toBeVisible();
    // In the card's head from 1024 px, under the field below that; CSS shows one.
    await expect(
      page.getByText("Quotes only. Nothing is bought or signed here.").locator("visible=true"),
    ).toBeVisible();
    const field = ask.getByRole("textbox", { name: "Token address" });
    const check = ask.getByRole("button", { name: "Check", exact: true });
    const help = ask.getByTestId("mint-help");
    // Empty: the hint, and Check is there to tap (secondary).
    await expect(help).toHaveText("Paste the token’s address on Solana, then press Enter or Check.");
    await expect(check).toBeEnabled();
    await expect(check).toHaveAttribute("data-state", "secondary");
    await field.fill("not-a-token");
    await expect(check).toHaveAttribute("data-state", "primary");
    // Leaving the field says nothing; only Check or Enter does.
    await field.blur();
    await expect(field).toHaveAttribute("aria-invalid", "false");
    await expect(help).not.toContainText("isn’t");
    // A short word reads as a token's name: say to paste the address, and where to find it.
    await field.press("Enter");
    await expect(help).toHaveText(TOKEN_NAME_TYPED);
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveAttribute("aria-describedby", "ask-mint-error");
    await expectNoSeriousA11y(page);
    // Editing clears it; Check brings it back.
    await field.press("x");
    await expect(help).not.toContainText("isn’t");
    await expect(field).toHaveAttribute("aria-invalid", "false");
    await check.click();
    await expect(help).toHaveText(TOKEN_NAME_TYPED);
    await expect(page).toHaveURL(/\/check$/);
    // Something address-like that is not one gets the address rule, the same words as every address field.
    await field.fill("this text is far too long to be a token name at all");
    await check.click();
    await expect(help).toHaveText(NOT_AN_ADDRESS);

    // A real address is checked: the ask card says so until the token info is here, then the page shows it.
    const info = tokenInfo("DELIA");
    const calls = await mockTokenInfo(page, DELIA, info, 1500);
    await field.fill(DELIA);
    await expect(help).not.toContainText("isn’t");
    await check.click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&usd=100$`));
    const busy = ask.getByRole("button", { name: "Checking…" });
    await expect(busy).toBeVisible();
    await expect(busy).toHaveAttribute("aria-disabled", "true");
    await expect(ask.getByTestId("mint-checking")).toBeVisible();
    await expect(field).toHaveValue(`${DELIA.slice(0, 6)}…${DELIA.slice(-6)}`);
    // Not at hand before the check (no wallet in view, never looked up): no preview row.
    await expect(ask.getByTestId("mint-found")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    await expect(ask).toBeHidden();
    // Once the token is known it is quoted at $100 at once; phones show that result, with the token a step back.
    await expect.poll(() => asked).toEqual([`/api/check?mint=${DELIA}&usd=100`]);
    if (isMobile) await page.getByRole("button", { name: "Change the amount" }).click();
    const card = page.getByTestId("token-info");
    await expect(card).toBeVisible();
    await expect(page.getByTestId("token-card")).toContainText(info.token.name);
    await expect(page.getByTestId("token-card")).toContainText(
      `${info.token.symbol} · ${formatPrice(info.price.usd.value!)}`,
    );
    await expect(card).toContainText(`Pools${info.pools.count.value}`);
    await expect(card).toContainText(`Liquidity${formatUsdCompact(info.pools.totalReserveUsd.value!)}`);
    await expect(card).toContainText(`24h volume${formatUsdCompact(info.pools.volume24hUsd.value!)}`);
    await card.getByTestId("top-pools").locator("summary").click();
    await expect(card.getByTestId("top-pools")).toContainText(info.pools.top[0]!.name);
    // A pool's reserve counts both tokens, so the top pool can be bigger than the token's liquidity: the card says so.
    await expect(card.getByTestId("pool-size-note")).toContainText("counts both of its tokens");
    // What stands out is the verdict's now, not a list inside About this token.
    await expect(card.getByTestId("token-info-reasons")).toHaveCount(0);
    await expect(page.getByTestId("check-verdict").locator("visible=true")).toContainText("Nothing stands out");
    await expect(card.getByTestId("attribution")).toContainText("Powered by CoinGecko API");
    await expect(page.getByTestId("review")).toBeEnabled();
    expect(calls()).toBe(1);
    await expectNoSeriousA11y(page);

    // Looked up once in this tab, the same token is at hand: "Found" with its name and price, and no new check.
    await page.getByTestId("token-card").click();
    const sheet = page.getByRole("dialog", { name: "Pick a token" });
    await sheet.getByRole("textbox", { name: "Token address" }).fill(DELIA);
    const found = sheet.getByTestId("mint-found");
    await expect(found).toContainText(`${info.token.name} · ${info.token.symbol}`);
    await expect(found).toContainText(`Price ${formatPrice(info.price.usd.value!)} · CoinGecko`);
    await expect(found).toContainText("Found");
    await sheet.getByRole("textbox", { name: "Token address" }).press("Enter");
    await expect(sheet).toBeHidden();
    expect(calls()).toBe(1);
    expect(errors).toEqual([]);
  });

  test("a held token is at hand: Found, then Checking with its row until the token info is here", async ({
    page,
    isMobile,
  }) => {
    await mockMarketLists(page, marketLists());
    await mockCheck(page, (usd: number) => roundTrip(usd));
    await walletInView(page);
    await nav(page, "Check").click();
    const sheet = page.getByTestId("ask-card");
    const field = sheet.getByRole("textbox", { name: "Token address" });
    const held = walletReport().holdings.find((h) => h.token.mint === DELIA)!;
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"), 1500);
    await field.fill(DELIA);
    const found = sheet.getByTestId("mint-found");
    await expect(found).toContainText(`${held.token.name} · ${held.token.symbol}`);
    await expect(found).toContainText(`Price ${formatPrice(held.priceUsd.value!)} · CoinGecko`);
    await expect(found).toContainText("Found");
    await expectNoSeriousA11y(page);
    await field.press("Enter");
    await expect(sheet.getByRole("button", { name: "Checking…" })).toBeVisible();
    await expect(found).toBeVisible();
    await expect(found).not.toContainText("Found");
    await expect(sheet).toBeHidden();
    if (isMobile) await page.getByRole("button", { name: "Change the amount" }).click();
    await expect(page.getByTestId("token-info")).toBeVisible();
  });

  test("token info that fails says why and offers another token, with no amount step", async ({ page }) => {
    const cases: [string, unknown, RegExp][] = [
      ["404", apiError.notAToken, /That’s not a token address/],
      ["400", apiError.badAddress, /That isn’t a Solana address/],
      ["429", apiError.rateLimited, /Busy right now/],
      ["503", apiError.coingeckoDown, /Prices are down right now.*This is not the same as no buyers/s],
    ];
    for (const [, payload, words] of cases) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await mockTokenInfo(page, DELIA, payload);
      await page.goto(`/check?mint=${DELIA}`);
      await expect(page.getByTestId("empty-state")).toContainText(words);
      await expect(page.getByTestId("review")).toHaveCount(0);
      await expect(page.getByTestId("token-info")).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Pick another token" }).click();
    await expect(page.getByRole("dialog", { name: "Pick a token" })).toBeVisible();
  });

  test("an address that is not a token, even one of digits only, says so and where to find a token's address", async ({
    page,
    errors,
  }) => {
    // A valid Solana address that is no token (the system program's): the router keeps it as text, not a number.
    const SYSTEM_PROGRAM = "11111111111111111111111111111111";
    await mockTokenInfo(page, SYSTEM_PROGRAM, apiError.notAToken);
    await page.goto(`/check?mint=${SYSTEM_PROGRAM}`);
    const state = page.getByTestId("empty-state");
    await expect(state).toContainText("That’s not a token address");
    await expect(state).toContainText(
      "Copy the token’s address from its CoinGecko page, or from its page in your wallet app.",
    );
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${SYSTEM_PROGRAM}(&|$)`));
    expect(errors).toEqual([]);
  });

  test("tap a held token: Check at $100 straight away; then set the amount and see the round trip", async ({
    page,
    errors,
  }, info) => {
    await mockMarketLists(page, marketLists());
    await walletInView(page);
    const asked = await mockCheck(page, (usd: number) => roundTrip(usd));
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await nav(page, "Check").click();
    const mobile = info.project.name.startsWith("mobile");
    await page
      .getByTestId(mobile ? "wallet-chip" : "wallet-row")
      .filter({ hasText: "Delia" })
      .click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&usd=100$`));
    await expect(page.getByTestId("round-trip").getByRole("heading", { level: 2 }).first()).toContainText(
      "Put in $100",
    );
    expect(asked).toEqual([`/api/check?mint=${DELIA}&usd=100`]);
    if (mobile) await page.getByRole("button", { name: "Change the amount" }).click();
    await expect(page.getByTestId("token-card")).toContainText("Delia");
    const review = page.getByTestId("review");
    if (mobile) {
      const keypad = page.getByRole("group", { name: "Keypad" });
      const amount = page.getByTestId("amount");
      await expect(amount).toHaveText("$100");
      for (let i = 0; i < 3; i++) await keypad.getByRole("button", { name: "Delete" }).click();
      await expect(amount).toHaveText("$0");
      await expect(review).toBeDisabled();
      await keypad.getByRole("button", { name: "1", exact: true }).click();
      await keypad.getByRole("button", { name: "0", exact: true }).click();
      await keypad.getByRole("button", { name: "Decimal point" }).click();
      await keypad.getByRole("button", { name: "5", exact: true }).click();
      await expect(amount).toHaveText("$10.5");
    } else {
      const input = page.getByRole("textbox", { name: "You put in" });
      await input.fill("");
      await expect(review).toBeDisabled();
      await input.fill("10.5");
    }
    const chips = page.getByRole("group", { name: "Quick amounts" });
    await chips.getByRole("button", { name: "$500" }).click();
    await expect(chips.getByRole("button", { name: "$500" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Quotes only. Nothing is bought or signed here.")).toBeVisible();
    await expectNoSeriousA11y(page);

    await review.click();
    await expect(page).toHaveURL(/usd=500/);
    const result = page.getByTestId("round-trip");
    const rt = roundTrip(500);
    const row = rt.rows.find((r) => r.putInUsd === 500)!;
    await expect(result.getByRole("heading", { level: 2 }).first()).toContainText("Put in $500");
    await expect(result.getByTestId("hero-value")).toContainText(formatUsd(row.backOutUsd.value!));
    await expect(result).toContainText("Buy, then sell straight back, if the price stays the same.");
    const table = result.getByTestId("round-trip-table");
    await expect(table.getByRole("row")).toHaveCount(1 + rt.rows.length);
    await expect(table.locator('tr[aria-current="true"]')).toContainText("$500");
    await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
      "Powered by CoinGecko API",
    );
    await expectNoSeriousA11y(page);
    if (info.project.name.startsWith("mobile")) {
      await page.getByRole("button", { name: "Change the amount" }).click();
      await expect(page.getByTestId("amount")).toHaveText("$500");
    }
    expect(errors).toEqual([]);
  });

  test("Check again with the amount already shown: fresh quotes, and the button says so while they come", async ({
    page,
    errors,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "the amount and the result side by side from 1024 px");
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    const asked = await mockCheck(page, (usd: number) => roundTrip(usd), 600);
    await page.goto(`/check?mint=${DELIA}&usd=100`);
    const result = page.getByTestId("round-trip");
    await expect(result.getByRole("heading", { level: 2 }).first()).toContainText("Put in $100");
    const check = page.getByTestId("review");
    await expect(check).toHaveText("Check");
    await check.click();
    await expect(check).toHaveText("Checking…");
    await expect(check).toBeDisabled();
    await expect(check).toHaveText("Check");
    await expect(check).toBeEnabled();
    expect(asked).toEqual([`/api/check?mint=${DELIA}&usd=100`, `/api/check?mint=${DELIA}&usd=100`]);
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&usd=100$`));
    expect(errors).toEqual([]);
  });

  test("a new amount for the same token keeps the page where it is: the answer updates in place", async ({
    page,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "the amount and the result side by side from 1024 px");
    await page.setViewportSize({ width: 1440, height: 810 });
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await mockCheck(page, (usd: number) => roundTrip(usd));
    await page.goto(`/check?mint=${DELIA}&usd=100`);
    const result = page.getByTestId("round-trip");
    await expect(result.getByRole("heading", { level: 2 }).first()).toContainText("Put in $100");
    // Room under the fold, so the page can sit 80 px down whatever the result's height.
    await page.evaluate(() => {
      document.body.style.minHeight = `${document.documentElement.scrollHeight + 200}px`;
      scrollTo({ top: 80, behavior: "instant" });
    });
    await page.getByRole("button", { name: "$500", exact: true }).click();
    await page.getByTestId("review").click();
    await expect(result.getByRole("heading", { level: 2 }).first()).toContainText("Put in $500");
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${DELIA}&usd=500$`));
    expect(await page.evaluate(() => Math.round(scrollY))).toBe(80);
  });

  test("a failed check says why, never a 0", async ({ page }) => {
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await mockCheck(page, apiError.notAToken);
    await page.goto(`/check?mint=${DELIA}&usd=500`);
    await expect(page.getByTestId("empty-state")).toContainText("That address is not a token.");
    await expect(page.getByTestId("round-trip")).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await mockCheck(page, apiError.jupiterDown);
    await page.goto(`/check?mint=${DELIA}&usd=100`);
    await expect(page.getByTestId("empty-state")).toContainText("This is not the same as no buyers.");
  });

  test("USDC: the round trip buys with USDC, so one line says there is nothing to check (test data)", async ({
    page,
    errors,
  }) => {
    await mockTokenInfo(page, USDC, tokenInfoUsdc());
    await mockCheck(page, (usd: number) => roundTripUsdc(usd));
    await page.goto(`/check?mint=${USDC}&usd=100`);
    const result = page.getByTestId("round-trip");
    await expect(result.getByTestId("same-as-base")).toHaveText(
      "The round trip buys with USDC, so USDC has none to check.",
    );
    await expect(result).toHaveText("The round trip buys with USDC, so USDC has none to check.");
    // No figure, no table, no percentage, and no outage banner.
    await expect(result.getByTestId("round-trip-table")).toHaveCount(0);
    await expect(result.getByTestId("hero-value")).toHaveCount(0);
    await expect(page.getByTestId("source-health-banner")).toHaveCount(0);
    await expect(result).not.toContainText("Not available");
    await expect(result).not.toContainText("comes back");
    // Nothing was quoted, so the credit names no quote time.
    await expect(page.getByTestId("attribution").locator("visible=true").first()).not.toContainText("Quoted");
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("USDC before Review: the line shows at once, with no amount to pick (test data)", async ({ page, errors }) => {
    await mockTokenInfo(page, USDC, tokenInfoUsdc());
    await page.goto(`/check?mint=${USDC}`);
    await expect(page.getByTestId("same-as-base").locator("visible=true")).toHaveCount(1);
    await expect(page.getByTestId("same-as-base").locator("visible=true")).toHaveText(
      "The round trip buys with USDC, so USDC has none to check.",
    );
    await expect(page.getByTestId("review")).toHaveCount(0);
    // Sources: Jupiter is not used for USDC at all, and says why, though no round trip was asked for.
    await page.getByRole("button", { name: "Sources", exact: true }).locator("visible=true").first().click();
    const jup = page.getByRole("dialog", { name: "Where this data came from" }).getByTestId("source-jupiter");
    await expect(jup.getByTestId("source-pill")).toHaveText("Not used");
    await expect(jup.getByTestId("source-meta")).toHaveText(
      "The round trip buys with USDC, so USDC has none to check.",
    );
    expect(errors).toEqual([]);
  });

  test('a round trip whose quotes failed: Not available once, never "Not available comes back" (test data)', async ({
    page,
    errors,
  }) => {
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await mockCheck(page, (usd: number) => roundTripFailed(usd));
    await page.goto(`/check?mint=${DELIA}&usd=100`);
    const result = page.getByTestId("round-trip");
    await expect(result.getByTestId("row-note")).toContainText("A quote failed just now");
    await expect(result.getByRole("paragraph").filter({ hasText: /^Not available$/ })).toHaveCount(1);
    await expect(result.getByTestId("comes-back")).toHaveCount(0);
    await expect(result).not.toContainText("Not available comes back");
    await expect(result).not.toContainText("comes back");
    // No row has a figure, so no table of Not available and no quote time in the credit.
    await expect(result.getByTestId("round-trip-table")).toHaveCount(0);
    await expect(page.getByTestId("attribution").locator("visible=true").first()).not.toContainText("Quoted");
    expect(errors).toEqual([]);
  });

  test("a token Jupiter does not trade, whose largest pool did not trade: one figure, and why there is no quote (test data)", async ({
    page,
    errors,
  }, testInfo) => {
    // TEST DATA in the live shape: the largest pool claims $600,695 at the last price, the token's liquidity is $22.93.
    const info = tokenInfo("DELIA");
    const [first, ...rest] = info.pools.top;
    info.pools.totalReserveUsd = { value: 22.93, source: "coingecko", at: info.at };
    info.pools.top = [
      {
        ...first!,
        reserveUsd: { value: 600_694.92, source: "coingecko", at: info.at },
        volume24hUsd: { value: 0, source: "coingecko", at: info.at },
        idle: true,
      },
      ...rest,
    ];
    // The idle pool's line is not one of the seven checks: it comes first and counts.
    info.reasons = [
      {
        code: "pool_idle",
        tone: "warn",
        text: "Its largest pool has $22.93 to sell into, but nobody traded there in the last 24 hours.",
        source: "coingecko",
        at: info.at,
      },
      ...info.reasons,
    ];
    info.verdict = { ...info.verdict!, standsOut: info.verdict!.standsOut + 1 };
    await mockTokenInfo(page, DELIA, info);
    const rt = roundTrip(100);
    rt.rows = rt.rows.map((row) => ({
      putInUsd: row.putInUsd,
      buy: {
        kind: "no_route",
        source: "jupiter",
        at: rt.snapshotAt,
        inMint: USDC,
        inAmountRaw: String(row.putInUsd * 1e6),
        noRouteReason: "not_tradable",
      },
      sell: { kind: "not_quoted", reason: "nothing_to_sell" },
      backOutUsd: {
        value: null,
        reason: "not_applicable",
        source: "jupiter",
        note: "No way to buy this token right now.",
      },
      comesBackPct: { value: null, reason: "not_applicable", note: "No way to buy this token right now." },
      lossUsd: { value: null, reason: "not_applicable", note: "What comes back is not known." },
    }));
    rt.reasons = [
      {
        code: "no_buy_route",
        tone: "bad",
        text: "Jupiter marks this token as not tradable, so no buy quote came back.",
        source: "jupiter",
        at: rt.snapshotAt,
      },
    ];
    await mockCheck(page, rt);
    await page.goto(`/check?mint=${DELIA}&usd=100`);
    const result = page.getByTestId("round-trip");
    await expect(result).toContainText("Jupiter marks this token as not tradable, so no buy quote came back.");
    await expect(result.getByTestId("row-note").first()).toContainText("Jupiter marks this token as not tradable.");
    await expectNoSeriousA11y(page);
    // On a phone the token info sits on the amount step.
    if (testInfo.project.name.startsWith("mobile"))
      await page.getByRole("button", { name: "Change the amount" }).click();
    const card = page.getByTestId("token-info");
    await card.getByTestId("top-pools").locator("summary").click();
    const idle = card.locator("li[data-idle]");
    await expect(idle).toHaveCount(1);
    await expect(idle.getByTestId("pool-figure")).toHaveText("$22.93");
    await expect(idle.getByTestId("pool-idle")).toHaveText(
      first!.dex ? `${first!.dex} · No trades in 24h` : "No trades in 24h",
    );
    await expectTokenColor(idle.getByTestId("pool-idle").locator("span"), "color", "--color-warn");
    // The other pools keep their own figures, and the note stays.
    await expect(card.getByTestId("pool-size-note")).toBeVisible();
    await expect(page.getByTestId("verdict-lines").locator("visible=true")).toContainText(
      "Its largest pool has $22.93 to sell into, but nobody traded there in the last 24 hours.",
    );
    await expect(card).not.toContainText("$601K");
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("a link whose mint is not a Solana address: the starting screen, with the error under the field", async ({
    page,
    errors,
  }) => {
    await mockMarketLists(page, marketLists());
    await page.goto("/check?mint=not-an-address");
    const field = page.getByTestId("mint-field");
    await expect(field).toHaveValue("not-an-address");
    await expect(field).toHaveAttribute("aria-invalid", "true");
    const help = page.getByTestId("ask-card").getByTestId("mint-help");
    await expect(help).toHaveText(TOKEN_NAME_TYPED);
    await expect(help).toBeVisible();
    await expectTokenColor(help, "color", "--color-down");
    await expect(page.getByTestId("token-info")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    // Editing the field takes the error away; a good address then goes on as usual.
    await field.fill(DELIA);
    await expect(field).toHaveAttribute("aria-invalid", "false");
    await expect(help).not.toContainText("not a Solana address");
    // The help stays for screen readers only: still in the page, but a 1 px box with nothing showing.
    await expect(help).toBeAttached();
    await expect.poll(async () => (await help.boundingBox())?.width).toBeLessThanOrEqual(1);
    await expect(help).toHaveCSS("overflow", "hidden");
    await expect(help).toHaveCSS("clip-path", "inset(50%)");
    expect(errors).toEqual([]);
  });

  test("a bad amount in the link falls back to the amount step", async ({ page }) => {
    await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
    await page.goto(`/check?mint=${DELIA}&usd=-4`);
    await expect(page.getByTestId("review")).toBeVisible();
    await expect(page.getByTestId("round-trip")).toHaveCount(0);
  });
});
