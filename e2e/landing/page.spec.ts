import type { Page, Route } from "@playwright/test";
import { EXAMPLE_ADDRESS } from "../../src/contracts/constants";
import { ADDRESS_EMPTY as EMPTY, ADDRESS_INVALID as INVALID } from "../../src/components/app/ui/address-field";
import { NO_SCRIPT_LINE } from "../../src/components/landing/NoScript";
// @ts-expect-error plain .mjs helper without types
import { COPY } from "../../scripts/ci/copy-rules.mjs";
import { TEST_WALLET, expect, expectNoSeriousA11y, hasAxTree, readOut, startWithPick, test } from "../fixtures";
import { PENDING_ROWS, fixture, mockLanding, unexpected } from "../support/landing-mock";
import { exampleReport, marketLists, roundTrip, shownTotals, tokenInfo } from "../support/app-data";
import { mockCheck, mockMarketLists, mockTokenInfo } from "../support/app-mock";
import { mockMintLookup } from "../support/mint-lookup";

const isPoll = (u: URL) => u.pathname === "/api/wallet/example-basket" && u.searchParams.has("snapshot");
/** There is no S10: S9 runs straight into the S11 footer. */
const SECTIONS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s11"];
/** "$3,144.40": how the landing prints a dollar value. */
const usd = (v: number) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IF_SOLD = usd(shownTotals(fixture).ifSoldNow);
const ON_SCREEN = usd(shownTotals(fixture).onScreen);
const PCT = Math.floor(fixture.totals.pctReal.value!);
/** The page colour of each scheme (design tokens). */
const PAGE_BG = { light: "rgb(250, 250, 247)", dark: "rgb(12, 13, 16)" } as const;

const bg = (page: Page, sel: string) => page.locator(sel).evaluate((el) => getComputedStyle(el).backgroundColor);
/** The colour the page paints: the root's background, or the body's when the root has none (CSS propagates it). */
const canvas = (page: Page) =>
  page.evaluate(() => {
    const html = getComputedStyle(document.documentElement).backgroundColor;
    return html === "rgba(0, 0, 0, 0)" ? getComputedStyle(document.body).backgroundColor : html;
  });
const credit = (page: Page, testId: string) =>
  page.getByTestId(testId).getByTestId("attribution").locator("visible=true").first();

/** Elements that stick out of the viewport and are not cut off by a box that is itself inside it. */
const outside = (page: Page) =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const root = document.querySelector(".sg")!;
    const out: string[] = [];
    for (const el of root.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || (r.right <= vw + 1 && r.left >= -1) || el.closest('[aria-hidden="true"]')) continue;
      let clipped = false;
      for (let a = el.parentElement; a && a !== root; a = a.parentElement) {
        const ar = a.getBoundingClientRect();
        if (getComputedStyle(a).overflowX !== "visible" && ar.right <= vw + 1 && ar.left >= -1) {
          clipped = true;
          break;
        }
      }
      if (!clipped)
        out.push(
          `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""} ${Math.round(r.left)}..${Math.round(r.right)}`,
        );
    }
    return { scroll: document.documentElement.scrollWidth, vw, out };
  });

