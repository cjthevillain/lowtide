/**
 * Check's verdict, "What we see": the headline, the lines that stand out, the other checks folded under them (open
 * from 1280 px in a window 900 px tall or more), the rule and the credit; at the top of the right column from 1280 px,
 * under the token picker below that. TEST DATA: token info built by app-data.ts from the recorded CoinGecko answers of 2 Dec 2026, with the
 * engine's own checks (TED: a young pool, a 72% move, the top 10 and the creator; DELIA: nothing stands out).
 */
import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11y, sideways, startWithPick, test } from "../fixtures";
import { apiError, exampleReport, roundTrip, tokenInfo } from "../support/app-data";
import { mockCheck, mockTokenInfo } from "../support/app-mock";
import { TOKEN_CHECK_RULES_TEXT } from "../../src/contracts/rules";
import type { TokenInfo } from "../../src/contracts";

const mintOf = (s: string) => exampleReport().holdings.find((h) => h.token.symbol === s)!.token.mint;
const TED = mintOf("TED");
const DELIA = mintOf("DELIA");
const JUP = mintOf("JUP");
/** Below 1280 px the verdict sits under the token picker, folded. */
const isNarrow = (page: Page) => page.viewportSize()!.width < 1280;
/** The other checks start folded below 1280 px, and from 1280 px in a window under 900 px tall. */
const folded = (width: number, height: number) => width < 1280 || height < 900;
const startsFolded = (page: Page) => folded(page.viewportSize()!.width, page.viewportSize()!.height);
const shown = (page: Page, id: string) => page.getByTestId(id).locator("visible=true");

async function open(page: Page, mint: string, info: TokenInfo, delayMs = 0) {
  await mockTokenInfo(page, mint, info, delayMs);
  // The amount step, before Review (a link without an amount would be quoted at $100 at once).
  await page.goto(`/check?mint=${mint}&step=amount`);
}

