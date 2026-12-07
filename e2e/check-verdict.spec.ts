/**
 * Check's verdict, "What we see": the headline, the lines that stand out, the other checks folded under them (open
 * from 1024 px), the rule and the credit; at the top of the right column on a desktop, under the token picker on a
 * phone. TEST DATA: token info built by app-data.ts from the recorded CoinGecko answers of 2 Dec 2026, with the
 * engine's own checks (TED: a young pool, a 72% move, the top 10 and the creator; DELIA: nothing stands out).
 */
import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11y, test } from "./fixtures";
import { apiError, exampleReport, tokenInfo } from "./app-data";
import { mockTokenInfo } from "./app-mock";
import { TOKEN_CHECK_RULES_TEXT } from "../src/contracts/rules";
import type { TokenInfo } from "../src/contracts";

const mintOf = (s: string) => exampleReport().holdings.find((h) => h.token.symbol === s)!.token.mint;
const TED = mintOf("TED");
const DELIA = mintOf("DELIA");
const isPhone = (page: Page) => page.viewportSize()!.width < 1024;
const shown = (page: Page, id: string) => page.getByTestId(id).locator("visible=true");

async function open(page: Page, mint: string, info: TokenInfo, delayMs = 0) {
  await mockTokenInfo(page, mint, info, delayMs);
  await page.goto(`/check?mint=${mint}`);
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
    // Open from 1024 px, folded on a phone until tapped.
    if (isPhone(page)) {
      await expect(fold).not.toHaveAttribute("open");
      await fold.locator("summary").click();
    }
    await expect(fold).toHaveAttribute("open");
    const facts = info.verdict!.checks.filter((c) => !c.standsOut);
    await expect(card.getByTestId("verdict-checks").locator("dt")).toHaveText(facts.map((c) => c.label));
    await expect(card.getByTestId("verdict-checks").locator("dd")).toHaveText(facts.map((c) => c.value!));
    await expect(fold).toContainText(TOKEN_CHECK_RULES_TEXT);
    await expect(card.getByTestId("attribution")).toContainText("Powered by CoinGecko API");
    await expect(card.getByTestId("attribution")).toContainText("Token settings: Solana · as of 2 Dec 2026, ");
    // The lines left About this token: the verdict replaces them.
    await expect(shown(page, "token-info")).toBeVisible();
    await expect(page.getByTestId("token-info-reasons")).toHaveCount(0);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
  });

  test("where it sits: the right column's top on a desktop, between the picker and About on a phone", async ({
    page,
  }) => {
    await open(page, TED, tokenInfo("TED"));
    const box = async (loc: ReturnType<Page["locator"]>) => (await loc.boundingBox())!;
    const verdict = await box(shown(page, "check-verdict"));
    const about = await box(shown(page, "token-info"));
    if (isPhone(page)) {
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
    if (isPhone(page)) await card.locator("summary").click();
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
    await expect(shown(page, "empty-state")).toContainText("That address is not a token.");
    await expect(page.getByTestId("check-verdict")).toHaveCount(0);
    await expect(page.getByTestId("check-verdict-loading")).toHaveCount(0);
  });
});

test.describe("Check: what we see fits every width", () => {
  test.skip(({ isMobile }) => isMobile, "one run walks the widths");
  test("no sideways scroll from 320 to 1920 px, light and dark", async ({ page }) => {
    await mockTokenInfo(page, TED, tokenInfo("TED"));
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const width of [320, 360, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/check?mint=${TED}`);
        await expect(shown(page, "check-verdict")).toBeVisible();
        const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(over, `${width} px, ${colorScheme}`).toBeLessThanOrEqual(0);
      }
    }
  });
});
