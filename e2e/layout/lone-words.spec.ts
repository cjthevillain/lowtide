/**
 * Lines that wrap never leave one word alone on their last line, at 1440, 1024, 390 and 360 px: the token status card,
 * the receipt's "Through …" venues (a wrapped line starts with an arrow), the "% real" definition on /how, Check's
 * "A check stands out when…" note, the Watch intro, the wallet's fee line, Check's "That's a token address" note and the wallet's error cards.
 * TEST DATA (mocked API answers).
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import {
  TEST_WATCH_ID,
  apiError,
  exampleReport,
  roundTrip,
  tokenDetail,
  tokenInfo,
  walletReport,
  watchConfig,
  watchState,
} from "../support/app-data";
import { mockCheck, mockTokenInfo, mockToken, mockWallet } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";
import { messyReport } from "../support/messy-data";
import { mockMintLookup } from "../support/mint-lookup";
import { fakePush, mockWatchApi, storeWatchIds } from "../support/watch-mock";

test.skip(({ isMobile }) => isMobile, "one window, resized through every width");

const WIDTHS = [1440, 1024, 390, 360] as const;
const ex = exampleReport();
const mintOf = (sym: string) => ex.holdings.find((h) => h.token.symbol === sym)!.token.mint;

/** The words on the element's last line (words joined by a no-break space count as one), and how many lines it has. */
function lastLine(el: Locator) {
  return el.evaluate((node) => {
    const words: { text: string; top: number }[] = [];
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      for (const m of t.textContent!.matchAll(/[^ \n\t]+/g)) {
        const range = document.createRange();
        range.setStart(t, m.index);
        range.setEnd(t, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (rects.length) words.push({ text: m[0], top: rects[rects.length - 1]!.top });
      }
    }
    const bottom = Math.max(...words.map((w) => w.top));
    const tops = [...new Set(words.map((w) => Math.round(w.top / 4)))];
    return { lines: tops.length, last: words.filter((w) => bottom - w.top < 4).map((w) => w.text) };
  });
}

async function noLoneWord(target: Locator, where: string) {
  await expect(target, where).toBeVisible();
  const { lines, last } = await lastLine(target);
  if (lines > 1) expect(last.length, `${where}: last line "${last.join(" ")}"`).toBeGreaterThan(1);
}

const SPOTS: { name: string; open: (page: Page) => Promise<Locator> }[] = [
  {
    name: "the token status card (Ted Crypto)",
    open: async (page) => {
      await mockWallet(page, "example-basket", ex);
      await mockToken(page, mintOf("TED"), tokenDetail(ex, "TED"));
      await page.goto(`/w/example-basket/t/${mintOf("TED")}`);
      return page.getByTestId("status-body").locator("visible=true").first();
    },
  },
  {
    name: "the receipt's venues (Delia)",
    open: async (page) => {
      await mockWallet(page, "example-basket", ex);
      await mockToken(page, mintOf("DELIA"), tokenDetail(ex, "DELIA"));
      await page.goto(`/w/example-basket/t/${mintOf("DELIA")}`);
      return page.getByTestId("receipt-venues").locator("visible=true").first();
    },
  },
  {
    name: "the % real definition on /how",
    open: async (page) => {
      await page.goto("/how");
      return page.locator(".hw-num-row", { has: page.locator("dt", { hasText: /^% real$/ }) }).locator(".hw-num-text");
    },
  },
  {
    name: "Check's note on what stands out",
    open: async (page) => {
      const info = tokenInfo("JUP");
      await mockTokenInfo(page, info.token.mint, info);
      await mockCheck(page, (usd: number) => roundTrip(usd));
      await page.goto(`/check?mint=${info.token.mint}&usd=100`);
      // Where the card starts folded (a short window), open it: the note sits under its checks.
      await expect(page.getByTestId("check-verdict").locator("visible=true").first()).toBeVisible();
      await page.evaluate(() => {
        for (const d of document.querySelectorAll<HTMLDetailsElement>('[data-testid="check-verdict"] details'))
          d.open = true;
      });
      return page
        .getByText(/^A check stands out when/)
        .locator("visible=true")
        .first();
    },
  },
  {
    name: "the Watch intro",
    open: async (page) => {
      await mockWatchApi(page, { config: watchConfig() });
      await page.goto("/watch");
      return page.getByTestId("watch-intro");
    },
  },
  {
    name: "the messy wallet's fee line",
    open: async (page) => {
      await mockWallet(page, "example-messy", messyReport());
      await page.goto("/w/example-messy");
      return page.getByTestId("fee-line").locator("visible=true").first();
    },
  },
  {
    name: "Check's note after a token address in the ask box",
    open: async (page) => {
      const info = tokenInfo("JUP");
      await mockLanding(page);
      await mockMintLookup(page, [info.token.mint]);
      await mockTokenInfo(page, info.token.mint, info);
      await mockCheck(page, (usd: number) => roundTrip(usd));
      await page.goto("/");
      const form = page.getByTestId("s1").getByRole("search", { name: "Check a wallet" });
      await form.getByLabel("Solana address").fill(info.token.mint);
      await form.getByRole("button", { name: "See my real value" }).click();
      return page.getByTestId("mint-note");
    },
  },
  {
    name: "the wallet's busy card",
    open: async (page) => {
      await mockWallet(page, TEST_WALLET, apiError.rateLimited);
      await page.goto(`/w/${TEST_WALLET}`);
      return page.getByTestId("empty-state").locator("div").first();
    },
  },
  {
    name: "the wallet's sell-quotes-down card",
    open: async (page) => {
      await mockWallet(page, TEST_WALLET, apiError.jupiterDown);
      await page.goto(`/w/${TEST_WALLET}`);
      return page.getByTestId("empty-state").locator("div").first();
    },
  },
  {
    name: "the Sources sheet's sub-line",
    open: async (page) => {
      await mockWallet(page, "example-basket", ex);
      await page.goto("/w/example-basket");
      await page.getByTestId("freshness-sources").locator("visible=true").first().click();
      return page.getByRole("dialog").locator("h2 + div");
    },
  },
  {
    name: "the Share sheet's sub-line",
    open: async (page) => {
      await mockWallet(page, "example-basket", ex);
      await page.goto("/w/example-basket");
      await page
        .getByRole("button", { name: /^Share/ })
        .locator("visible=true")
        .first()
        .click();
      return page.getByRole("dialog").locator("h2 + div");
    },
  },
  {
    name: "Your amount on /how",
    open: async (page) => {
      await page.goto("/how");
      return page
        .locator(".hw-num-row", { has: page.locator("dt", { hasText: /^Your amount$/ }) })
        .locator(".hw-num-text");
    },
  },
];

