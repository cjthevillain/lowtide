/**
 * The "How we calculate" link on every app page: at the foot below 1024 px, above the Appearance row in its lane, a
 * 44 px target that lands on the landing's S8 (/#how-we-calculate); from 1024 px a "?" at the right of the page's
 * header has it instead. Every /api answer is a
 * route mock with TEST DATA from app-data.ts.
 */
import { TEST_WALLET, expect, sideways, test } from "../fixtures";
import { exampleReport, marketLists, tokenDetail, walletReport, watchConfig } from "../support/app-data";
import { mockMarketLists, mockToken, mockWallet } from "../support/app-mock";
import { mockWatchApi } from "../support/watch-mock";

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

test.describe("How we calculate at the foot of every app page", () => {
  test("below 1024 px: above the Appearance row, 4 px apart, in the row’s lane; links to the landing’s S8", async ({
    page,
    errors,
  }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "below 1024 px only");
    test.setTimeout(90_000);
    await mockWallet(page, TEST_WALLET, walletReport());
    await mockToken(page, mintOf("TED"), tokenDetail(walletReport(), "TED"));
    await mockMarketLists(page, marketLists());
    await mockWatchApi(page, { config: watchConfig() });
    const pages: [string, string][] = [
      [`/w/${TEST_WALLET}`, "hero-value"],
      [`/w/${TEST_WALLET}/t/${mintOf("TED")}`, "token-view"],
      [`/w/${TEST_WALLET}/holdings`, "foot-how"],
      ["/check", "ask-card"],
      ["/watch", "appearance-row"],
    ];
    for (const [width, height] of [
      [390, 844],
      [320, 568],
    ]) {
      await page.setViewportSize({ width: width!, height: height! });
      for (const [path, ready] of pages) {
        await page.goto(path);
        await expect(page.getByTestId(ready).locator("visible=true").first(), path).toBeVisible();
        const link = page.getByTestId("foot-how");
        await expect(link, path).toBeVisible();
        await expect(link).toHaveText("How we calculate");
        await expect(link).toHaveAttribute("href", "/#how-we-calculate");
        await expect(link).toHaveCSS("font-size", "15px");
        await expect(link).toHaveCSS("font-weight", "600");
        expect(await link.locator("svg").getAttribute("width")).toBe("18");
        const l = (await link.boundingBox())!;
        const row = (await page.getByTestId("appearance-row").boundingBox())!;
        expect(Math.round(l.height), path).toBeGreaterThanOrEqual(44);
        expect(Math.round(row.y - (l.y + l.height)), `${path}: 4 px above the row`).toBe(4);
        expect(Math.round(l.x), `${path}: the row's 16 px lane`).toBe(Math.round(row.x));
        expect(Math.round(row.x)).toBe(16);
        expect(await sideways(page)).toBe(0);
      }
    }
    // It lands on the landing at S8 (no app foot there).
    await page.goto("/check");
    await page.getByTestId("foot-how").click();
    await expect(page).toHaveURL(/\/#how-we-calculate$/);
    await expect(page.getByRole("heading", { name: "Three numbers. Nothing hidden." })).toBeInViewport();
    await expect(page.getByTestId("appearance-row")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("from 1024 px: a 44 px ? at the right end of every page's header (beside Share on the wallet), named on hover", async ({
    page,
    errors,
  }, info) => {
    test.skip(info.project.name !== "desktop", "from 1024 px");
    test.setTimeout(90_000);
    await mockWallet(page, TEST_WALLET, walletReport());
    await mockToken(page, mintOf("TED"), tokenDetail(walletReport(), "TED"));
    await mockMarketLists(page, marketLists());
    await mockWatchApi(page, { config: watchConfig() });
    const pages: [string, string][] = [
      [`/w/${TEST_WALLET}`, "hero-value"],
      [`/w/${TEST_WALLET}/t/${mintOf("TED")}`, "token-view"],
      ["/check", "ask-card"],
      ["/watch", "appearance-sidebar"],
    ];
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [path, ready] of pages) {
        await page.goto(path);
        await expect(page.getByTestId(ready).locator("visible=true").first(), path).toBeVisible();
        await expect(page.getByTestId("foot-how")).toBeHidden();
        await expect(
          page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "How we calculate" }),
        ).toHaveCount(0);
        const help = page.getByTestId("help-how").locator("visible=true");
        await expect(help, path).toHaveCount(1);
        await expect(help).toHaveAccessibleName("How we calculate");
        await expect(help).toHaveAttribute("href", "/#how-we-calculate");
        const b = (await help.boundingBox())!;
        expect([Math.round(b.width), Math.round(b.height)], path).toEqual([44, 44]);
        expect(Math.round(width - (b.x + b.width)), `${path}: in the content's 32 px right lane`).toBe(32);
        expect(b.y, `${path}: in the header row`).toBeLessThan(80);
        expect(await sideways(page)).toBe(0);
      }
    }
    // On the wallet it sits just right of Share, on the same line, and its name shows under it, clear of Share.
    await page.goto(`/w/${TEST_WALLET}`);
    const share = page.getByRole("button", { name: /^Share/ }).locator("visible=true");
    const help = page.getByTestId("help-how").locator("visible=true");
    await expect(share).toBeVisible();
    const s = (await share.boundingBox())!;
    const h = (await help.boundingBox())!;
    expect(Math.round(h.x - (s.x + s.width)), "12 px right of Share").toBe(12);
    expect(Math.abs(h.y + h.height / 2 - (s.y + s.height / 2))).toBeLessThanOrEqual(1);
    const name = help.getByText("How we calculate");
    await expect(name).toHaveCSS("opacity", "0");
    await help.hover();
    await expect(name).toHaveCSS("opacity", "1");
    const n = (await name.boundingBox())!;
    expect(n.y, "the name opens under the button").toBeGreaterThanOrEqual(h.y + h.height);
    await help.click();
    await expect(page).toHaveURL(/\/#how-we-calculate$/);
    await expect(page.getByRole("heading", { name: "Three numbers. Nothing hidden." })).toBeInViewport();
    await expect(page.getByTestId("help-how")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