test.describe("Check: what we see", () => {
  test("four things stand out: their lines, the other three checks, the rule and the credit", async ({
    page,
    errors,
  }) => {
    const info = tokenInfo("TED");
    await open(page, TED, info);
    const card = shown(page, "check-verdict");
    await expect(card).toHaveCount(1);
    await expect(card.getByRole("heading", { name: "What we see" })).toBeVisible();
    await expect(card).toContainText("7 checks");
    await expect(card.getByTestId("verdict-headline")).toHaveText("4 things stand out");
    await expect(card.getByTestId("verdict-lines").locator("li")).toHaveText([
      "The largest pool opened 5 hours ago.",
      "The price is up 72% in the last 24 hours.",
      "The top 10 wallets hold 98% of the supply.",
      "The creator holds 95% of the supply.",
    ]);
    const fold = card.locator("details");
    await expect(fold.locator("summary")).toHaveText("The other 3 checks");
    // Open from 1280 px in a tall window, folded otherwise until tapped.
    if (startsFolded(page)) {
      await expect(fold).not.toHaveAttribute("open");
      await fold.locator("summary").click();
    }
    await expect(fold).toHaveAttribute("open");
    const facts = info.verdict!.checks.filter((c) => !c.standsOut);
    await expect(card.getByTestId("verdict-checks").locator("dt")).toHaveText(facts.map((c) => c.label));
    await expect(card.getByTestId("verdict-checks").locator("dd")).toHaveText(facts.map((c) => c.value!));
    await expect(fold).toContainText(TOKEN_CHECK_RULES_TEXT);
    await expect(card.getByTestId("attribution")).toContainText("Powered by CoinGecko API");
    await expect(card.getByTestId("attribution")).toContainText(
      /Token settings: Solana · as of (\d+ Dec, )?\d\d:\d\d \(2 Dec 2026, \d\d:\d\d UTC\)/,
    );
    // The lines left About this token: the verdict replaces them.
    await expect(shown(page, "token-info")).toBeVisible();
    await expect(page.getByTestId("token-info-reasons")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("where it sits: the right column's top from 1280 px, between the picker and About below that", async ({
    page,
  }) => {
    await open(page, TED, tokenInfo("TED"));
    const box = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!;
    const verdict = await box(shown(page, "check-verdict"));
    const about = await box(shown(page, "token-info"));
    if (isNarrow(page)) {
      const picker = await box(shown(page, "token-card"));
      expect(verdict.y).toBeGreaterThan(picker.y + picker.height - 1);
      expect(about.y).toBeGreaterThan(verdict.y + verdict.height - 1);
      expect(Math.round(verdict.width)).toBe(Math.round(about.width));
      return;
    }
    const roundTrip = await box(page.locator('section[aria-label="Round trip"]'));
    const amount = await box(page.locator('section[aria-label="Amount"]'));
    expect(verdict.x).toBeGreaterThan(amount.x + amount.width);
    expect(Math.round(verdict.y)).toBe(Math.round(amount.y));
    // 24 px between the verdict and the placeholder card, which is now just its own padding.
    expect(Math.round(roundTrip.y - (verdict.y + verdict.height))).toBe(24);
    await expect(page.locator('section[aria-label="Round trip"] p')).toHaveCSS("padding-top", "0px");
  });

  test("nothing stands out: the headline says so and all seven checks sit in the fold", async ({ page }) => {
    await open(page, DELIA, tokenInfo("DELIA"));
    const card = shown(page, "check-verdict");
    await expect(card.getByTestId("verdict-headline")).toHaveText("Nothing stands out");
    await expect(card.getByTestId("verdict-lines")).toHaveCount(0);
    await expect(card.locator("summary")).toHaveText("See the 7 checks");
    await expect(card.getByTestId("verdict-checks").locator("dt")).toHaveCount(7);
  });

  test("a fact that could not be read says Not available and does not count (test data)", async ({ page }) => {
    // TEST DATA: TED's info with its holder facts unknown, as the engine sends them when CoinGecko has none.
    const info = tokenInfo("TED");
    const unknown = new Set(["top10", "creator"]);
    info.verdict = {
      checks: info.verdict!.checks.map((c) => (unknown.has(c.id) ? { ...c, value: null, standsOut: false } : c)),
      standsOut: info.verdict!.standsOut - 2,
    };
    info.reasons = info.reasons.filter((r) => r.code !== "top10" && r.code !== "creator_share");
    await open(page, TED, info);
    const card = shown(page, "check-verdict");
    await expect(card.getByTestId("verdict-headline")).toHaveText("2 things stand out");
    if (startsFolded(page)) await card.locator("summary").click();
    await expect(card.locator("details")).toHaveAttribute("open");
    const rows = card.getByTestId("verdict-checks");
    await expect(rows.locator("div", { hasText: "Top 10 wallets" }).locator("dd")).toHaveText("Not available");
    await expect(rows.locator("div", { hasText: "Creator" }).locator("dd")).toHaveText("Not available");
    await expect(card.getByTestId("verdict-lines")).not.toContainText("supply");
  });

  test("loading shows the card's shape; a failed token info hides it and About says why", async ({ page }) => {
    await open(page, TED, tokenInfo("TED"), 1500);
    await expect(shown(page, "check-verdict-loading")).toBeVisible();
    await expect(shown(page, "check-verdict")).toBeVisible();
    await expect(page.getByTestId("check-verdict-loading")).toHaveCount(0);

    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mockTokenInfo(page, DELIA, apiError.notAToken);
    await page.goto(`/check?mint=${DELIA}`);
    await expect(shown(page, "empty-state")).toContainText("That’s not a token address");
    await expect(page.getByTestId("check-verdict")).toHaveCount(0);
    await expect(page.getByTestId("check-verdict-loading")).toHaveCount(0);
  });
});

test.describe("Check: what we see fits every width", () => {
  test.skip(({ isMobile }) => isMobile, "one run walks the widths");
  test("no sideways scroll from 320 to 1920 px, light and dark", async ({ page }) => {
    await mockTokenInfo(page, TED, tokenInfo("TED"));
    await startWithPick(page, "auto");
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/check?mint=${TED}`);
        await expect(shown(page, "check-verdict")).toBeVisible();
        const over = await sideways(page);
        expect(over, `${width} px, ${colorScheme}`).toBeLessThanOrEqual(0);
      }
    }
  });
});

test.describe("Check: a flagged line that wraps keeps its dot on its first line", () => {
  test.skip(({ isMobile }) => isMobile, "one run walks the widths");
  test("the dot sits on the first line of a long row; a one-line row stays 44 px", async ({ page }) => {
    // TEST DATA: TED's info with its first line worded as a lookalike line, the longest line the engine writes.
    const info = tokenInfo("TED");
    info.reasons[0] = {
      ...info.reasons[0]!,
      tone: "bad",
      text: "Same symbol as Pepe (PEPE), a bigger coin that CoinGecko lists with no Solana address.",
    };
    await mockTokenInfo(page, TED, info);
    let mostLines = 0;
    for (const width of [320, 390, 1024, 1279, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/check?mint=${TED}`);
      const items = shown(page, "check-verdict").getByTestId("verdict-lines").locator("li");
      await expect(items).toHaveCount(4);
      const rows = await items.evaluateAll((lis) =>
        lis.map((li) => {
          const dot = li.querySelector("span")!.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(li);
          range.setStartAfter(li.querySelector("span")!);
          const tops = [...new Set([...range.getClientRects()].map((r) => Math.round(r.top)))].sort((a, b) => a - b);
          return {
            dotTop: dot.top,
            dotMid: dot.top + dot.height / 2,
            firstTop: tops[0]!,
            lines: tops.length,
            height: li.getBoundingClientRect().height,
          };
        }),
      );
      for (const [i, r] of rows.entries()) {
        // The 8 px dot sits in the middle of the first 20 px line: 6 px under the line's top.
        expect(
          Math.abs(r.dotTop - r.firstTop - 6),
          `${width} px, line ${i}: dot on the first line`,
        ).toBeLessThanOrEqual(2);
        if (r.lines === 1) expect(Math.round(r.height), `${width} px, line ${i}: one-line row`).toBe(44);
      }
      mostLines = Math.max(mostLines, rows[0]!.lines);
    }
    // The long line wraps to three lines or more somewhere in the walk, so the check above means something.
    expect(mostLines).toBeGreaterThanOrEqual(3);
    // The open fold's rows (1440 px, the last width): 44 px each, the dot on the first line.
    const checks = await shown(page, "check-verdict")
      .getByTestId("verdict-checks")
      .locator(":scope > div")
      .evaluateAll((rows) =>
        rows.map((row) => ({
          height: row.getBoundingClientRect().height,
          dotTop: row.querySelector("span")!.getBoundingClientRect().top,
          textTop: row.querySelector("dt")!.getBoundingClientRect().top,
        })),
      );
    expect(checks.length).toBeGreaterThan(0);
    for (const r of checks) {
      expect(Math.round(r.height)).toBe(44);
      expect(Math.abs(r.dotTop - r.textTop - 6)).toBeLessThanOrEqual(2);
    }
  });
});

test.describe("Check: where the verdict sits, and whether it starts open", () => {
  test.skip(({ isMobile }) => isMobile, "one run walks the sizes");
  const sizes: [number, number][] = [
    [1024, 900],
    [1279, 900],
    [1280, 900],
    [1280, 720],
    [1440, 790],
    [1440, 810],
    [1440, 900],
    [1920, 1080],
  ];
  for (const [width, height] of sizes) {
    const shut = folded(width, height);
    test(`${width}×${height}: ${width < 1280 ? "under the picker" : "the right column's top"}, ${shut ? "folded" : "open"}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await open(page, TED, tokenInfo("TED"));
      const card = shown(page, "check-verdict");
      await expect(card).toHaveCount(1);
      // One card in the page's flow at each size: the other copies (the phone result's among them) are not shown, so
      // they take no room.
      await expect(page.getByTestId("check-verdict")).toHaveCount(4);
      const box = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!;
      const verdict = await box(card);
      const amount = await box(page.locator('section[aria-label="Amount"]'));
      const picker = await box(shown(page, "token-card"));
      const about = await box(shown(page, "token-info"));
      if (shut) await expect(card.locator("details")).not.toHaveAttribute("open");
      else await expect(card.locator("details")).toHaveAttribute("open");
      // Folded, the headline and the flagged lines still show, in the same order.
      await expect(card.getByTestId("verdict-headline")).toHaveText("4 things stand out");
      await expect(card.getByTestId("verdict-lines").locator("li")).toHaveCount(4);
      await expect(card.getByTestId("verdict-lines")).toBeVisible();
      if (width < 1280) {
        // Inside the left column, between the picker and About this token, as wide as About.
        expect(verdict.x).toBeGreaterThanOrEqual(amount.x);
        expect(verdict.x + verdict.width).toBeLessThanOrEqual(amount.x + amount.width + 0.5);
        expect(verdict.y).toBeGreaterThan(picker.y + picker.height - 1);
        expect(about.y).toBeGreaterThan(verdict.y + verdict.height - 1);
        expect(Math.round(verdict.width)).toBe(Math.round(about.width));
      } else {
        expect(verdict.x).toBeGreaterThan(amount.x + amount.width);
        expect(Math.round(verdict.y)).toBe(Math.round(amount.y));
        // The wide card's padding either way.
        await expect(card).toHaveCSS("padding-top", "24px");
      }
      const over = await sideways(page);
      expect(over).toBeLessThanOrEqual(0);
    });
  }
});

test.describe("Check: the verdict's skeleton holds its place", () => {
  test.skip(({ isMobile }) => isMobile, "desktop width");
  for (const [width, height] of [
    [1440, 900],
    [1440, 810],
  ] as const) {
    test(`${width}×${height}: the skeleton is the one-line card's height (${height < 900 ? "folded" : "open"}), the round trip does not move, no layout shift`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        const w = window as unknown as { __cls: number };
        w.__cls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[])
            if (!e.hadRecentInput) w.__cls += e.value;
        }).observe({ type: "layout-shift", buffered: true });
      });
      // JUP: one thing stands out, the usual case.
      const info = tokenInfo("JUP");
      expect(info.reasons).toHaveLength(1);
      await open(page, JUP, info, 1500);
      const roundTrip = page.locator('section[aria-label="Round trip"]');
      const skeleton = shown(page, "check-verdict-loading");
      await expect(skeleton).toBeVisible();
      const before = { card: (await skeleton.boundingBox())!, roundTrip: (await roundTrip.boundingBox())! };
      await expect(shown(page, "check-verdict")).toBeVisible();
      const after = {
        card: (await shown(page, "check-verdict").boundingBox())!,
        roundTrip: (await roundTrip.boundingBox())!,
      };
      expect(Math.round(before.card.height)).toBe(Math.round(after.card.height));
      expect(Math.round(before.roundTrip.y)).toBe(Math.round(after.roundTrip.y));
      expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0);
    });
  }
});