/** The /how contents' long titles, where the column shows them (from 1024 px). */
test("the /how contents: no long title leaves a word alone, at 1440, 1280 and 1024 px", async ({ page }) => {
  for (const width of [1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/how");
    await page.evaluate(() => document.fonts.ready);
    for (const link of await page.locator(".hw-toc a").all())
      await noLoneWord(link, `"${(await link.textContent())!.trim()}" at ${width}`);
  }
});

test.describe("quiet hours on Watch (in Berlin time)", () => {
  test.use({ timezoneId: "Europe/Berlin" });
  test("the local line keeps one line on phones: the zone name shows from 640 px", async ({ page }) => {
    await mockWallet(page, TEST_WALLET, walletReport());
    await mockWatchApi(page, { config: watchConfig(), watches: [watchState()] });
    await fakePush(page, { installed: true, permission: "granted" });
    await storeWatchIds(page, [TEST_WATCH_ID]);
    for (const width of [1440, 1024, 390, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/watch");
      const line = page.getByTestId("quiet-hours");
      await expect(line).toContainText("your time");
      await page.evaluate(() => document.fonts.ready);
      await noLoneWord(line, `quiet hours at ${width}`);
      await expect(line.getByText("(Europe/Berlin)")).toBeVisible({ visible: width >= 640 });
    }
  });
});

for (const spot of SPOTS) {
  test(`${spot.name}: no lone word on its last line at 1440, 1024, 390 and 360 px`, async ({ page, errors }) => {
    for (const width of WIDTHS) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.setViewportSize({ width, height: 900 });
      const target = await spot.open(page);
      await page.evaluate(() => document.fonts.ready);
      await noLoneWord(target, `${spot.name} at ${width}`);
    }
    expect(errors).toEqual([]);
  });
}

test("About this token: each tile's label stays on one line inside its tile, from 1024 px", async ({
  page,
  errors,
}) => {
  const info = tokenInfo("JUP");
  await mockTokenInfo(page, info.token.mint, info);
  await mockCheck(page, (usd: number) => roundTrip(usd));
  // Below 1024 the card sits in the token's fold, with the column's full width.
  for (const width of [1440, 1280, 1279, 1150, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/check?mint=${info.token.mint}&usd=100`);
    const card = page.getByTestId("token-info").locator("visible=true").first();
    await expect(card.locator("dt")).toHaveText(["Pools", "Liquidity", "24h volume"]);
    await page.evaluate(() => document.fonts.ready);
    for (const dt of await card.locator("dt").all()) {
      const m = await dt.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        const lines = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top))).size;
        const tile = el.parentElement!.getBoundingClientRect();
        const text = r.getBoundingClientRect();
        return { lines, inside: text.right <= tile.right - 7.5 && text.left >= tile.left + 7.5 };
      });
      const where = `"${await dt.textContent()}" at ${width}`;
      expect(m.lines, `${where}: one line`).toBe(1);
      expect(m.inside, `${where}: inside its tile's padding`).toBe(true);
    }
  }
  expect(errors).toEqual([]);
});
