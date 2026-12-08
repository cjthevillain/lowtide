import { JUP_MINT, TEST_WALLET, expect, expectNoSeriousA11y, sideways, test } from "../fixtures";
import { mockLanding, unexpected } from "../support/landing-mock";

/**
 * Every shell route: path, its h1 and, for the data routes, what the page shows when the API answers as it does in CI
 * (live data off: every data route answers 503 "a source is down", never made-up numbers).
 */
const ROUTES: [string, RegExp, RegExp | null][] = [
  ["/", /^What’s your wallet really worth\?$/, null],
  [`/w/${TEST_WALLET}`, /^Wallet$/, /are down right now.*This is not the same as no buyers/s],
  ["/w/example-basket", /^Example basket$/, /are down right now.*This is not the same as no buyers/s],
  [`/w/${TEST_WALLET}/t/${JUP_MINT}`, /^Token$/, /are down right now.*This is not the same as no buyers/s],
  ["/check", /^Check before you buy$/, null],
  ["/watch", /^Watch$/, null],
  ["/how", /^How we calculate$/, null],
];

test.describe("shell routes", () => {
  for (const [path, h1, down] of ROUTES) {
    test(`${path} renders its title, its empty or source-down state and the CoinGecko credit, with no serious a11y issues`, async ({
      page,
      errors,
    }) => {
      // The landing's live example is served from the test fixture (see landing-mock.ts).
      if (path === "/") await mockLanding(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
      await expect(page).toHaveTitle(/Lowtide/);
      const credit = page.getByTestId("attribution").locator("visible=true").first();
      await expect(credit).toContainText("Powered by CoinGecko API");
      await expect(credit.getByRole("link", { name: "CoinGecko API" })).toHaveAttribute(
        "href",
        "https://www.coingecko.com/en/api",
      );
      if (path === "/check") {
        // Check's starting screen: the ask card, and lists that say they are not available (live data off).
        await expect(page.getByTestId("ask-card")).toBeVisible();
        await expect(page.getByTestId("market-unavailable").locator("visible=true").first()).toHaveText(
          "Not available right now",
        );
      } else if (path === "/watch") {
        // No wallet in view: pick one, what alerts look like, and the starting rules.
        await expect(page.getByTestId("watch-pick")).toBeVisible();
      } else if (path !== "/how" && path !== "/") await expect(page.getByTestId("empty-state")).toBeVisible();
      if (down) {
        // The API's 503 is its own state with Try again: never a 0, never "No buyers".
        await expect(page.getByTestId("empty-state")).toContainText(down);
        await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
        await expect(page.getByTestId("hero-value")).toHaveCount(0);
      }
      await expectNoSeriousA11y(page);
      // Only the mocked 429 and 503 answers may log an error on the landing; nothing else may.
      expect(path === "/" ? unexpected(errors) : errors).toEqual([]);
    });
  }

  test("bad wallet address shows the plain error state", async ({ page, isMobile }) => {
    await page.goto("/w/not-a-wallet");
    await expect(page.getByText("That is not a Solana address")).toBeVisible();
    await expect(page.getByRole("button", { name: "Check another wallet" })).toBeVisible();
    // The Wallet tab never points at an address that is not one: with no wallet opened yet, it opens Check a wallet.
    const wallet = page.getByRole("button", { name: "Wallet", exact: true }).locator("visible=true").first();
    await expect(wallet).toHaveAttribute("aria-haspopup", "dialog");
    await expect(page.getByRole("link", { name: "Wallet", exact: true })).toHaveCount(0);
    if (isMobile) return;
    // The sidebar never shows the bad address as the wallet in view (it showed "not-…llet, Read-only").
    const sidebar = page.getByRole("complementary", { name: "Sidebar" });
    await expect(sidebar.getByRole("button", { name: "Check a wallet" })).toBeVisible();
    await expect(sidebar.getByTestId("sidebar-wallet")).toHaveCount(0);
  });

  test("unknown page is a real 404, in the site shell: nav, mark, heading, line, Go home and the example", async ({
    page,
  }) => {
    for (const path of ["/no-such-page", "/w/example-basket/t/x/y"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
      await expect(page).toHaveTitle("Page not found · Lowtide");
      await expect(page.getByRole("navigation", { name: "Site" })).toBeVisible();
      await expect(page.getByRole("complementary", { name: "Sidebar" })).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Tabs" })).toHaveCount(0);
      const main = page.getByTestId("site-state");
      await expect(main.getByRole("heading", { level: 1 })).toHaveText("Page not found");
      await expect(main.locator("svg").first()).toHaveAttribute("width", "72");
      await expect(main.locator("p")).toHaveText("Check the link, or start again from the home page.");
      await expect(main.getByRole("link", { name: "Go home" })).toHaveAttribute("href", "/");
      await expect(main.getByRole("link", { name: "Try the example basket" })).toHaveAttribute(
        "href",
        "/w/example-basket",
      );
    }
    await expectNoSeriousA11y(page);
  });

  test("the 404 follows the site theme, at 390 and 1440, with no sideways scroll from 320 to 1920", async ({
    browser,
  }) => {
    for (const theme of ["light", "dark"] as const) {
      const ctx = await browser.newContext({ colorScheme: theme });
      await ctx.addInitScript((t) => localStorage.setItem("lowtide-theme", t), theme);
      const page = await ctx.newPage();
      await page.goto("/no-such-page");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const [bg, ink] = await page
        .getByTestId("site-state")
        .locator("h1")
        .evaluate((h) => [getComputedStyle(document.body).backgroundColor, getComputedStyle(h).color]);
      expect(bg, `${theme}: the page has the site background`).not.toBe(ink);
      for (const width of [320, 390, 768, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const over = await sideways(page);
        expect(over, `${theme} ${width} px: no sideways scroll`).toBeLessThanOrEqual(0);
        if (width === 390 || width === 1440) await expectNoSeriousA11y(page);
      }
      await ctx.close();
    }
  });
});

test.describe("layout chrome", () => {
  test("phone: bottom tab bar with Wallet, Check, Watch; no sidebar", async ({ page }, info) => {
    test.skip(!info.project.name.startsWith("mobile"), "phone layout");
    await page.goto("/check");
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole("listitem")).toHaveText(["Wallet", "Check", "Watch"]);
    // No wallet in view yet: Wallet opens Check a wallet (a button), the others are links.
    await expect(tabs.getByRole("button", { name: "Wallet" })).toHaveAttribute("aria-haspopup", "dialog");
    await expect(tabs.getByRole("link")).toHaveText(["Check", "Watch"]);
    await expect(tabs.getByRole("link", { name: "Check" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("complementary", { name: "Sidebar" })).toBeHidden();
    await tabs.getByRole("link", { name: "Watch" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Watch");
  });

  test("desktop: sidebar from 1024 px with the three destinations, How we calculate as the header ?; no tab bar", async ({
    page,
  }, info) => {
    test.skip(info.project.name !== "desktop", "desktop layout");
    await page.goto(`/w/${TEST_WALLET}`);
    const side = page.getByRole("complementary", { name: "Sidebar" });
    await expect(side).toBeVisible();
    await expect(side.getByRole("navigation", { name: "Main" }).getByRole("link")).toHaveText([
      "Wallet",
      "Check",
      "Watch",
    ]);
    await expect(side.getByRole("link", { name: "Wallet" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("navigation", { name: "Tabs" })).toBeHidden();
    await expect(side.getByRole("link", { name: "How we calculate" })).toHaveCount(0);
    await page.getByRole("link", { name: "How we calculate" }).locator("visible=true").click();
    await expect(page).toHaveURL(/\/#how-we-calculate$/);
    await expect(page.getByRole("heading", { name: "Three numbers. Nothing hidden." })).toBeInViewport();
  });

  test("the Wallet tab returns to the wallet in view", async ({ page }) => {
    await page.goto(`/w/${TEST_WALLET}/t/${JUP_MINT}`);
    const wallet = page.getByRole("link", { name: "Wallet", exact: true }).locator("visible=true").first();
    await expect(wallet).toHaveAttribute("href", `/w/${TEST_WALLET}`);
  });

  test("tabular figures are on and Geist is the font", async ({ page }) => {
    await page.goto("/w/not-a-wallet");
    const body = await page.evaluate(() => {
      const { fontVariantNumeric, fontFamily } = getComputedStyle(document.body);
      return { fontVariantNumeric, fontFamily };
    });
    expect(body.fontVariantNumeric).toContain("tabular-nums");
    expect(body.fontFamily).toMatch(/^"?Geist"?/);
  });
});

test.describe("API (live data is off in CI)", () => {
  test("answers contract-valid errors, never made-up numbers, and health is up", async ({ request }) => {
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true, name: "lowtide" });
    const wallet = await request.get(`/api/wallet/${TEST_WALLET}`);
    expect(wallet.status()).toBe(503);
    expect((await wallet.json()).error.code).toBe("upstream_unavailable");
    expect((await request.get("/api/wallet/nope")).status()).toBe(400);
    expect((await request.get(`/api/token/${JUP_MINT}`)).status()).toBe(400);
    expect((await request.get(`/api/token/${JUP_MINT}?address=${TEST_WALLET}`)).status()).toBe(503);
    expect((await request.get("/api/check")).status()).toBe(400);
    expect((await request.get(`/api/check?mint=${JUP_MINT}&usd=500`)).status()).toBe(503);
  });

  test("the token lab is not served in production", async ({ page }) => {
    const res = await page.goto("/lab/tokens");
    expect(res?.status()).toBe(404);
  });
});

test.describe("the offline page", () => {
  test.skip(({ isMobile }) => isMobile, "one window per theme, resized");

  const picks: [stored: "light" | "dark" | "auto" | null, device: "light" | "dark", shown: "light" | "dark"][] = [
    ["light", "dark", "light"],
    ["dark", "light", "dark"],
    [null, "light", "dark"],
    [null, "dark", "dark"],
    ["auto", "light", "light"],
    ["auto", "dark", "dark"],
  ];
  for (const [stored, device, shown] of picks)
    test(`follows the saved theme (${stored ?? "none"}, device ${device}): ${shown}`, async ({ browser }) => {
      const ctx = await browser.newContext({ colorScheme: device });
      if (stored) await ctx.addInitScript((t) => localStorage.setItem("lowtide-theme", t), stored);
      const page = await ctx.newPage();
      const res = await page.goto("/offline.html");
      expect(res?.status()).toBe(200);
      if (shown === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
      else await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("You are offline");
      await expect(page.locator(`img.lk-${shown}`)).toBeVisible();
      await expect(page.locator(`img.lk-${shown === "dark" ? "light" : "dark"}`)).toBeHidden();
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expect(bg).toBe(shown === "dark" ? "rgb(12, 13, 16)" : "rgb(250, 250, 247)");
      const bars = await page.evaluate(() =>
        [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => [
          m.getAttribute("content"),
          (m as HTMLMetaElement).media,
        ]),
      );
      for (const bar of bars) expect(bar).toEqual([shown === "dark" ? "#0C0D10" : "#FAFAF7", ""]);
      for (const width of [320, 390, 1440, 1920]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await sideways(page)).toBeLessThanOrEqual(0);
        if (width === 390 || width === 1440) await expectNoSeriousA11y(page);
      }
      await ctx.close();
    });

  test("the service worker keeps what the offline page loads", async ({ request }) => {
    const sw = await (await request.get("/sw.js")).text();
    for (const path of ["/offline.html", "/offline-theme.js", "/brand/lockup-ink.svg", "/brand/lockup-flat.svg"]) {
      expect(sw, path).toContain(`"${path}"`);
      expect((await request.get(path)).status(), path).toBe(200);
    }
    expect(sw).toContain(`const VERSION = "lowtide-static-v5";`);
  });
});
