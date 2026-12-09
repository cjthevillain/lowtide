/**
 * The personal share card: % real and the biggest leak ("TED is 72% of the missing 15%."), percentages only. The
 * server names the leak and signs it into the link (npm run e2e gives its server and these tests one secret per run);
 * the sheet's switch turns it on or off and remembers "off"; the social images, the share page and the Blink show it
 * only when the signature checks out, and a forged or broken link is the plain card, never an error. TEST DATA: the
 * recorded example basket (2 Dec), as a wallet and as the example.
 */
import type { APIRequestContext, Page } from "@playwright/test";
import type { LeakFacts, SignedLeak, WalletReport } from "../../src/contracts";
import { leakQuery } from "../../src/contracts/share-leak";
import { signLeak } from "../../src/engine/share-sign";
import { mockWallet } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";
import { E2E_SHARE_SECRET, walletReport } from "../support/app-data";
import { TEST_WALLET, catchCopies, copiedText, expect, sideways, test } from "../fixtures";

test.skip(!E2E_SHARE_SECRET, "needs the share secret npm run e2e makes");

/** Money in any form: a currency sign, "USD", or a figure with cents. */
const AMOUNT = /\$|USD|\b\d{1,3}(,\d{3})*\.\d{2}\b/;

const sign = (pct: number, example: boolean, l: LeakFacts): SignedLeak => ({
  ...l,
  sig: signLeak(E2E_SHARE_SECRET!, { pct, example, about: false }, l),
});
const TED: LeakFacts = { symbol: "TED", gapSharePct: 72, status: "no_buyers", tokenPctReal: 0 };
const FORT: LeakFacts = { symbol: "FORTFINITE", gapSharePct: 61, status: "price_slips", tokenPctReal: 0 };
const ANON: LeakFacts = { symbol: null, gapSharePct: 100, status: "price_slips", tokenPctReal: 0 };
const linkOf = (pct: number, example: boolean, l: LeakFacts) =>
  `${pct}?${example ? "example=1&" : ""}${leakQuery(sign(pct, example, l))}`;

