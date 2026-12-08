/**
 * The share page in the landing's look, and the cards it posts. The page wears the landing's nav (its four section
 * links, no theme button), its footer, its dark colours and its light pill, always dark. The social cards come in
 * their two sizes, each share card with the CoinGecko credit (ShareCardArt.test.ts checks the words on each card).
 */
import type { APIRequestContext } from "@playwright/test";
import { expect, startWithPick, test } from "../fixtures";

/** A PNG's size, from its header. */
async function pngSize(request: APIRequestContext, url: string) {
  const res = await request.get(url);
  expect(res.status(), url).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  const b = await res.body();
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

test.describe("share page in the landing's look", () => {
  test("the landing's nav without a theme button, its footer, dark colours and light pill", async ({
    page,
    errors,
  }) => {
    await startWithPick(page, "light");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.goto("/s/72");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is 72% real.");

    const nav = page.getByRole("navigation", { name: "Site" });
    // The section links (shown from 1024; the phone nav keeps the logo and Connect wallet).
    const links = nav.locator(".sg-nav-links a");
    await expect(links).toHaveText(["How it works", "Features", "How we calculate", "Questions"]);
    await expect(links.nth(0)).toHaveAttribute("href", "/#how-it-works");
    await expect(links.nth(1)).toHaveAttribute("href", "/#features");
    await expect(links.nth(2)).toHaveAttribute("href", "/#how-we-calculate");
    await expect(links.nth(3)).toHaveAttribute("href", "/#faq");
    await expect(page.locator(".sg-theme")).toHaveCount(0);
    await expect(page.getByTestId("s11")).toBeVisible();
    await expect(page.getByTestId("tide-now")).toHaveCount(0);

    // Dark in a light device: the page, the text and the light pill.
    const root = page.locator(".sg");
    await expect(root).toHaveCSS("background-color", "rgb(12, 13, 16)");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("color", "rgb(243, 244, 241)");
    await expect(page.locator(".sp-lead")).toHaveCSS("color", "rgb(201, 205, 212)");
    const pill = page.getByRole("link", { name: "What’s yours?" });
    await expect(pill).toHaveCSS("background-color", "rgb(243, 244, 241)");
    await expect(pill).toHaveCSS("color", "rgb(12, 13, 16)");
    await expect(page.getByTestId("share-hero").getByTestId("attribution")).toHaveText(
      "Powered by CoinGecko API · Sell quotes: Jupiter",
    );
    expect(errors).toEqual([]);
  });

  test("without JavaScript it is still dark", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false, colorScheme: "light" });
    const page = await ctx.newPage();
    await page.goto("/s/72");
    await expect(page.locator(".sg")).toHaveCSS("background-color", "rgb(12, 13, 16)");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("color", "rgb(243, 244, 241)");
    await ctx.close();
  });
});

test.describe("social cards", () => {
  test.skip(({ isMobile }) => isMobile, "one run is enough");

  test("share cards wide 1200 x 630 and square 1080 x 1080, site cards the same", async ({ request }) => {
    for (const url of ["/api/og/share/72", "/api/og/share/33?example=1", "/api/og/share/100?about=1", "/api/og/site"])
      expect(await pngSize(request, url), url).toEqual({ width: 1200, height: 630 });
    for (const url of ["/api/og/share-square/72", "/api/og/share-square/100?about=1", "/api/og/site-square"])
      expect(await pngSize(request, url), url).toEqual({ width: 1080, height: 1080 });
  });
});
