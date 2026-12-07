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

  test("the feature cards come with the page: dated or live, and no request of their own", async ({ page }) => {
    await mockLanding(page);
    const asked: string[] = [];
    page.on("request", (r) => {
      if (/\/api\/(token|check|token-info)\b/.test(r.url())) asked.push(r.url());
    });
    await page.goto("/");
    const note = page
      .getByTestId("feature-note")
      .locator(":scope > .sg-only-d, :scope > .sg-only-m")
      .locator("visible=true");
    await expect(note).toHaveText(
      /^Example data(, live: quoted \d\d:\d\d UTC| from \d{1,2} [A-Z][a-z]{2} \d{4})\. (Alert text uses|Alerts use) the app’s wording/,
    );
    const token = page.getByTestId("feature-token");
    const check = page.getByTestId("feature-check");
    await expect(token.locator(".sg-uicard-foot")).toHaveText(
      /^Example: [\d,]+ DELIA · (\d+\squotes|No route at any of \d+\ssale sizes), \d{1,2} [A-Z][a-z]{2} \d{4}, \d\d:\d\d UTC$/,
    );
    await expect(token.locator(".sg-reasons li")).not.toHaveCount(0);
    await expect(check.locator(".sg-chk-rows li")).toHaveCount(4);
    await expect(check.locator(".sg-chk-rows li.is-on .sg-chk-s")).toHaveText("$100");
    await expect(check.locator(".sg-chk-k")).toHaveText("$100 in comes back as");
    await expect(check.locator(".sg-uicard-foot")).toHaveText(
      /^If the price stays the same · Quoted \d{1,2} [A-Z][a-z]{2} \d{4}, \d\d:\d\d UTC$/,
    );
    // Without live data on this server the cards are the dated snapshot, exactly as read on 3 Dec 2026.
    if ((await note.textContent())!.startsWith("Example data from")) {
      await expect(note).toContainText("Example data from 3 Dec 2026.");
      await expect(token).toContainText("DELIA · $0.00005544 · −58.7% in 24h");
      await expect(check.locator(".sg-chk-v")).toHaveText([
        "$48.36 · 96%",
        "$95.84 · 95%",
        "$446.67 · 89%",
        "$823.36 · 82%",
      ]);
    }
    await page.waitForLoadState("networkidle");
    expect(asked, "no token or Check request from the landing").toEqual([]);
  });

  test("the clean-up card names the study by its day, not a second wallet count", async ({ page }) => {
    await mockLanding(page);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      const more = page.getByTestId("s6");
      await expect(more.locator(".sg-clean small")).toHaveText("token accounts in our 2 Dec study were empty");
      if (width === 390)
        await expect(more.locator(".sg-only-m").filter({ hasText: "Find empty token accounts" })).toHaveText(
          "Find empty token accounts and the SOL rent each one holds. 1,251 of 1,652 were empty in our 2 Dec study.",
        );
      await expect(more).not.toContainText("-wallet sample");
    }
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
