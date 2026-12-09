/**
 * Small edges that are easy to lose: credit lines never start or end a line with a dot (app and landing), Check's two
 * market lists become one tabbed list inside the 600 px column, a token's ticker is never cut, round loading shapes
 * stay round, and a sheet's pinned foot reaches the sheet's bottom edge wherever it is scrolled. TEST DATA (mocked API
 * answers).
 */
import type { Locator, Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";
import { exampleReport, marketLists, roundTrip, tokenDetail, walletReport, watchConfig } from "../support/app-data";
import { mockCheck, mockMarketLists, mockToken, mockWallet } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";
import { mockWatchApi } from "../support/watch-mock";

test.skip(({ isMobile }) => isMobile, "one window, resized through every width");

const ex = exampleReport();
const mintOf = (sym: string) => ex.holdings.find((h) => h.token.symbol === sym)!.token.mint;

/**
 * The lines of an element whose first or last visible word is a "·". A dot that a DotLine clips away (outside its box)
 * is not visible, so it does not count; nor do screen-reader-only words.
 */
function dotEdges(el: Locator) {
  return el.evaluate((node) => {
    const words: { text: string; left: number; line: number }[] = [];
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      const parent = t.parentElement!;
      if (parent.closest(".sr-only") || !parent.checkVisibility()) continue;
      const clip = (parent.closest(".lt-dots") ?? node).getBoundingClientRect();
      for (const m of t.textContent!.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(t, m.index);
        range.setEnd(t, m.index + m[0].length);
        for (const r of range.getClientRects()) {
          const mid = r.left + r.width / 2;
          if (r.width === 0 || mid < clip.left || mid > clip.right) continue;
          words.push({ text: m[0], left: r.left, line: Math.round(r.top / 4) });
        }
      }
    }
    const lines = new Map<number, typeof words>();
    for (const w of words) lines.set(w.line, [...(lines.get(w.line) ?? []), w]);
    const bad: string[] = [];
    for (const l of lines.values()) {
      const sorted = l.sort((a, b) => a.left - b.left);
      if (sorted[0]!.text === "·" || sorted.at(-1)!.text === "·") bad.push(sorted.map((w) => w.text).join(" "));
    }
    return bad;
  });
}

const CREDITS: { name: string; open: (page: Page) => Promise<Locator> }[] = [
  {
    name: "the wallet report",
    open: async (page) => {
      await mockWallet(page, "example-basket", ex);
      await page.goto("/w/example-basket");
      await expect(page.getByTestId("hero-value").locator("visible=true").first()).toBeVisible();
      return page.getByTestId("attribution").locator("visible=true");
    },
  },
  {
    name: "the token page",
    open: async (page) => {
      await mockWallet(page, "example-basket", ex);
      await mockToken(page, mintOf("DELIA"), tokenDetail(ex, "DELIA"));
      await page.goto(`/w/example-basket/t/${mintOf("DELIA")}`);
      await expect(page.getByTestId("token-hero").locator("visible=true").first()).toBeVisible();
      return page.getByTestId("attribution").locator("visible=true");
    },
  },
  {
    name: "Watch",
    open: async (page) => {
      await mockWatchApi(page, { config: watchConfig() });
      await page.goto("/watch");
      await expect(page.getByTestId("watch-intro")).toBeVisible();
      return page.getByTestId("attribution").locator("visible=true");
    },
  },
  {
    name: "Check",
    open: async (page) => {
      await mockMarketLists(page, marketLists());
      await mockCheck(page, (usd: number) => roundTrip(usd));
      await page.goto("/check");
      await expect(page.getByTestId("market-row").locator("visible=true").first()).toBeVisible();
      return page.getByTestId("attribution").locator("visible=true");
    },
  },
  {
    name: "the landing's footer, S4 source and receipt band",
    open: async (page) => {
      await mockLanding(page);
      await page.goto("/");
      await expect(page.getByTestId("tide-now")).toHaveAttribute("data-state", "ready");
      return page.locator(".sg-wl-credits p, [data-testid='s4'] .sg-src, .sg-src-band").locator("visible=true");
    },
  },
];