test("a result has one What we see: the round trip's own line is not repeated, its other lines sit under the table", async ({
  page,
  errors,
}) => {
  await mockTokenInfo(page, DELIA, tokenInfo("DELIA"));
  const rt = roundTrip(100);
  const at = rt.snapshotAt;
  // TEST DATA: the engine's round-trip line (it repeats the headline) and a transfer fee line.
  rt.reasons = [
    {
      code: "round_trip",
      tone: "good",
      text: "$100 in comes back as $95.03 (95.0%), if the price stays the same.",
      source: "jupiter",
      at,
    },
    {
      code: "transfer_fee",
      tone: "warn",
      text: "This token charges a 2% fee on every transfer.",
      source: "solana_rpc",
      at,
    },
  ];
  await mockCheck(page, rt);
  await page.goto(`/check?mint=${DELIA}&usd=100`);
  const result = page.getByTestId("round-trip");
  await expect(result).toBeVisible();
  await expect(result).not.toContainText("comes back as");
  await expect(result.getByRole("heading", { name: "What we see" })).toHaveCount(0);
  await expect(result.getByTestId("round-trip-lines").locator("li")).toHaveText([
    "This token charges a 2% fee on every transfer.",
  ]);
  await expect(page.getByRole("heading", { name: "What we see" }).locator("visible=true")).toHaveCount(1);
  await expectNoSeriousA11y(page);
  expect(errors).toEqual([]);
});
