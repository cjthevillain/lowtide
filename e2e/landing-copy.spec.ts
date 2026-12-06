/**
 * The landing's positioning words: the hero says why the question matters ("A price isn’t a payout."), How it works
 * names the method, the FAQ answers where the numbers come from and whether Lowtide can move anything, and the page's
 * meta says the same. Plus a sweep for sideways scroll on the pages this pass touched, 320 to 1920, light and dark,
 * with the notch showing. The landing's numbers are TEST DATA (landing-mock.ts).
 */
import { expect, test } from "./fixtures";
import { mockLanding } from "./landing-mock";

const DESCRIPTION =
  "A price isn’t a payout. See what each token in a Solana wallet would really sell for now: CoinGecko prices against live Jupiter sell quotes.";

test.describe("landing copy", () => {
  test("hero, How it works, the app and the meta", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const sub = page.getByTestId("s1").locator(".sg-sub");
    await expect(sub).toHaveText("A price isn’t a payout. See what each token would really sell for.");
    // The lead in the primary colour at 500, the rest in the hero's secondary colour.
    const lead = sub.locator(".sg-sub-lead");
    await expect(lead).toHaveText("A price isn’t a payout.");
    await expect(lead).toHaveCSS("font-weight", "500");
    const [leadColour, subColour, h1Colour] = await Promise.all([
      lead.evaluate((el) => getComputedStyle(el).color),
      sub.evaluate((el) => getComputedStyle(el).color),
      page.locator("#sg-title").evaluate((el) => getComputedStyle(el).color),
    ]);
    expect(leadColour).toBe(h1Colour);
    expect(subColour).not.toBe(leadColour);

    const how = page.getByTestId("s3");
    await expect(how.getByRole("heading", { level: 2 })).toHaveText("Ask the market, not the price tag.");
    await expect(how.locator(".sg-lead")).toContainText("Three steps. No account, nothing to sign.");
    await expect(how).toContainText("Jupiter quotes selling all of each token. CoinGecko gives the screen price.");
    await expect(page.getByTestId("s2")).toContainText("What’s really there");
    await expect(page.getByTestId("s4").locator(".sg-lead")).toContainText(
      "What it would pay out if sold now, and the reason behind every token.",
    );

    await expect(page).toHaveTitle("Lowtide: what’s your wallet really worth?");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", DESCRIPTION);
    expect(DESCRIPTION.length).toBeLessThanOrEqual(140);
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
      "content",
      "Lowtide. What’s your wallet really worth? A price isn’t a payout. See what each token would really sell for.",
    );
  });

  test("the two new questions, in place, with the first still open", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const faq = page.getByTestId("s9");
    const questions = faq.locator("button[aria-expanded]");
    await expect(questions).toHaveText([
      "Is this advice?",
      "Where do the numbers come from?",
      "How accurate is it?",
      "Why is it different from my wallet app?",
      "What does “0% · Dead” mean?",
      "Can Lowtide sell or move anything?",
      "Do you keep my address?",
      "Does it work on my phone?",
    ]);
    await expect(questions.first()).toHaveAttribute("aria-expanded", "true");
    await questions.nth(1).click();
    await expect(faq).toContainText(
      "Prices and pool data come from the CoinGecko API. Sell quotes come from Jupiter, for your whole amount of each token.",
    );
    await questions.nth(5).click();
    await expect(faq).toContainText("No. It reads public balances and asks for quotes, and never asks you to sign.");
  });
});

test.describe("no sideways scroll", () => {
  test.skip(({ isMobile }) => isMobile, "one desktop window, resized");
  const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1440, 1920];

  for (const scheme of ["light", "dark"] as const) {
    test(`landing, How we calculate and a share page, 320 to 1920, ${scheme}`, async ({ page }) => {
      await mockLanding(page);
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      for (const path of ["/", "/how", "/s/72?example=1"]) {
        await page.goto(path);
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          // Part way down, so the notch is out too.
          await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 3));
          const [scroll, client] = await page.evaluate(() => [
            document.documentElement.scrollWidth,
            document.documentElement.clientWidth,
          ]);
          expect(scroll, `${path} at ${width}`).toBeLessThanOrEqual(client);
          const notch = await page.locator(".nt-bar, .nt-isl").evaluateAll((els) =>
            els
              .filter((e) => getComputedStyle(e).display !== "none")
              .map((e) => {
                const r = e.getBoundingClientRect();
                return [r.left, r.right];
              }),
          );
          for (const [l, r] of notch) {
            expect(l, `${path} at ${width}: the notch's left`).toBeGreaterThanOrEqual(0);
            expect(r, `${path} at ${width}: the notch's right`).toBeLessThanOrEqual(width);
          }
        }
      }
    });
  }
});
