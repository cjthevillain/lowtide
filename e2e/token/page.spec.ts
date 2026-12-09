/**
 * Token screen (phone page, desktop side panel): the exit-door curve with its keyboard and pointer scrubbing, the
 * screen-reader table, Review sale, and the no buyers / lookalike / dead / not available / error states.
 * Every /api answer is a route mock with TEST DATA from app-data.ts (recorded quotes for the example basket).
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, expectNoSeriousA11y, nextFrames, resizeTo, test } from "../fixtures";
import {
  apiError,
  exampleReport,
  partialReport,
  statesReport,
  tokenDetail,
  flaggedReport,
  walletReport,
} from "../support/app-data";
import { mockToken, mockWallet } from "../support/app-mock";
import { hasCredit } from "../support/app-html";
import { mockLanding } from "../support/landing-mock";
import { acrossDesktopLine, framesSince, watchCountedNumbers } from "../support/app-motion";
import { formatUsd } from "../../src/lib/format";
import { cleanSaleWords } from "../../src/components/app/data/clean-sale";
import { USDC_MINT, jupiterSellUrl } from "../../src/lib/jupiter-link";
import { EXAMPLE_ADDRESS } from "../../src/contracts/constants";
import type { CurvePoint, TokenDetail, WalletReport } from "../../src/contracts";
import { SCREEN_ABOVE_SMALL_SALE_LABEL } from "../../src/contracts/labels";

/**
 * The exit chart measures its box and draws again for a new width (its viewBox follows the box). After a resize, wait
 * for that drawing: the visible chart's viewBox as wide as the chart is drawn.
 */
const chartRedrawn = (page: Page) =>
  page.waitForFunction(() =>
    [...document.querySelectorAll<SVGSVGElement>('[data-testid="exit-chart"] svg')]
      .filter((svg) => svg.getClientRects().length > 0)
      .every((svg) => Math.abs(svg.viewBox.baseVal.width - Math.floor(svg.getBoundingClientRect().width)) <= 1),
  );

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;
const pointsOf = (d: TokenDetail) => ("points" in d.curve ? d.curve.points : []) as CurvePoint[];
const saleSlider = (page: Page) => page.getByRole("slider", { name: "How much of your DELIA to sell" });

/** Pick the sale size at step `i` of the curve with the sell slider's keys. */
async function pickSize(page: Page, i: number) {
  await saleSlider(page).focus();
  await page.keyboard.press("Home");
  for (let k = 0; k < i; k++) await page.keyboard.press("ArrowRight");
}
const stepOf = (d: TokenDetail, pct: number) => pointsOf(d).findIndex((p) => p.pctOfBag === pct);

/**
 * The review sheet's last block for a real wallet: Jupiter's swap page with this sale filled in, in a new tab, and
 * nothing in Lowtide that asks to sign.
 */
async function expectSellOnJupiter(sheet: Locator, mint: string, sizeRaw: string, decimals: number) {
  const link = sheet.getByRole("link", { name: "Sell on Jupiter, opens in a new tab" });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", jupiterSellUrl(mint, sizeRaw, decimals));
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  const href = new URL((await link.getAttribute("href"))!);
  expect(href.origin + href.pathname).toBe("https://jup.ag/swap");
  expect(href.searchParams.get("sell")).toBe(mint);
  expect(href.searchParams.get("buy")).toBe(USDC_MINT);
  expect(Number(href.searchParams.get("inAmount"))).toBeGreaterThan(0);
  expect(Math.round((await link.boundingBox())!.height)).toBeGreaterThanOrEqual(56);
  await expect(sheet).toContainText("Opens Jupiter in a new tab with this amount. You sign there, in your own wallet.");
  await expect(sheet).toContainText("Open the same sale on Jupiter");
  await expect(sheet).toContainText("Ask you to sign");
  await expect(sheet).toContainText("Move your tokens");
  for (const gone of [
    "Connect to sell",
    "Continue in wallet",
    "Build the swap",
    "opens soon",
    "sign this in your wallet",
  ])
    await expect(sheet).not.toContainText(gone);
  await expect(sheet.getByRole("button", { name: /Connect/ })).toHaveCount(0);
}

/**
 * A Wallet Standard wallet announced before the page's own code runs, as an extension does, that connects with the
 * generated test key (32 bytes of 7). TEST DATA: it never signs anything.
 */
async function stubConnectedWallet(page: Page) {
  await page.addInitScript(() => {
    const account = {
      address: "US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx",
      publicKey: new Uint8Array(32).fill(7),
      chains: ["solana:mainnet"],
      features: ["solana:signTransaction"],
    };
    const wallet = {
      version: "1.0.0",
      name: "Test Wallet",
      icon:
        "data:image/svg+xml," +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#7a7a7a"/></svg>',
        ),
      chains: ["solana:mainnet"],
      accounts: [] as unknown[],
      features: {
        "standard:connect": {
          version: "1.0.0",
          connect: async () => {
            wallet.accounts = [account];
            return { accounts: wallet.accounts };
          },
        },
        "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": {
          version: "1.0.0",
          supportedTransactionVersions: ["legacy", 0],
          signTransaction: async () => {
            throw new Error("TEST DATA: this wallet never signs");
          },
        },
      },
    };
    const register = (api: { register: (w: unknown) => void }) => api.register(wallet);
    window.addEventListener("wallet-standard:app-ready", (e) => register((e as CustomEvent).detail));
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
  });
}

async function openToken(
  page: Page,
  report: WalletReport,
  symbol: string,
  detail: unknown = tokenDetail(report, symbol),
) {
  await mockWallet(page, TEST_WALLET, report);
  await mockToken(page, mintOf(symbol), detail);
  await page.goto(`/w/${TEST_WALLET}/t/${mintOf(symbol)}`);
}