for (const c of CREDITS) {
  test(`${c.name}: no credit line starts or ends with a dot, at 1440, 1024, 390 and 360 px`, async ({
    page,
    errors,
  }) => {
    for (const width of [1440, 1024, 390, 360]) {
      await page.setViewportSize({ width, height: 900 });
      const lines = await c.open(page);
      await page.evaluate(() => document.fonts.ready);
      expect(await lines.count(), `${c.name} at ${width}: credit lines`).toBeGreaterThan(0);
      for (const line of await lines.all())
        expect(await dotEdges(line), `${c.name} at ${width}: "${await line.textContent()}"`).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}

test("Check at 768: one tabbed list in the 600 px column, and no pool line is cut", async ({ page }) => {
  await mockMarketLists(page, marketLists());
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/check");
  await expect(page.getByTestId("market-switch")).toBeVisible();
  await expect(page.getByTestId("market-card-trending")).toBeVisible();
  await expect(page.getByTestId("market-card-new")).toBeHidden();
  const cut = await page
    .getByTestId("market-card-trending")
    .evaluate((card) =>
      [...card.querySelectorAll<HTMLElement>("*")]
        .filter(
          (el) =>
            el.checkVisibility() &&
            !el.closest(".sr-only") &&
            el.scrollWidth > el.clientWidth + 1 &&
            getComputedStyle(el).overflow !== "visible",
        )
        .map((el) => el.textContent),
    );
  expect(cut).toEqual([]);
  // From 1024 the two lists sit side by side again.
  await page.setViewportSize({ width: 1024, height: 900 });
  await expect(page.getByTestId("market-switch")).toBeHidden();
  await expect(page.getByTestId("market-card-new")).toBeVisible();
});

test("the token page's ticker is never cut, at 1440, 1024 and 390 px", async ({ page }) => {
  await mockWallet(page, "example-basket", ex);
  for (const sym of ["DELIA", "INFINITE"]) {
    await mockToken(page, mintOf(sym), tokenDetail(ex, sym));
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/w/example-basket/t/${mintOf(sym)}`);
      const tickers = page.locator("span.truncate", { hasText: new RegExp(`^${sym}$`) }).locator("visible=true");
      await expect(tickers.first()).toBeVisible();
      for (const t of await tickers.all()) {
        const m = await t.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
        expect(m.scroll, `${sym} at ${width}`).toBeLessThanOrEqual(m.client);
      }
    }
  }
});

test("round loading shapes (logos, the Vessel) stay round", async ({ page }) => {
  await mockWallet(page, TEST_WALLET, "hang");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("report-loading")).toBeVisible();
    const shapes = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".lt-skeleton.rounded-pill")]
        .filter((el) => el.checkVisibility())
        .map((el) => ({ radius: parseFloat(getComputedStyle(el).borderTopLeftRadius), h: el.offsetHeight })),
    );
    expect(shapes.length, `round shapes at ${width}`).toBeGreaterThan(0);
    for (const s of shapes) expect(s.radius, `at ${width}`).toBeGreaterThanOrEqual(s.h / 2);
  }
});

test("Review sale at 375×667: the pinned foot reaches the sheet's bottom edge at the top, middle and end of its scroll", async ({
  page,
}) => {
  const r = walletReport();
  const mint = r.holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, mint, tokenDetail(r, "DELIA"));
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
  await page.getByTestId("sell-action").locator("visible=true").first().click();
  const sheet = page.getByRole("dialog", { name: "Review sale" });
  await expect(sheet).toBeVisible();
  const panel = sheet.locator(".lt-sheet-panel");
  const foot = sheet.getByTestId("sheet-foot");
  for (const at of [0, 0.5, 1]) {
    await panel.evaluate((el, at) => (el.scrollTop = (el.scrollHeight - el.clientHeight) * at), at);
    await expect
      .poll(
        async () => {
          const [p, f] = [(await panel.boundingBox())!, (await foot.boundingBox())!];
          return Math.abs(p.y + p.height - (f.y + f.height));
        },
        { message: `scrolled ${at * 100}%` },
      )
      .toBeLessThanOrEqual(1);
  }
});

test("the landing's research line, feature note and chapter 1 token card: no line starts or ends with a dot, at 375, 390, 414 and 1024 px", async ({
  page,
  errors,
}) => {
  await mockLanding(page);
  for (const width of [375, 390, 414, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByTestId("tide-now")).toHaveAttribute("data-state", "ready");
    await page.evaluate(() => document.fonts.ready);
    for (const [name, sel] of [
      ["S2 research line", "[data-testid='s2'] .sg-src"],
      ["S3 feature note", "[data-testid='feature-note']"],
      ["token card sub-line", "[data-testid='feature-token-sub']"],
    ] as const) {
      const lines = page.locator(sel).locator("visible=true");
      expect(await lines.count(), `${name} at ${width}`).toBeGreaterThan(0);
      for (const line of await lines.all())
        expect(await dotEdges(line), `${name} at ${width}: "${await line.textContent()}"`).toEqual([]);
    }
  }
  expect(errors).toEqual([]);
});

/** The visible elements under `root` whose text runs past their own box. */
const cutIn = (root: Locator) =>
  root.evaluate((node) =>
    [node, ...node.querySelectorAll<HTMLElement>("*")]
      .filter((el) => el.checkVisibility() && el.scrollWidth > el.clientWidth + 1)
      .map((el) => el.textContent),
  );

test("the token page's Pool activity heading is never cut: just the title below 640 px, with the token's name from 640", async ({
  page,
}) => {
  const r = walletReport();
  const mint = r.holdings.find((h) => h.token.symbol === "TED")!.token.mint;
  await mockWallet(page, TEST_WALLET, r);
  await mockToken(page, mint, tokenDetail(r, "TED"));
  for (const width of [360, 375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/w/${TEST_WALLET}/t/${mint}`);
    const heading = page.getByTestId("pool-activity").locator("visible=true").first().getByRole("heading").first();
    await expect(heading).toBeVisible();
    await expect(heading).toHaveAccessibleName(width < 640 ? "Pool activity" : /^Pool activity\s·\s\S/);
    expect(await cutIn(heading), `at ${width}`).toEqual([]);
  }
});

test("the landing's wallet mock never cuts a token's name or symbol, nor runs it into the next column, 1024 to 1280 px", async ({
  page,
}) => {
  await mockLanding(page);
  for (const width of [1024, 1150, 1279, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByTestId("tide-now")).toHaveAttribute("data-state", "ready");
    const rows = page.locator(".sg-tbl tbody tr:has(th)").locator("visible=true");
    expect(await rows.count(), `rows at ${width}`).toBeGreaterThan(0);
    for (const row of await rows.all()) {
      const m = await row.evaluate((tr) => {
        const th = tr.querySelector("th")!;
        // Clipped: a box that hides what runs past it. A box that lets it show is fine while it stays clear of the value.
        const clipped = [...th.querySelectorAll<HTMLElement>("*")]
          .filter((el) => el.checkVisibility() && getComputedStyle(el).overflow !== "visible")
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.textContent);
        // Where the text itself ends and starts (a block's box can be narrower than its text).
        const textBox = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        };
        const words = [...th.querySelectorAll<HTMLElement>("b, small")].filter((el) => el.checkVisibility());
        return {
          clipped,
          symbol: th.querySelector("b")!.textContent,
          gap: textBox(tr.querySelector("td")!).left - Math.max(...words.map((el) => textBox(el).right)),
        };
      });
      expect(m.clipped, `${m.symbol} at ${width}`).toEqual([]);
      expect(m.gap, `${m.symbol} at ${width}: room before the value`).toBeGreaterThanOrEqual(8);
    }
  }
});