async function png(request: APIRequestContext, url: string) {
  const res = await request.get(url);
  expect(res.status(), url).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  const body = await res.body();
  return { body, width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
}

async function openSheet(page: Page, r: WalletReport) {
  await mockWallet(page, TEST_WALLET, r);
  await page.goto(`/w/${TEST_WALLET}`);
  await page
    .getByRole("button", { name: `Share ${r.share!.pctReal}%` })
    .locator("visible=true")
    .first()
    .click();
  return page.getByRole("dialog", { name: `Share ${r.share!.pctReal}%` });
}

test.describe("the share card's biggest leak", () => {
  test("the social images: the posted sizes; a signed leak draws its own card, a forged one the plain card", async ({
    request,
  }) => {
    for (const [route, w, h] of [
      ["share", 1200, 630],
      ["share-square", 1080, 1080],
    ] as const) {
      const plain = await png(request, `/api/og/${route}/85?example=1`);
      const named = await png(request, `/api/og/${route}/${linkOf(85, true, TED)}`);
      const nameless = await png(request, `/api/og/${route}/${linkOf(26, false, ANON)}`);
      for (const p of [plain, named, nameless]) expect([p.width, p.height]).toEqual([w, h]);
      expect(named.body.equals(plain.body)).toBe(false);
      const good = sign(85, true, TED);
      for (const bad of [
        leakQuery({ ...good, gapSharePct: 100 }),
        leakQuery({ ...good, symbol: "BONK" }),
        leakQuery({ ...good, sig: good.sig.slice(0, 12) }),
        leakQuery(good).replace(/&s=.*$/, ""),
        `t=%3Cb%3E&${leakQuery(good)}`,
      ]) {
        const forged = await png(request, `/api/og/${route}/85?example=1&${bad}`);
        expect(forged.body.equals(plain.body), bad).toBe(true);
      }
    }
  });

  test("the sheet: the switch is on by default, names the leak in the card, the sub and the shared text; off is remembered", async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const r = walletReport();
    const leak = r.share!.leak!;
    expect(leak).toMatchObject({ symbol: "TED", status: "no_buyers" });
    const pct = r.share!.pctReal;
    const sentence = `TED is ${leak.gapSharePct}% of the missing ${100 - pct}%.`;
    const sheet = await openSheet(page, r);
    const sw = sheet.getByRole("switch", { name: "Name the biggest leak" });
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(sheet).toContainText("Percentages and one token name. No amounts, no address.");
    await expect(sheet.getByTestId("share-leak-sub")).toHaveText(`Adds “${sentence}”`);
    await expect(sheet.getByTestId("share-text")).toHaveText(
      `My wallet is ${pct}% real. ${sentence} Check yours on Lowtide.`,
    );
    const preview = sheet.getByTestId("share-preview");
    await expect(preview).toHaveAttribute("role", "img");
    await expect(preview).toHaveAttribute(
      "aria-label",
      `My wallet is ${pct}% real. ${sentence} 0% · No buyers. What’s your wallet really worth? Powered by CoinGecko API · Sell quotes: Jupiter`,
    );
    await expect(preview.locator("[data-active] [data-testid=share-card-leak]")).toHaveText(sentence);
    await expect(preview.locator("[data-active] [data-testid=share-card-credit]")).toHaveText(
      "Powered by CoinGecko API · Sell quotes: Jupiter",
    );
    await catchCopies(page);
    await sheet.getByRole("button", { name: "Copy text" }).click();
    const named = await copiedText(page);
    // Square is picked (the default), so the link names the square card as its social image.
    expect(named).toMatch(new RegExp(`/s/${pct}\\?t=TED&g=${leak.gapSharePct}&k=n&r=0&s=${leak.sig}&sq=1$`));

    // Off: the plain card, today's words and link, and it stays off on this device.
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(sheet).toContainText("Only the percentage is shared. No amounts, no address.");
    await expect(sheet.getByTestId("share-leak-sub")).toHaveText("Off: only the % real is shared.");
    await expect(sheet.getByTestId("share-text")).toHaveText(`My wallet is ${pct}% real. Check yours on Lowtide.`);
    await expect(preview.locator("[data-active] [data-testid=share-card-leak]")).toHaveCount(0);
    await sheet.getByRole("button", { name: "Copy text" }).click();
    expect(await copiedText(page)).toMatch(new RegExp(`/s/${pct}\\?sq=1$`));
    expect(await page.evaluate(() => localStorage.getItem("lowtide:share-leak"))).toBe("off");
    await page.keyboard.press("Escape");
    // A new page load (openSheet opens the wallet page afresh) reads the choice back from the device.
    const again = await openSheet(page, r);
    await expect(again.getByRole("switch", { name: "Name the biggest leak" })).toHaveAttribute("aria-checked", "false");
    await again.getByRole("switch", { name: "Name the biggest leak" }).click();
    expect(await page.evaluate(() => localStorage.getItem("lowtide:share-leak"))).toBeNull();
    expect(errors).toEqual([]);
  });

  test("the sheet: a nameless leak says “Show the biggest leak”; no leak, no switch", async ({ page }) => {
    const r = walletReport();
    r.share = { ...r.share!, leak: sign(r.share!.pctReal, false, { ...TED, symbol: null }) };
    const sheet = await openSheet(page, r);
    await expect(sheet.getByRole("switch", { name: "Show the biggest leak" })).toBeVisible();
    await expect(sheet).toContainText("Only percentages are shared. No amounts, no address.");
    await expect(sheet.getByTestId("share-text")).toContainText("One token is 72% of the missing");
    await page.keyboard.press("Escape");
    r.share = { ...r.share!, leak: null };
    await page.unrouteAll({ behavior: "ignoreErrors" });
    const plain = await openSheet(page, r);
    await expect(plain.getByTestId("share-leak-row")).toHaveCount(0);
    await expect(plain.getByRole("switch")).toHaveCount(0);
    await expect(plain).toContainText("Only the percentage is shared. No amounts, no address.");
  });

  test("the share page names a signed leak with its pill; a forged or broken link is the plain page", async ({
    page,
    errors,
  }) => {
    await page.goto(`/s/${linkOf(21, false, FORT)}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is 21% real.");
    await expect(page.getByTestId("share-leak")).toContainText("FORTFINITE is 61% of the missing 79%.");
    await expect(page.getByTestId("share-leak")).toContainText("0% · Price slips");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      "My wallet is 21% real. FORTFINITE is 61% of the missing 79%. What’s yours? See what your Solana wallet would really pay out if sold now, token by token. Read-only.",
    );
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
      "content",
      "Lowtide: My wallet is 21% real. FORTFINITE is 61% of the missing 79%. What’s your wallet really worth?",
    );
    const sig = sign(21, false, FORT).sig;
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      new RegExp(`/api/og/share/21\\?t=FORTFINITE&g=61&k=s&r=0&s=${sig}$`),
    );
    // The address bar keeps the link as it was shared.
    await expect(page).toHaveURL(new RegExp(`/s/21\\?t=FORTFINITE&g=61&k=s&r=0&s=${sig}$`));

    for (const bad of [`21?t=BONK&g=61&k=s&r=0&s=${sig}`, `21?t=FORTFINITE&g=61&k=s&r=0`, `21?t=FORTFINITE&s=${sig}`]) {
      const res = await page.goto(`/s/${bad}`);
      expect(res?.status(), bad).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is 21% real.");
      await expect(page.getByTestId("share-leak")).toHaveCount(0);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/api\/og\/share\/21$/);
    }
    expect(errors).toEqual([]);
  });

  test("a link with sq=1 names the square card as its social image; without it, the wide one", async ({
    page,
    errors,
  }) => {
    await page.goto("/s/72?sq=1");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is 72% real.");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/api\/og\/share-square\/72$/);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1080");
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute("content", "1080");
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary");
    await expect(page).toHaveURL(/\/s\/72\?sq=1$/);
    await page.goto("/s/72");
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/api\/og\/share\/72$/);
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute("content", "1200");
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
    expect(errors).toEqual([]);
  });

  test("the Blink: the leak sentence leads, the title stays; a forged link is the plain Blink", async ({ request }) => {
    const res = await request.get(`/api/actions/share/${linkOf(26, false, ANON)}`);
    const a = (await res.json()) as { title: string; description: string; icon: string };
    expect(a.title).toBe("My wallet is 26% real. What’s yours?");
    expect(a.description).toMatch(
      /^One token is 100% of the missing 74%\. Only percentages were shared: no amounts, no address\./,
    );
    expect(a.icon).toMatch(/\/api\/og\/share-square\/26\?g=100&k=s&r=0&s=[0-9a-f]{16}$/);
    const forged = (await (await request.get(`/api/actions/share/26?g=100&k=s&r=0&s=0123456789abcdef`)).json()) as {
      description: string;
      icon: string;
    };
    expect(forged.description).toMatch(/^Only the percentage was shared: no amounts, no address\./);
    expect(forged.icon).toMatch(/\/api\/og\/share-square\/26$/);
  });

  test("no amounts on any share surface: the sheet, the share page, its meta tags and the Blink", async ({
    page,
    request,
  }) => {
    const sheet = await openSheet(page, walletReport());
    expect(await sheet.innerText()).not.toMatch(AMOUNT);
    expect(await sheet.getByTestId("share-preview").getAttribute("aria-label")).not.toMatch(AMOUNT);
    await page.keyboard.press("Escape");
    for (const link of [linkOf(85, true, TED), linkOf(21, false, FORT), linkOf(26, false, ANON)]) {
      await page.goto(`/s/${link}`);
      expect(await page.locator("#main").innerText()).not.toMatch(AMOUNT);
      for (const m of ['meta[name="description"]', 'meta[property="og:image:alt"]', 'meta[property="og:title"]'])
        expect(await page.locator(m).getAttribute("content"), m).not.toMatch(AMOUNT);
      const blink = await (await request.get(`/api/actions/share/${link}`)).json();
      expect(JSON.stringify({ title: blink.title, description: blink.description })).not.toMatch(AMOUNT);
    }
  });

  test("no sideways scroll from 320 to 1920: the share page with a long name, and the sheet", async ({ page }) => {
    const long: LeakFacts = { ...FORT, symbol: "LONGESTNAME1" };
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/s/${linkOf(21, false, long)}`);
      await expect(page.getByTestId("share-leak")).toBeVisible();
      expect(await sideways(page), `/s at ${width}`).toBe(0);
    }
    for (const width of [320, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const sheet = await openSheet(page, walletReport());
      await expect(sheet.getByTestId("share-leak-row")).toBeVisible();
      expect(await sideways(page), `sheet at ${width}`).toBe(0);
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

  test("the landing's example cards: the Vessel with no number, no leak line, and the new bullet", async ({ page }) => {
    await mockLanding(page);
    await page.goto("/");
    const s7 = page.getByTestId("s7");
    await s7.scrollIntoViewIfNeeded();
    for (const card of await s7.locator("[data-testid^=share-card-]").all()) {
      await expect(card.locator(".sg-vessel")).toHaveCount(1);
      await expect(card.locator(".sg-gauge")).toHaveCount(0);
      await expect(card).not.toContainText("missing");
    }
    await expect(s7.locator(".sg-bullets li").locator("visible=true").first()).toHaveText(
      /^(No balances and no address on the card|Name your biggest leak, or leave it off)$/,
    );
    await expect(
      s7.locator(".sg-bullets li", { hasText: "Name your biggest leak, or leave it off" }).locator("visible=true"),
    ).toHaveCount(1);
  });
});