test.describe("landing", () => {
  test("every section renders in light and in dark, with no serious a11y issues and no banned words", async ({
    page,
    errors,
  }) => {
    await mockLanding(page);
    await startWithPick(page, "auto");
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("What’s your wallet really worth?");
      await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
      for (const id of SECTIONS) await expect(page.getByTestId(id), `${id} in ${scheme}`).toBeVisible();
      await expect(page.getByTestId("s10")).toHaveCount(0);
      await expect(page.locator("#check-yours")).toHaveCount(0);
      await expect(page.locator("main > section").last()).toHaveAttribute("data-testid", "s9");
      expect(await canvas(page)).toBe(PAGE_BG[scheme]);
      expect(await bg(page, ".sg")).toBe(PAGE_BG[scheme]);
      await expectNoSeriousA11y(page);
      const text = await page.locator("body").innerText();
      for (const [re, why] of COPY as [RegExp, string][]) expect(text, why).not.toMatch(re);
    }
    expect(unexpected(errors)).toEqual([]);
  });

  test("live numbers come from the one snapshot: the hero peek, the app window, the receipt and the share card", async ({
    page,
    errors,
  }) => {
    await mockLanding(page, "ready");
    await page.goto("/");
    // The hero is one sentence and the ask box: no example pill over the headline.
    await expect(page.getByTestId("example-chip")).toHaveCount(0);
    const peek = page.getByTestId("peek");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await expect(peek).toContainText(`On screen ${ON_SCREEN}`);
    await expect(peek).toContainText(/Example · quoted \d\d:\d\d UTC/);
    await expect(peek).toContainText(`${PCT}% real`);
    await expect(page.getByTestId("app-value")).toHaveText(IF_SOLD);
    const receipt = page.getByTestId("receipt");
    await expect(receipt).toContainText(IF_SOLD);
    await expect(receipt).toContainText(ON_SCREEN);
    await expect(page.getByTestId("share-card-wide").first()).toContainText(`This example basket is ${PCT}% real.`);
    // The chapter 3 push is the app's own "no buyers" alert, filled from the snapshot.
    const ted = fixture.holdings.find((h) => h.token.symbol === "TED")!;
    await expect(page.getByTestId("push")).toContainText(
      `TED: no buyers right now. A sale of your whole bag finds no buyer; on screen it shows ${usd(ted.onScreenUsd.value!)}.`,
    );
    // Every block with CoinGecko data credits it, with the link.
    for (const id of ["s1", "s2", "s3", "s4", "s5", "s7", "s8", "s11"]) {
      await expect(credit(page, id), id).toContainText("Powered by CoinGecko API");
      await expect(credit(page, id).getByRole("link", { name: "CoinGecko API" }), id).toHaveAttribute(
        "href",
        "https://www.coingecko.com/en/api",
      );
    }
    expect(unexpected(errors)).toEqual([]);
  });

  test("with JavaScript the still line for JavaScript-off is never drawn or read, the placeholders and source line show as before, and each live slot is busy only while the snapshot loads", async ({
    page,
    errors,
  }, testInfo) => {
    await mockLanding(page);
    const isFirst = (u: URL) => u.pathname === "/api/wallet/example-basket";
    const held: Route[] = [];
    await page.route(isFirst, (r) => void held.push(r));
    const neverThere = async (when: string) => {
      await expect(page.locator(".sg-nojs"), when).toHaveCount(0);
      await expect(page.getByText(NO_SCRIPT_LINE), when).toHaveCount(0);
      expect(await page.locator("body").innerText(), when).not.toContain("load with JavaScript");
      expect(await page.locator("body").ariaSnapshot(), when).not.toContain("load with JavaScript");
      // Nor in the browser's own accessibility tree (which, unlike the aria snapshot, would show <noscript> content).
      if (hasAxTree(page)) {
        expect(await readOut(page, "body", NO_SCRIPT_LINE), when).toEqual([0]);
        expect(await readOut(page, "body", "quotes load with JavaScript"), when).toEqual([0]);
      }
      // The JavaScript-off style never applies: every live slot's content is drawn.
      for (const el of await page.locator(".sg-live > :not(noscript)").all())
        await expect(el, when).toHaveCSS("visibility", "visible");
    };
    await page.goto("/");
    await expect.poll(() => held.length).toBeGreaterThan(0);
    const peek = page.getByTestId("peek");
    await expect(peek.locator(".sg-skel").first()).toBeVisible();
    await expect(peek.getByText("Example · Asking for live sell quotes…")).toBeVisible();
    if (testInfo.project.name === "desktop")
      await expect(
        page.getByTestId("app-wallet").getByRole("cell", { name: "Asking for live sell quotes…" }),
      ).toBeVisible();
    await expect(page.getByTestId("share-card-wide").first()).toContainText("This example basket: Not available.");
    await expect(page.getByTestId("receipt").locator(".sg-skel").first()).toBeVisible();
    await expect(page.getByTestId("receipt").getByText("Asking for live sell quotes…")).toBeVisible();
    // The S4 source line says "quoted live" while the snapshot loads.
    const src = page.getByTestId("s4").locator(".sg-src");
    expect((await src.innerText()).replace(/\s+/g, " ")).toBe(
      "Example basket · real tokens, example sizes · quoted live · Powered by CoinGecko API · Sell quotes: Jupiter",
    );
    // Busy from the browser while it loads: the hero peek, the S4 window's body, the S7 cards' middles, the S8 receipt.
    const slots = { peek, s4: page.getByTestId("s4").locator(".sg-live"), receipt: page.getByTestId("receipt") };
    for (const [k, el] of Object.entries(slots)) await expect(el, k).toHaveAttribute("aria-busy", "true");
    for (const el of await page.getByTestId("s7").locator(".sg-live").all())
      await expect(el, "s7").toHaveAttribute("aria-busy", "true");
    await neverThere("while loading");
    await page.unroute(isFirst);
    for (const r of held) await r.fallback();
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await neverThere("once loaded");
    // Cleared once the numbers are in; the source line reads as before.
    await expect(page.locator(".sg [aria-busy]")).toHaveCount(0);
    await expect(src).toContainText(
      /^Example basket · real tokens, example sizes · quoted \d{1,2} [A-Z][a-z]{2} \d\d:\d\d UTC · Powered by CoinGecko API/,
    );
    expect(await src.innerText()).not.toContain("load with JavaScript");
    expect(unexpected(errors)).toEqual([]);
    // The server HTML carries the line (hero, S4, both S7 cards, S8), its style and the S4 source line's words, all
    // only for a browser without JavaScript, and marks nothing busy.
    const html = await (await page.request.get("/")).text();
    expect(html.match(/<noscript><span class="sg-nojs">/g)).toHaveLength(5);
    expect(html.match(/<noscript><style>/g)).toHaveLength(1);
    expect(
      html.match(/<span class="sg-js">quoted live<\/span><noscript>quotes load with JavaScript<\/noscript>/g),
    ).toHaveLength(1);
    expect(html).not.toContain("aria-busy");
  });

  test("every status pill carries a word, not colour alone", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    const pills = page.locator(".sg-pill").locator("visible=true");
    expect(await pills.count()).toBeGreaterThan(5);
    for (const t of await pills.allInnerTexts()) expect(t).toMatch(/[A-Za-z]{3,}/);
    await expect(page.getByTestId("peek")).toContainText("No buyers");
    await expect(page.getByTestId("peek")).toContainText("Price slips");
  });

  test("S4 is the Wallet window: no tab row, the summary and holdings, Share opens the example share page", async ({
    page,
    errors,
  }) => {
    await mockLanding(page);
    await page.goto("/");
    const app = page.getByTestId("s4");
    await expect(app.getByRole("tablist")).toHaveCount(0);
    await expect(app.getByRole("tab")).toHaveCount(0);
    await expect(app.getByRole("tabpanel")).toHaveCount(0);
    const wallet = page.getByTestId("app-wallet");
    await expect(page.getByTestId("app-value")).toHaveText(IF_SOLD);
    await expect(wallet).toContainText(`${PCT}% real`);
    await expect(app.locator(".sg-win-url")).toHaveText(new RegExp(`/w/${EXAMPLE_ADDRESS}$`));
    await expect(wallet.locator(".sg-tbl tbody tr").first()).toContainText("$");
    expect(await wallet.locator(".sg-tbl tbody tr").count()).toBeGreaterThan(2);
    const share = wallet.getByRole("link", { name: /^Share/ });
    await expect(share).toHaveAttribute("href", `/s/${PCT}?example=1`);
    await share.click();
    // The mark stays as it was written: example=1 (no longer example=%221%22 once the page loads).
    await expect(page).toHaveURL(new RegExp(`/s/${PCT}\\?example=1$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`This example basket is ${PCT}% real.`);
    expect(unexpected(errors)).toEqual([]);
  });

  test("the S5 chapters start with their H3, with no numbered labels", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    for (const ch of await page.getByTestId("s5").locator(".sg-ch-text").all()) {
      expect(await ch.evaluate((e) => e.firstElementChild?.tagName)).toBe("H3");
    }
    await expect(page.getByTestId("s5")).not.toContainText(/0[123] ·/);
  });

  test("questions are an accordion: the first is open, Enter and Space open and close the others", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const faq = page.getByTestId("s9");
    const first = faq.getByRole("button", { name: "Is this advice?" });
    const second = faq.getByRole("button", { name: "How accurate is it?" });
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(`[id="${await first.getAttribute("aria-controls")}"]`)).toBeVisible();
    await expect(second).toHaveAttribute("aria-expanded", "false");
    const panel = page.locator(`[id="${await second.getAttribute("aria-controls")}"]`);
    await expect(panel).toBeHidden();
    await second.focus();
    await page.keyboard.press("Enter");
    await expect(second).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute("role", "region");
    await expect(panel).toContainText("live sell quote");
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(second).toHaveAttribute("aria-expanded", "false");
    await expect(panel).toBeHidden();
  });

  test("the ask box checks the address before it goes, and opens the wallet", async ({ page, errors }) => {
    await mockLanding(page);
    await page.goto("/");
    const form = page.getByTestId("s1").getByRole("search", { name: "Check a wallet" });
    const input = form.getByLabel("Solana address");
    const go = form.getByRole("button", { name: "See my real value" });
    const alert = page.locator("#sg-ask-hero-err");
    await expect(alert).toHaveAttribute("role", "alert");
    await go.click();
    await expect(alert).toHaveText(EMPTY);
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await input.fill("not an address");
    await go.click();
    await expect(alert).toHaveText(INVALID);
    await input.fill(`  ${TEST_WALLET} `);
    await go.click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    expect(unexpected(errors).filter((e) => !e.includes("/w/"))).toEqual([]);
  });

  test("a token address in the ask box goes straight to Check: no wallet page on the way, no error (test data)", async ({
    page,
    errors,
  }, info) => {
    await mockLanding(page);
    const delia = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;
    await mockMintLookup(page, [delia]);
    await mockTokenInfo(page, delia, tokenInfo("DELIA"));
    await mockMarketLists(page, marketLists());
    await mockCheck(page, (usd: number) => roundTrip(usd));
    const visited: string[] = [];
    page.on("framenavigated", (f) => f === page.mainFrame() && visited.push(new URL(f.url()).pathname));
    const walletAsks: string[] = [];
    page.on("request", (r) => r.url().includes(`/api/wallet/${delia}`) && walletAsks.push(r.url()));
    await page.goto("/");
    const form = page.getByTestId("s1").getByRole("search", { name: "Check a wallet" });
    await form.getByLabel("Solana address").fill(delia);
    await form.getByRole("button", { name: "See my real value" }).click();
    await expect(page).toHaveURL(new RegExp(`/check\\?mint=${delia}&usd=100$`));
    // Quoted at $100 at once, as from every other way into Check.
    await expect(page.getByTestId("round-trip").getByRole("heading", { level: 2 }).first()).toContainText(
      "Put in $100",
    );
    await expect(page.getByTestId("mint-note")).toHaveText("That’s a token address, so it opened in Check.");
    expect(visited.filter((p) => p.startsWith("/w/"))).toEqual([]);
    expect(walletAsks).toEqual([]);
    // A mouse click put the visitor here, so no focus ring shows. From 1024 px the page's heading has the focus for
    // screen readers; a phone's result step hides that header (its own bar shows the token), so nothing takes it.
    if (info.project.name === "desktop") {
      const heading = page.locator("#main h1");
      await expect(heading).toBeFocused();
    }
    const ring = await page.evaluate(() => {
      const a = document.activeElement;
      return a && a !== document.body ? getComputedStyle(a).outlineStyle : "none";
    });
    expect(ring).toBe("none");
    expect(errors).toEqual([]);
  });

  test("a wallet address in the ask box asks once whether it is a token, then opens the wallet", async ({ page }) => {
    await mockLanding(page);
    const asked = await mockMintLookup(page, []);
    await page.goto("/");
    const form = page.getByTestId("s1").getByRole("search", { name: "Check a wallet" });
    await form.getByLabel("Solana address").fill(TEST_WALLET);
    await form.getByRole("button", { name: "See my real value" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    expect(asked).toEqual([TEST_WALLET]);
  });

  test('"Try the example" in the hero ask box opens the example basket', async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    await page.getByTestId("s1").getByRole("link", { name: "Try the example" }).click();
    await expect(page).toHaveURL(new RegExp(`/w/${EXAMPLE_ADDRESS}$`));
  });

  test("a partial snapshot counts the quotes in, says Checking, and polls the same snapshot until it is complete", async ({
    page,
  }) => {
    const { asked } = await mockLanding(page, "partial");
    const held: Route[] = [];
    await page.route(isPoll, (r) => void held.push(r));
    await page.goto("/");
    const total = fixture.progress.rowsToQuote;
    const peek = page.getByTestId("peek");
    await expect(peek).toContainText(`Example · ${total - PENDING_ROWS} of ${total} quotes in`);
    await expect(peek).toContainText("Checking");
    await expect(peek).toHaveAttribute("aria-busy", "true");
    await expect.poll(() => held.length).toBeGreaterThan(0);
    expect(asked[0]).toBe("/api/wallet/example-basket");
    await page.unroute(isPoll);
    for (const r of held) await r.fallback();
    await expect(peek).toContainText(/Example · quoted \d\d:\d\d UTC/);
    await expect(peek).not.toContainText("Checking");
    expect(asked).toContain(`/api/wallet/example-basket?snapshot=${fixture.snapshotId}`);
  });

  test("when the snapshot fails, every live value says Not available and names the source, never a made-up number", async ({
    page,
    errors,
  }) => {
    const { set } = await mockLanding(page, "down");
    await page.goto("/");
    const peek = page.getByTestId("peek");
    await expect(peek).toContainText("CoinGecko API is not answering right now.");
    await expect(page.getByTestId("peek-value")).toHaveText("Not available");
    await expect(page.getByTestId("app-value")).toHaveText("Not available");
    await expect(page.getByTestId("receipt")).toContainText("Not available");
    for (const id of ["peek", "receipt"]) await expect(page.getByTestId(id)).not.toContainText("$0.00");
    // Failed is not busy: no live slot stays marked.
    await expect(page.locator(".sg [aria-busy]")).toHaveCount(0);
    set("ready");
    await peek.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    expect(unexpected(errors)).toEqual([]);
  });

  for (const [mode, line] of [
    // The production build: the setup steps (.env.local, the README) show only in a dev build.
    ["no-key", "No CoinGecko API key is set, so prices can’t load."],
    ["bad-key", "CoinGecko didn’t accept the API key, so prices can’t load."],
  ] as const) {
    test(`a local run with ${mode === "no-key" ? "no CoinGecko key" : "a key CoinGecko turned down"} says so, with nothing to try again`, async ({
      page,
      errors,
    }) => {
      await mockLanding(page, mode);
      await page.goto("/");
      const peek = page.getByTestId("peek");
      await expect(peek).toContainText(line);
      await expect(peek).not.toContainText(/\.env\.local|README/);
      await expect(peek.getByRole("button", { name: "Try again" })).toHaveCount(0);
      await expect(page.getByTestId("peek-value")).toHaveText("Not available");
      await expectNoSeriousA11y(page);
      expect(unexpected(errors)).toEqual([]);
    });
  }

  test("when this connection is over the limit, the page says when to try again", async ({ page, errors }) => {
    await mockLanding(page, "busy");
    await page.goto("/");
    const peek = page.getByTestId("peek");
    await expect(peek).toContainText("Too many checks from this connection. Try again in 8 seconds.");
    await expect(peek.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(unexpected(errors)).toEqual([]);
  });

  test("offline, the page says so, and loads the live example by itself when the connection is back", async ({
    page,
    context,
    errors,
  }) => {
    const { set } = await mockLanding(page, "down");
    await page.goto("/");
    const peek = page.getByTestId("peek");
    await expect(peek.getByRole("button", { name: "Try again" })).toBeVisible();
    await context.setOffline(true);
    const offlineFrom = errors.length;
    await peek.getByRole("button", { name: "Try again" }).click();
    await expect(peek).toContainText("You are offline. Live quotes load again when you reconnect.");
    await expect(peek.getByRole("button", { name: "Try again" })).toHaveCount(0);
    // A load that fails while the connection is off is what this test asks for, however the browser words it (WebKit:
    // "an internal error").
    const offline = errors.splice(offlineFrom).filter((e) => !e.startsWith("console: Failed to load resource:"));
    set("ready");
    await context.setOffline(false);
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    expect(unexpected([...errors, ...offline])).toEqual([]);
  });

  test("research figures: general claims up top, the sample and month only in the source line", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const research = page.locator("#research");
    await expect(research.getByRole("heading", { level: 2 })).toHaveText(
      "Two thirds of what memecoin wallets show isn’t really there.",
    );
    await expect(research.locator(".sg-src")).toContainText(
      "Research on real wallets of recent memecoin buyers, Dec 2026",
    );
    await expect(research.getByTestId("research")).toContainText("$1.00");
    await expect(research.getByTestId("research")).toContainText("34¢");
    // No sample size or day in the headline, the card or the stats.
    for (const part of [
      research.getByRole("heading", { level: 2 }),
      research.getByTestId("research"),
      research.locator(".sg-stats"),
    ])
      await expect(part).not.toContainText(/\b40\b|2 Dec/);
  });

  test("tablet (768 to 1023): the phone layout widened, stats in a row, art and text side by side", async ({
    page,
  }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    for (const width of [768, 1023]) {
      await page.setViewportSize({ width, height: 1024 });
      await page.goto("/");
      await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
      // Padding 32 and content up to 704, centred.
      const card = await box("#research .sg-rcard");
      expect(Math.round(card.width), `content width at ${width}`).toBe(704);
      expect(Math.round(card.x), `content left at ${width}`).toBe(Math.round((width - 704) / 2));
      await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "60px");
      await expect(page.locator("#research h2")).toHaveCSS("font-size", "42px");
      expect(Math.round((await box(".sg-hero-copy")).width)).toBe(600);
      expect(Math.round((await box("[data-testid=peek]")).width)).toBe(560);
      // S2: the three stats sit in a row.
      const tops = await page
        .locator(".sg-stats dt")
        .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(tops).toHaveLength(3);
      expect(new Set(tops).size, "stats in one row").toBe(1);
      // S3: each step has its art on the left (320) and its text on the right.
      for (const step of await page.locator(".sg-step").all()) {
        const art = (await step.locator(".sg-step-art").boundingBox())!;
        const text = (await step.locator(".sg-step-t").boundingBox())!;
        expect(Math.round(art.width)).toBe(320);
        expect(text.x).toBeGreaterThanOrEqual(art.x + art.width - 1);
      }
      // S5: each chapter has its text on the left (290) and its UI card on the right.
      for (const ch of await page.locator(".sg-ch").all()) {
        const text = (await ch.locator(".sg-ch-text").boundingBox())!;
        const ui = (await ch.locator(".sg-ch-ui").boundingBox())!;
        expect(Math.round(text.width)).toBe(290);
        expect(ui.x).toBeGreaterThanOrEqual(text.x + text.width - 1);
      }
      // The footer word (the waterline) is 160 px, cut by the waterline 114 px down its clip.
      await expect(page.locator(".sg-wl-ink")).toHaveCSS("font-size", "160px");
      expect(Math.round((await box(".sg-wl-clip")).height)).toBe(114);
    }
  });

  test("no sideways scroll from 320 to 1920 px", async ({ page }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [320, 375, 390, 768, 900, 1023, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
      const o = await outside(page);
      expect(o.scroll, `scroll width at ${width}`).toBeLessThanOrEqual(o.vw);
      expect(o.out, `outside the screen at ${width}`).toEqual([]);
    }
  });

  test("the app screens follow the device on Auto, also after leaving the landing; one bar colour, set by the theme", async ({
    page,
  }) => {
    await mockLanding(page);
    await startWithPick(page, "auto");
    const APP_BG = { light: "rgb(250, 250, 247)", dark: "rgb(0, 0, 0)" } as const;
    const bar = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('meta[name="theme-color"]')].map(
          (m) => `${m.getAttribute("content")}${m.hasAttribute("media") ? " (media)" : ""}`,
        ),
      );
    const scheme = () =>
      page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.style.colorScheme]);
    for (const device of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: device, reducedMotion: "reduce" });
      await page.goto(`/w/${EXAMPLE_ADDRESS}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Example basket");
      expect(await canvas(page), device).toBe(APP_BG[device]);
      expect(await scheme()).toEqual([device, device]);
      expect(await bar()).toEqual([device === "light" ? "#FAFAF7" : "#000000"]);
      // From the landing, by the router (no page load): the landing's colours and schemes go with it.
      await page.goto("/");
      expect(await canvas(page), device).toBe(PAGE_BG[device]);
      expect(await bar()).toEqual([device === "light" ? "#FAFAF7" : "#0C0D10"]);
      await page.getByTestId("s4").getByRole("link", { name: "Open the example basket" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Example basket");
      await expect(page.locator(".sg")).toHaveCount(0);
      expect(await canvas(page), `${device}, after the landing`).toBe(APP_BG[device]);
      expect(await scheme()).toEqual([device, device]);
      expect(await bar()).toEqual([device === "light" ? "#FAFAF7" : "#000000"]);
    }
  });

  test("the first HTML: the theme script sets the scheme and bar colour, no video, Geist Mono not preloaded, no test data", async ({
    request,
  }) => {
    const html = await (await request.get("/")).text();
    // No fixed colour-scheme or bar colour: the head script sets both for the theme (src/lib/theme.ts).
    expect(html).not.toMatch(/<meta name="(color-scheme|theme-color)"/);
    expect(html).toMatch(/<script nonce="[^"]+">\(function\(\)\{[^<]*lowtide-theme[^<]*#0C0D10/);
    // The theme switch is in the first HTML, marked to hide without JavaScript, with no state until the page's code runs.
    expect(html).toMatch(
      /<button type="button" class="sg-theme sg-js" aria-label="Dark mode" data-testid="theme-button">/,
    );
    expect(html).toMatch(/<link[^>]+rel="stylesheet"[^>]+sea-[\w-]+\.css/);
    // Geist Mono (labels and kickers) swaps in when it arrives; only the app-wide Geist subset is preloaded.
    expect(html).not.toMatch(/<link[^>]+rel="preload"[^>]+geist-mono/i);
    expect(html).not.toMatch(/<video|\.(webm|mp4)\b/);
    expect(html).not.toContain(fixture.snapshotId);
    expect(html).toContain('property="og:image"');
  });
});

test.describe("share", () => {
  test("a shared result shows one percentage and links its card", async ({ page, request, errors }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/s/72");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is 72% real.");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/api\/og\/share\/72$/);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
    const card = await request.get("/api/og/share/72");
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
    expect((await request.get("/api/og/share/101")).status()).toBe(404);
    expect((await request.get("/api/og/share/7x")).status()).toBe(404);
    const site = await request.get("/api/og/site");
    expect(site.headers()["content-type"]).toBe("image/png");
  });

  test('a shared example basket says so, and "≈100" keeps its mark; nothing else rides along', async ({
    page,
    request,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/s/33?example=1&address=x");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This example basket is 33% real.");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /\/api\/og\/share\/33\?example=1$/,
    );
    await page.goto("/s/100?about=1");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is ≈100% real.");
    await page.goto("/s/72?about=1");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is 72% real.");
    for (const url of ["/api/og/share/33?example=1", "/api/og/share/100?about=1"]) {
      const card = await request.get(url);
      expect(card.status()).toBe(200);
      expect(card.headers()["content-type"]).toBe("image/png");
    }
  });

  test("a share link with anything but 0 to 100 is the site's 404 page", async ({ page }) => {
    await mockLanding(page);
    for (const path of ["/s/9901", "/s/abc", "/s/150"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
      // The server's page is the 404 itself: its title, and no share card as a social image.
      const html = await res!.text();
      expect(html, path).toContain("<title>Page not found · Lowtide</title>");
      expect(html, path).not.toContain('property="og:image"');
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page).toHaveTitle("Page not found · Lowtide");
    }
  });
});

test.describe("install", () => {
  test("manifest, icons, service worker and offline page are served", async ({ request }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const m = await res.json();
    expect(m).toMatchObject({ name: "Lowtide", start_url: "/w", scope: "/", display: "standalone" });
    for (const icon of m.icons as { src: string; purpose: string }[])
      expect((await request.get(icon.src)).status()).toBe(200);
    expect((m.icons as { purpose: string }[]).some((i) => i.purpose === "maskable")).toBe(true);
    expect((await request.get("/brand/apple-touch-icon.png")).status()).toBe(200);
    expect((await request.get("/favicon.ico")).status()).toBe(200);
    const sw = await request.get("/sw.js");
    expect(sw.status()).toBe(200);
    expect(await sw.text()).toContain("/api/");
    expect((await request.get("/offline.html")).status()).toBe(200);
  });
});