test.describe("token: a token that sells", () => {
  test("the hero follows the size picked: All, then half", async ({ page, errors }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    await openToken(page, r, "DELIA", d);
    const hero = page.getByTestId("token-hero");
    await expect(hero.getByRole("heading")).toHaveText("If you sold all of it now");
    await expect(hero.getByTestId("hero-value")).toContainText(formatUsd(d.holding.sellNowUsd.value!));
    await expect(saleSlider(page)).toHaveAttribute("aria-valuenow", String(pointsOf(d).length - 1));
    await pickSize(page, stepOf(d, 50));
    await expect(saleSlider(page)).toHaveAttribute("aria-valuenow", String(stepOf(d, 50)));
    await expect(hero.getByRole("heading")).toHaveText("If you sold half of it now");
    const half = pointsOf(d).find((p) => p.pctOfBag === 50)!;
    await expect(hero.getByTestId("hero-value")).toContainText(formatUsd(half.receivedUsd!));
    await expect(hero).toContainText(`On screen ${formatUsd(half.sizeUsd)}`);
    await expect(page.getByTestId("tiles")).toContainText("Money to sell into");
    await expect(page.getByTestId("what-we-see")).toContainText("of the whole pool");
    await expect(page.getByTestId("attribution").locator("visible=true").first()).toContainText(
      "Powered by CoinGecko API",
    );
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("the clean sale reads the same in the Holdings table and on the token's chart", async ({ page }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "the Clean sale column shows from 1280 px");
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    const words = cleanSaleWords(d.holding.exitDoor);
    expect(words).toMatch(/^Up to \$[\d,]+$|^Whole bag$/);
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf("DELIA"), d);
    await page.goto(`/w/${TEST_WALLET}`);
    const row = page.getByTestId("holdings-table").getByTestId("holding-row").filter({ hasText: "Delia" });
    expect(cleanSaleWords(r.holdings.find((h) => h.token.symbol === "DELIA")!.exitDoor)).toBe(words);
    await expect(row).toContainText(words);
    await page.goto(`/w/${TEST_WALLET}/t/${mintOf("DELIA")}`);
    await expect(page.getByTestId("exit-chart").locator("visible=true").first()).toContainText(`Clean sale${words}`);
  });

  test("If you sold all of it now counts up once, not again when a resize swaps the page and the panel", async ({
    page,
  }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    const all = formatUsd(d.holding.sellNowUsd.value!);
    await watchCountedNumbers(page);
    await openToken(page, r, "DELIA", d);
    const hero = () => page.getByTestId("token-hero").getByTestId("hero-value").locator("[aria-hidden]");
    await expect(hero()).toHaveText(all);
    expect((await framesSince(page, "token-hero")).hero.length, "the first time, it counts up").toBeGreaterThan(1);
    const size = page.viewportSize()!;
    for (const width of [acrossDesktopLine(size.width), size.width]) {
      // Phone page on one side, desktop panel on the other: the token view is mounted again. A count from 0 would
      // draw its first frames as the new layout comes in, so the frames up to a settled layout show it.
      await resizeTo(page, width, size.height);
      await expect(hero()).toHaveText(all);
      expect((await framesSince(page, "token-hero")).hero, `after a resize to ${width} px`).toEqual([all]);
    }
    // A new size still glides to its own value.
    await saleSlider(page).focus();
    await page.keyboard.press("ArrowLeft");
    const half = formatUsd(pointsOf(d).find((p) => p.pctOfBag === 50)!.receivedUsd!);
    await expect(hero()).toHaveText(half);
    expect((await framesSince(page, "token-hero")).hero.length, "a new value moves").toBeGreaterThan(1);
  });

  test("no chart label is cut off, runs past the chart or covers another, at any width from 320 to 1920 px (test data)", async ({
    page,
  }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    // A quote a little above the screen price lifts the plot past 100% (the top label stays 100%), and a big bag puts
    // a long sale size at the end of the x axis.
    const pts = pointsOf(d);
    const pcts = [101.2, 100.4, 99.1, 97.0, 96.1, 95.3, 94.6, 94.2].slice(0, pts.length - 1).concat(93.1);
    const scale = 12_345_678 / pts[pts.length - 1]!.sizeUsd;
    d.curve = {
      ...(d.curve as Extract<TokenDetail["curve"], { points: unknown }>),
      points: pts.map((p, i) => {
        const pct = pcts[i]!;
        const sizeUsd = p.sizeUsd * scale;
        return p.outcome === "quoted"
          ? { ...p, sizeUsd, pctReceived: pct, receivedUsd: (sizeUsd * pct) / 100 }
          : { ...p, sizeUsd };
      }),
    };
    await openToken(page, r, "DELIA", d);
    await expect(page.getByTestId("exit-chart").locator("svg text").first()).toBeVisible();
    await expect(page.getByTestId("exit-chart")).toContainText("100%");
    for (const width of [320, 375, 390, 768, 1024, 1280, 1440, 1920]) {
      await resizeTo(page, width, 900);
      await chartRedrawn(page);
      const out = await page.getByTestId("exit-chart").evaluate((chart) => {
        const svg = chart.querySelector("svg")!;
        const box = svg.getBoundingClientRect();
        const texts = [...svg.querySelectorAll("text")].map((t) => ({
          text: t.textContent ?? "",
          r: t.getBoundingClientRect(),
        }));
        const yLabels = texts.filter((t) => /%$/.test(t.text));
        const lines = [...svg.querySelectorAll("line")].map((l) => l.getBoundingClientRect());
        const gridRight = Math.max(...lines.map((l) => l.right));
        const xLabels = texts.filter((t) => /^\$/.test(t.text)).sort((a, b) => a.r.left - b.r.left);
        return {
          overlapping: xLabels
            .slice(1)
            .filter((t, i) => t.r.left < xLabels[i]!.r.right)
            .map((t, i) => `${xLabels[i]!.text} / ${t.text}`),
          svg: Math.round(box.width),
          clipped: texts
            .filter((t) => t.r.left < box.left - 0.5 || t.r.right > box.right + 0.5)
            .map(
              (t) =>
                `${t.text} (${Math.round(t.r.left - box.left)} to ${Math.round(t.r.right - box.left)} of ${Math.round(box.width)})`,
            ),
          overGrid: yLabels.filter((t) => t.r.left < gridRight).map((t) => t.text),
          yLabels: yLabels.length,
        };
      });
      expect(out.yLabels, `${width} px: five axis labels`).toBe(5);
      expect(out.clipped, `${width} px: labels inside the chart (${out.svg} px wide)`).toEqual([]);
      expect(out.overGrid, `${width} px: axis labels clear of the grid lines`).toEqual([]);
      expect(out.overlapping, `${width} px: sale sizes apart`).toEqual([]);
    }
  });

  test("the curve is a keyboard slider with a table for screen readers", async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    await openToken(page, r, "DELIA", d);
    const slider = page.getByRole("slider", { name: "What you keep as you sell more" });
    await expect(slider).toHaveAttribute("aria-valuenow", "4");
    await slider.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(slider).toHaveAttribute("aria-valuenow", "3");
    await expect(slider).toHaveAttribute("aria-valuetext", /^Sell \$[\d,]+ of your DELIA: keep \d+\.\d%$/);
    await expect(page.getByTestId("token-hero").getByRole("heading")).toHaveText("If you sold half of it now");
    await page.keyboard.press("Home");
    await expect(slider).toHaveAttribute("aria-valuenow", "0");
    await expect(page.getByTestId("token-hero").getByRole("heading")).toHaveText("If you sold 1% of it now");
    await page.keyboard.press("End");
    await expect(slider).toHaveAttribute("aria-valuenow", "4");
    const table = page.getByRole("table", { name: "Sell quotes for your DELIA, by sale size" });
    await expect(table.getByRole("row")).toHaveCount(1 + pointsOf(d).length);
    await expect(table.getByRole("row").nth(1)).toContainText("1%");
  });

  test("a mouse previews on hover and a click keeps the size", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "mouse");
    await openToken(page, walletReport(), "DELIA");
    const heading = page.getByTestId("token-hero").getByRole("heading");
    const box = (await page.getByRole("slider").locator("svg").boundingBox())!;
    await page.mouse.move(box.x + 4, box.y + box.height / 2);
    await expect(heading).toHaveText("If you sold 1% of it now");
    await page.mouse.move(box.x + box.width / 2, box.y - 60);
    await expect(heading).toHaveText("If you sold all of it now");
    await page.mouse.move(box.x + 4, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(box.x + box.width / 2, box.y - 60);
    await expect(heading).toHaveText("If you sold 1% of it now");
  });

  test("a finger tap on the curve picks the nearest quote", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "touch");
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    await openToken(page, r, "DELIA", d);
    const svg = page.getByRole("slider").locator("svg");
    await svg.scrollIntoViewIfNeeded();
    const box = (await svg.boundingBox())!;
    // Tap near the left edge: the 1% quote is the closest point.
    await page.touchscreen.tap(box.x + 6, box.y + box.height / 2);
    await expect(page.getByTestId("token-hero").getByRole("heading")).toHaveText("If you sold 1% of it now");
  });

  test("Review sale is built from the live quote; a pasted wallet gets Sell on Jupiter and nothing is signed here", async ({
    page,
  }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf("DELIA"), d);
    // From the wallet, so the network fee estimate of the report is known.
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByRole("link", { name: /Delia/ }).locator("visible=true").first().click();
    const action = page.getByTestId("sell-action");
    await expect(action).toHaveText("Review sale");
    await action.click();
    const sheet = page.getByRole("dialog", { name: "Review sale" });
    // The sheet's rows are the token page's receipt rows, for the whole bag.
    await expect(sheet).toContainText("If you sold 13M DELIA (all of it) now");
    const row = (id: string) => sheet.locator(`[data-row="${id}"]`);
    await expect(row("back").locator("[data-value]")).toHaveText(formatUsd(d.holding.sellNowUsd.value!));
    // "At least" and the route are the whole-bag quote's own (Jupiter's minimum out and route plan).
    const all = pointsOf(d).at(-1)!;
    await expect(row("at-least").locator("[data-value]")).toHaveText(formatUsd(all.minReceived!.usd));
    await expect(row("at-least")).toContainText("If the price moves 0.5% before it lands");
    // The route row folds its steps away and opens on a tap.
    const route = sheet.getByTestId("receipt-route");
    // In plain words first (the tokens it passes through), the exchanges under it, their acronyms in capitals.
    await expect(route.locator("summary")).toContainText("How it sellsDELIA → SOL → USDC");
    await expect(route.locator("summary")).toContainText("Through Pump.fun AMM → Phoenix → Scorch → BisonFi");
    await expect(route).not.toHaveAttribute("open");
    await expect(sheet.getByTestId("route-steps")).toBeHidden();
    await route.locator("summary").click();
    await expect(route).toHaveAttribute("open");
    await expect(sheet.getByTestId("route-steps").getByRole("listitem")).toHaveCount(all.route!.length);
    await expect(sheet.getByTestId("route-steps")).toContainText("DELIA → SOL");
    // Fees already inside the quote are shown (not taken off again); an unlisted pool fee is Not available, never 0.
    await expect(row("swap-fees").locator("[data-value]")).toHaveText("Not available");
    await expect(row("transfer-tax")).toContainText("DELIA takes no fee of its own");
    // 5,000 lamports at SOL's price: under a cent.
    await expect(row("network-fee").locator("[data-value]")).toHaveText("under $0.01");
    await expect(row("lowtide-fee").locator("[data-value]")).toHaveText("None");
    await expectSellOnJupiter(sheet, mintOf("DELIA"), d.holding.amount.raw, d.holding.amount.decimals);
    await expectNoSeriousA11y(page);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
  });

  test("Sell on Jupiter carries the size picked on the token page", async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    await openToken(page, r, "DELIA", d);
    await pickSize(page, stepOf(d, 50));
    await page.getByTestId("sell-action").click();
    const sheet = page.getByRole("dialog", { name: "Review sale" });
    const half = pointsOf(d).find((p) => p.pctOfBag === 50)!;
    await expectSellOnJupiter(sheet, mintOf("DELIA"), half.sizeRaw, d.holding.amount.decimals);
  });

  test("a connected wallet gets the same Review sale and Sell on Jupiter, and nothing asks to sign", async ({
    page,
    errors,
  }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf("DELIA"), d);
    await stubConnectedWallet(page);
    await mockLanding(page);
    await page.goto("/");
    await page.getByRole("navigation", { name: "Site" }).getByRole("button", { name: "Connect wallet" }).click();
    const connect = page.getByRole("dialog", { name: "Connect wallet" });
    await expect(connect).toContainText("Connecting reads your address only. Lowtide never asks you to sign.");
    await connect.getByRole("button", { name: /Test Wallet/ }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    await page.getByRole("link", { name: /Delia/ }).locator("visible=true").first().click();
    const action = page.getByTestId("sell-action");
    await expect(action).toHaveText("Review sale");
    await action.click();
    const sheet = page.getByRole("dialog", { name: "Review sale" });
    await expectSellOnJupiter(sheet, mintOf("DELIA"), d.holding.amount.raw, d.holding.amount.decimals);
    expect(errors).toEqual([]);
  });

  test("the example basket reviews the sale and says there is nothing to sell", async ({ page, errors }) => {
    const r = exampleReport();
    const d = tokenDetail(r, "DELIA");
    await mockWallet(page, EXAMPLE_ADDRESS, r);
    await mockToken(page, mintOf("DELIA"), d);
    await page.goto(`/w/${EXAMPLE_ADDRESS}/t/${mintOf("DELIA")}`);
    const action = page.getByTestId("sell-action");
    await expect(action).toHaveText("Review sale");
    await action.click();
    const sheet = page.getByRole("dialog", { name: "Review sale" });
    await expect(sheet).toContainText("If you sold 13M DELIA (all of it) now");
    await expect(sheet.getByTestId("sell-example")).toHaveText(
      "This is the example basket, so there is nothing to sell here.",
    );
    await expect(sheet.getByRole("link", { name: /Sell on Jupiter/ })).toHaveCount(0);
    await expect(sheet.getByRole("button", { name: /Connect/ })).toHaveCount(0);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });
});

test.describe("token page from 1024 to 1279 px: one column", () => {
  test.skip(({ isMobile }) => isMobile, "desktop widths");

  /** The table's default order: % real, lowest first; unknown last; ties keep the engine's order. */
  const tableOrder = (r: WalletReport) =>
    r.holdings
      .filter((h) => h.inTotals)
      .map((h, i) => ({ h, i }))
      .sort((a, b) => {
        const x = a.h.pctReal.value;
        const y = b.h.pctReal.value;
        if (x === null || y === null) return x === null && y === null ? a.i - b.i : x === null ? 1 : -1;
        return x === y ? a.i - b.i : x - y;
      })
      .map((x) => x.h.token.mint);

  test("the list is hidden, the token is one card, and the status pill sits top right as at other widths", async ({
    page,
    errors,
  }) => {
    const r = walletReport();
    await page.setViewportSize({ width: 1024, height: 900 });
    await openToken(page, r, "DELIA");
    const card = page.getByTestId("token-card");
    await expect(card.getByTestId("exit-chart")).toBeVisible();
    await expect(page.getByTestId("holdings-compact")).toBeHidden();
    await expect(page.getByRole("complementary", { name: "Token" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Close/ })).toHaveCount(0);
    // One column: the card is as wide as the page's content.
    const main = (await page.locator("main").boundingBox())!;
    const c = (await card.boundingBox())!;
    expect(Math.round(c.width)).toBe(Math.round(main.width - 64));
    // The status pill reads and sits as at every other width: the status alone, top right of the hero.
    const hero = page.getByTestId("token-hero");
    await expect(hero.getByTestId("pct-pill")).toHaveCount(0);
    const pill = hero.getByText("Price slips", { exact: true });
    const title = (await hero.locator("#sale-h").boundingBox())!;
    const p = (await pill.boundingBox())!;
    expect(Math.abs(p.y + p.height / 2 - (title.y + title.height / 2))).toBeLessThanOrEqual(1);
    // Tiles three across in equal thirds; four tiles go four across, so no hole is left.
    const tiles = await page
      .getByTestId("tiles")
      .locator(":scope > div")
      .evaluateAll((els) =>
        els.map((e) => ({
          top: Math.round(e.getBoundingClientRect().top),
          width: Math.round(e.getBoundingClientRect().width),
        })),
      );
    expect(tiles.length).toBeGreaterThan(3);
    const across = tiles.length === 4 ? 4 : 3;
    expect(new Set(tiles.slice(0, across).map((t) => t.top)).size).toBe(1);
    if (tiles.length > across) expect(tiles[across]!.top).toBeGreaterThan(tiles[0]!.top);
    const inner = Math.round(c.width - 2 * 28);
    for (const t of tiles) expect(Math.abs(t.width - (inner - 8 * (across - 1)) / across)).toBeLessThanOrEqual(1);
    // The credit and Review sale share the foot.
    const foot = page.getByTestId("token-foot");
    await expect(foot.getByTestId("attribution")).toContainText("Powered by CoinGecko API");
    const sell = (await foot.getByTestId("sell-action").boundingBox())!;
    expect(Math.round(sell.width)).toBe(280);
    expect(Math.round(sell.height)).toBe(56);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("the chart and its labels stay inside the card, with room for the % labels on the right", async ({ page }) => {
    const r = walletReport();
    await page.setViewportSize({ width: 1024, height: 900 });
    await openToken(page, r, "DELIA");
    const chart = page.getByTestId("exit-chart");
    await expect(chart.locator("svg text").first()).toBeVisible();
    for (const width of [1024, 1279]) {
      await resizeTo(page, width, 900);
      await chartRedrawn(page);
      const out = await chart.evaluate((card) => {
        const box = card.getBoundingClientRect();
        const pad = parseFloat(getComputedStyle(card).paddingRight);
        const svg = card.querySelector("svg")!;
        const s = svg.getBoundingClientRect();
        const texts = [...svg.querySelectorAll("text")].map((t) => ({
          text: t.textContent ?? "",
          r: t.getBoundingClientRect(),
        }));
        const lines = [...svg.querySelectorAll("line")].map((l) => l.getBoundingClientRect());
        return {
          pad,
          svgInside: s.left >= box.left + pad - 0.5 && s.right <= box.right - pad + 0.5,
          outside: texts
            .filter((t) => t.r.left < box.left + pad - 0.5 || t.r.right > box.right - pad + 0.5)
            .map((t) => t.text),
          gutter: Math.round(s.right - Math.max(...lines.map((l) => l.right))),
        };
      });
      expect(out.pad, `${width} px: card padding`).toBe(20);
      expect(out.svgInside, `${width} px: the chart inside the padding`).toBe(true);
      expect(out.outside, `${width} px: labels inside the padding`).toEqual([]);
      expect(out.gutter, `${width} px: gutter for the % labels`).toBeGreaterThanOrEqual(48);
    }
  });

  test("‹ › step through the tokens in the table order and stop at the ends", async ({ page }) => {
    const r = walletReport();
    const order = tableOrder(r);
    await mockWallet(page, TEST_WALLET, r);
    for (const mint of order) {
      const symbol = r.holdings.find((h) => h.token.mint === mint)!.token.symbol;
      await mockToken(page, mint, tokenDetail(r, symbol));
    }
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}/t/${order[0]}`);
    const prev = page.getByRole("button", { name: "Previous token" });
    const next = page.getByRole("button", { name: "Next token" });
    await expect(page.getByTestId("token-step")).toHaveText(`1 of ${order.length}`);
    await expect(prev).toHaveAttribute("aria-disabled", "true");
    // Dimmed at the ends: a tap does nothing. A step is a client-side move that changes the address in the click
    // itself, so the frame after the click shows whether it moved.
    await prev.click({ force: true });
    await nextFrames(page);
    await expect(page).toHaveURL(new RegExp(`/t/${order[0]}$`));
    for (let i = 1; i < order.length; i++) {
      await next.click();
      await expect(page).toHaveURL(new RegExp(`/t/${order[i]}$`));
      await expect(page.getByTestId("token-step")).toHaveText(`${i + 1} of ${order.length}`);
    }
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await expect(prev).not.toHaveAttribute("aria-disabled");
    await prev.click();
    await expect(page).toHaveURL(new RegExp(`/t/${order[order.length - 2]}$`));
    await expectNoSeriousA11y(page);
  });

  test("‹ › follow the table’s sort: sorted by If sold now, highest first", async ({ page }) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    const bySale = r.holdings
      .filter((h) => h.inTotals)
      .sort((a, b) => (b.sellNowUsd.value ?? -1) - (a.sellNowUsd.value ?? -1));
    for (const h of bySale) await mockToken(page, h.token.mint, tokenDetail(r, h.token.symbol));
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    await page.getByTestId("holdings-table").getByRole("button", { name: "If sold now" }).click();
    await page.getByTestId("holdings-table").getByRole("link", { name: bySale[0]!.token.name }).click();
    await expect(page.getByTestId("token-step")).toHaveText(`1 of ${bySale.length}`);
    await page.getByRole("button", { name: "Next token" }).click();
    await expect(page).toHaveURL(new RegExp(`/t/${bySale[1]!.token.mint}$`));
  });

  test("← All holdings goes back to the wallet at the same scroll position", async ({ page }) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    const target = r.holdings.find((h) => h.token.symbol === "Bonk")!;
    await mockToken(page, target.token.mint, tokenDetail(r, "Bonk"));
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.goto(`/w/${TEST_WALLET}`);
    const link = page.getByTestId("holdings-table").getByRole("link", { name: target.token.name });
    await link.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 120));
    // The wallet page keeps its position from scroll events, which fire with the next frame.
    await nextFrames(page);
    const y = await page.evaluate(() => window.scrollY);
    expect(y).toBeGreaterThan(100);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/t/${target.token.mint}$`));
    await expect(page.getByTestId("exit-chart")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.getByRole("link", { name: "All holdings" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    await expect(page.getByTestId("holdings-table")).toBeVisible();
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(Math.round(y));
  });

  test("1280 px stays as it is: the list beside the panel, closed with ×", async ({ page }) => {
    const r = walletReport();
    await page.setViewportSize({ width: 1280, height: 900 });
    await openToken(page, r, "DELIA");
    await expect(page.getByRole("complementary", { name: "Token" }).getByTestId("exit-chart")).toBeVisible();
    await expect(page.getByTestId("holdings-compact")).toBeVisible();
    await expect(page.getByTestId("token-top-bar")).toBeHidden();
    await expect(page.getByRole("link", { name: "Close the token panel" })).toBeVisible();
  });
});

test.describe("the exit chart stays in its card whatever the timing", () => {
  test.skip(({ isMobile }) => isMobile, "desktop widths");

  /**
   * Checks every frame (not only at rest): the chart's SVG box and each of its texts inside the chart card. A frame
   * where the box took the old width while the drawing had the new one drew the chart off to the right on the preview.
   */
  const FRAME_WATCH = `(() => {
    window.__chartOut = [];
    const tick = () => {
      for (const card of document.querySelectorAll('[data-testid="exit-chart"]')) {
        const svg = card.querySelector('svg');
        if (!svg) continue;
        const c = card.getBoundingClientRect();
        const items = [svg, ...svg.querySelectorAll('text')].map((el) => ({ what: el === svg ? 'svg' : el.textContent, r: el.getBoundingClientRect() }));
        for (const it of items) {
          if (it.r.width === 0) continue;
          if (it.r.left < c.left - 0.5 || it.r.right > c.right + 0.5) window.__chartOut.push(innerWidth + ' px: ' + it.what + ' at ' + Math.round(it.r.left - c.left) + ' to ' + Math.round(it.r.right - c.left) + ' of ' + Math.round(c.width));
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })()`;

  /** At rest: the SVG box fills its host, the drawing is exactly as wide as the box, and nothing is outside the card. */
  async function atRest(page: Page, label: string) {
    const r = await page.getByTestId("exit-chart").evaluate((card) => {
      const c = card.getBoundingClientRect();
      const svg = card.querySelector("svg")!;
      const s = svg.getBoundingClientRect();
      const host = svg.parentElement!.getBoundingClientRect();
      const texts = [...svg.querySelectorAll("text")].map((t) => ({
        text: t.textContent ?? "",
        r: t.getBoundingClientRect(),
      }));
      return {
        fills: Math.abs(s.left - host.left) < 0.5 && Math.abs(s.width - host.width) < 0.5,
        drawn: Math.abs(svg.viewBox.baseVal.width - Math.floor(s.width)) <= 1,
        svgInside: s.left >= c.left - 0.5 && s.right <= c.right + 0.5,
        outside: texts.filter((t) => t.r.left < c.left - 0.5 || t.r.right > c.right + 0.5).map((t) => t.text),
        texts: texts.length,
      };
    });
    expect(r.texts, `${label}: the chart has its labels`).toBeGreaterThan(5);
    expect(r.fills, `${label}: the SVG box is its host's width`).toBe(true);
    expect(r.drawn, `${label}: the drawing is as wide as its box`).toBe(true);
    expect(r.svgInside, `${label}: the SVG inside the card`).toBe(true);
    expect(r.outside, `${label}: every label inside the card`).toEqual([]);
  }

  test("5 loads each at 1024, 1279 and 1440 px (full navigation from the wallet, then reloads), reduced motion, full-page screenshot", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(FRAME_WATCH);
    const r = walletReport();
    const mint = mintOf("DELIA");
    const detail = tokenDetail(r, "DELIA");
    await mockWallet(page, TEST_WALLET, r);
    // The token answer comes back after a different delay on each load, so the chart arrives at different moments.
    const delays = [0, 80, 300, 700, 1500];
    let n = 0;
    await page.route(`**/api/token/${mint}?*`, async (route) => {
      await new Promise((res) => setTimeout(res, delays[n++ % delays.length]));
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(detail) });
    });
    for (const width of [1024, 1279, 1440]) {
      await page.setViewportSize({ width, height: 768 });
      for (let i = 0; i < 5; i++) {
        if (i === 0) {
          // As on the preview: the wallet page first, then a full page load of its second holding.
          await page.goto(`/w/${TEST_WALLET}`);
          await expect(page.getByTestId("summary").locator("visible=true").first()).toBeVisible();
          await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
        } else await page.reload();
        await expect(page.getByTestId("exit-chart").locator("svg text").first()).toBeVisible();
        await page.screenshot({ fullPage: true });
        await atRest(page, `${width} px, load ${i + 1}`);
        expect(
          await page.evaluate("window.__chartOut"),
          `${width} px, load ${i + 1}: no frame drew the chart outside its card`,
        ).toEqual([]);
      }
    }
  });

  test("resizing across 1440, 1279 and 1024 px never draws a frame outside the card (reduced motion and full motion)", async ({
    page,
  }) => {
    await page.addInitScript(FRAME_WATCH);
    for (const motion of ["reduce", "no-preference"] as const) {
      await page.emulateMedia({ reducedMotion: motion });
      await page.setViewportSize({ width: 1440, height: 768 });
      await openToken(page, walletReport(), "DELIA");
      await expect(page.getByTestId("exit-chart").locator("svg text").first()).toBeVisible();
      for (const width of [1279, 1024, 1279, 1440, 1024]) {
        await resizeTo(page, width, 768);
        await chartRedrawn(page);
        await atRest(page, `${motion}, ${width} px`);
      }
      expect(await page.evaluate("window.__chartOut"), `${motion}: no frame drew the chart outside its card`).toEqual(
        [],
      );
    }
  });
});

test.describe("token: the receipt, flag and fee lines (test data)", () => {
  test('the receipt shows "At least" and the route for the size picked, from that quote; the hero does not', async ({
    page,
  }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    await openToken(page, r, "DELIA", d);
    const receipt = page.getByRole("region", { name: "Receipt for this sale" });
    const atLeast = receipt.locator('[data-row="at-least"]');
    const all = pointsOf(d).at(-1)!;
    await expect(page.getByTestId("at-least")).toHaveCount(0);
    await expect(page.getByTestId("exit-chart")).not.toContainText("Route for this size");
    await expect(atLeast.locator("[data-value]")).toHaveText(formatUsd(all.minReceived!.usd));
    await expect(atLeast).toContainText("If the price moves 0.5% before it lands");
    const route = receipt.getByTestId("receipt-route");
    await expect(route.locator("summary")).toContainText("How it sellsDELIA → SOL");
    await expect(route.locator("summary")).toContainText("Through Pump.fun AMM → Phoenix → Scorch → BisonFi");
    await route.locator("summary").click();
    await expect(route.getByRole("listitem")).toHaveCount(all.route!.length);
    await pickSize(page, stepOf(d, 10));
    const tenth = pointsOf(d).find((p) => p.pctOfBag === 10)!;
    await expect(atLeast.locator("[data-value]")).toHaveText(formatUsd(tenth.minReceived!.usd));
    await expect(route.locator("summary")).toContainText("Through Pump.fun AMM → Scorch");
    await expect(route.getByRole("listitem")).toHaveCount(tenth.route!.length);
    await expectNoSeriousA11y(page);
  });

  test("a flagged row shows the flag and its own line once", async ({ page, errors }) => {
    await openToken(page, flaggedReport(), "INFINITE");
    const flag = page.getByTestId("cross-check-flag");
    await expect(flag).toContainText(SCREEN_ABOVE_SMALL_SALE_LABEL);
    await expect(flag).toContainText("The screen price is 45% higher than what even a $1 sale gets right now.");
    await expect(page.getByTestId("what-we-see")).not.toContainText("45% higher");
    await expect(page.getByText("lower one")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("a lookalike of a coin with no Solana address uses the row’s own words", async ({ page }) => {
    await openToken(page, flaggedReport(), "Bonk");
    const card = page.getByTestId("status-card");
    await expect(card).toContainText(
      "Same symbol as Bitcoin (BTC), a bigger coin that CoinGecko lists with no Solana address.",
    );
    await expect(card).not.toContainText("different address");
  });

  test("the network fee comes with the token, so a token page opened on its own has it", async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    // A report that knows no network fee: the fee in the sheet can only come from the token's own estimate.
    const noFee = structuredClone(r);
    noFee.totals.fees.networkFeePerSaleLamports = { value: null, reason: "source_error", source: "solana_rpc" };
    noFee.totals.fees.networkFeePerSaleUsd = { value: null, reason: "source_error", source: "solana_rpc" };
    noFee.totals.fees.networkFeeLamports = { value: null, reason: "source_error", source: "solana_rpc" };
    noFee.totals.fees.networkFeeUsd = { value: null, reason: "source_error", source: "solana_rpc" };
    await openToken(page, noFee, "DELIA", d);
    await page.getByTestId("sell-action").click();
    await expect(page.getByRole("dialog", { name: "Review sale" })).toContainText(
      "Network fee, paid separatelyunder $0.01",
    );
  });

  test("the network fee in dollars, and in SOL when SOL’s price is not known (test data)", async ({ page }) => {
    const r = walletReport();
    const d = tokenDetail(r, "DELIA");
    // A fee of three cents and more: two decimals.
    d.fees!.networkFeePerSaleUsd = {
      value: 0.034,
      source: "lowtide",
      from: ["solana_rpc", "coingecko"],
      at: r.snapshotAt,
    };
    await openToken(page, r, "DELIA", d);
    await page.getByTestId("sell-action").click();
    const sheet = page.getByRole("dialog", { name: "Review sale" });
    await expect(sheet).toContainText("Network fee, paid separatelyabout $0.03");
    await page.keyboard.press("Escape");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    // No SOL price anywhere: the SOL amount, as before.
    const noPrice = structuredClone(r);
    noPrice.totals.fees.networkFeePerSaleUsd = { value: null, reason: "no_price", source: "coingecko" };
    noPrice.totals.fees.networkFeeUsd = { value: null, reason: "no_price", source: "coingecko" };
    const d2 = tokenDetail(noPrice, "DELIA");
    d2.fees!.networkFeePerSaleUsd = { value: null, reason: "no_price", source: "coingecko" };
    await openToken(page, noPrice, "DELIA", d2);
    await page.getByTestId("sell-action").click();
    await expect(page.getByRole("dialog", { name: "Review sale" })).toContainText(
      "Network fee, paid separatelyabout 0.000005 SOL",
    );
  });
});

test.describe("token: when a sale would not work", () => {
  test("no buyers: no curve, no sell button, and an alert link", async ({ page }) => {
    const r = walletReport();
    await openToken(page, r, "TED");
    await expect(page.getByTestId("status-card")).toContainText("No buyers right now");
    await expect(page.getByTestId("status-card")).toContainText("The price on screen is the last trade, not an offer.");
    await expect(page.getByTestId("exit-chart")).toHaveCount(0);
    await expect(page.getByTestId("sell-action")).toHaveCount(0);
    await expect(page.getByTestId("alert-buyers")).toHaveText("Alert me if buyers return");
    // Not one sale size found a buyer, so the quote line says that rather than counting quotes.
    const points = (tokenDetail(r, "TED").curve as { points: CurvePoint[] }).points;
    expect(points.every((p) => p.outcome === "no_route")).toBe(true);
    const credit = page.getByTestId("attribution").locator("visible=true").first();
    await expect(credit).toContainText(
      new RegExp(
        `No buyer at any of ${points.length}\\ssale sizes, (\\d+ \\w{3}, )?\\d\\d:\\d\\d \\(\\d+ \\w{3} \\d{4}, \\d\\d:\\d\\d UTC\\)`,
      ),
    );
    await expect(credit).not.toContainText(/\d\squotes, /);
    await expectNoSeriousA11y(page);
    await page.getByTestId("alert-buyers").click();
    await expect(page).toHaveURL(/\/watch$/);
  });

  test("lookalike: named, with the token it copies (test data)", async ({ page }) => {
    const r = statesReport();
    await openToken(page, r, "INFINITE");
    const card = page.getByTestId("status-card");
    await expect(card).toContainText("Lookalike");
    await expect(card).toContainText("Same name as Jupiter (JUP)");
    await expect(page.getByTestId("token-view")).toHaveAttribute("data-status", "lookalike");
    await expectNoSeriousA11y(page);
  });

  test("dead pool: says the pool is empty, no sell and no alert button (test data)", async ({ page }) => {
    await openToken(page, statesReport(), "TED");
    await expect(page.getByTestId("status-card")).toContainText("The pool is empty");
    await expect(page.getByTestId("sell-action")).toHaveCount(0);
    await expect(page.getByTestId("alert-buyers")).toHaveCount(0);
    // The neutral icon chip is one surface above its card, so it never melts into it.
    const fills = await page
      .getByTestId("status-card")
      .locator("visible=true")
      .first()
      .evaluate((card) => [
        getComputedStyle(card).backgroundColor,
        getComputedStyle(card.firstElementChild!).backgroundColor,
      ]);
    expect(fills[1], "the icon chip shows on its card").not.toBe(fills[0]);
  });

  test("a failed quote is Not available, never 0 and never no buyers (test data)", async ({ page }) => {
    await openToken(page, statesReport(), "JUP");
    const card = page.getByTestId("status-card");
    await expect(card).toContainText("Not available");
    await expect(card.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByTestId("token-hero")).toContainText("Not available");
    await expect(page.getByTestId("token-hero")).not.toContainText("$0");
    await expect(page.getByText("No buyers right now")).toHaveCount(0);
    await expect(page.getByTestId("sell-action")).toHaveCount(0);
    await expectNoSeriousA11y(page);
  });

  test("busy (429) and loading are their own states", async ({ page, errors }) => {
    await openToken(page, walletReport(), "DELIA", apiError.rateLimited);
    await expect(page.getByTestId("empty-state")).toContainText("Busy right now");
    await expect(page.getByTestId("token-view")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openToken(page, walletReport(), "DELIA", "hang");
    await expect(page.getByTestId("token-loading")).toBeVisible();
  });

  test("the CoinGecko credit is in the server HTML and on screen while the token loads", async ({ page, request }) => {
    const mint = mintOf("DELIA");
    // The server renders the loading state (the token's numbers arrive in the browser).
    const html = await (await request.get(`/w/${TEST_WALLET}/t/${mint}`)).text();
    expect(html).toContain('data-testid="token-loading"');
    expect(hasCredit(html), "credit in the server HTML").toBe(true);
    await openToken(page, walletReport(), "DELIA", "hang");
    await expect(page.getByTestId("token-loading")).toBeVisible();
    const credit = page.getByTestId("attribution").locator("visible=true").first();
    await expect(credit).toContainText("Powered by CoinGecko API");
    await expect(credit.getByRole("link", { name: "CoinGecko API" })).toHaveAttribute(
      "href",
      "https://www.coingecko.com/en/api",
    );
    await expectNoSeriousA11y(page);
  });

  test("a token whose quote is still on its way says so, then fills in by itself (test data)", async ({ page }) => {
    const partial = partialReport(2);
    // JUP is not among the two biggest, so its quote is still on its way in this partial report.
    const sym = "JUP";
    expect(partial.holdings.find((h) => h.token.symbol === sym)!.status).toBe("checking");
    const waiting = tokenDetail(partial, sym);
    waiting.curve = { value: null, reason: "pending", note: "Sell quotes are still coming in." };
    const full = walletReport();
    let calls = 0;
    await mockWallet(page, TEST_WALLET, partial);
    await page.route(`**/api/token/${mintOf(sym)}?*`, (route) => {
      calls += 1;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(calls === 1 ? waiting : tokenDetail(full, sym)),
      });
    });
    await page.goto(`/w/${TEST_WALLET}/t/${mintOf(sym)}`);
    const card = page.getByTestId("status-card");
    await expect(card).toContainText("Still checking");
    await expect(page.getByTestId("token-hero")).not.toContainText("$0");
    await expect(page.getByTestId("sell-action")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    await expect(page.getByTestId("exit-chart")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("status-card")).toHaveCount(0);
    expect(calls).toBe(2);
  });

  test("a token the wallet does not hold (404) says what the server found", async ({ page }) => {
    await openToken(page, walletReport(), "DELIA", apiError.tokenNotHeld);
    await expect(page.getByTestId("empty-state")).toContainText(
      "This wallet does not hold this token right now, or it has no price.",
    );
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  });

  test("a bad token address shows the plain error", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}/t/not-a-mint`);
    await expect(page.getByTestId("empty-state")).toContainText("not a");
  });
});
