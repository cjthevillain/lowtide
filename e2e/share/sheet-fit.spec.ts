/**
 * The share sheet on short screens and while its switch moves, landing S7's lead, and the share page's Vessel.
 *
 * - From 1024 the whole sheet fits the screen with room above and below, square or wide, light or dark: the demo
 *   records at 1440 x 810, so it must never scroll inside.
 * - On phones the switch changes words, never heights: the sheet's top and its Copy button stay where they are.
 * - On a narrow phone the square card is the posted card, and its headline keeps its two set lines.
 * - S7 says the card shows percentages only (it can name the biggest leak), never "one number".
 * - "/s" draws the card's Vessel filled to the shared %, with the % said once, in the headline.
 *
 * TEST DATA: the recorded example basket (2 Dec), as a wallet and as the example.
 */
import type { Page } from "@playwright/test";
import type { LeakFacts } from "../../src/contracts";
import { leakQuery } from "../../src/contracts/share-leak";
import { signLeak } from "../../src/engine/share-sign";
import { mockWallet } from "../support/app-mock";
import { mockLanding } from "../support/landing-mock";
import { E2E_SHARE_SECRET, exampleReport, walletReport } from "../support/app-data";
import { TEST_WALLET, expect, sideways, startWithPick, test } from "../fixtures";

const FORT: LeakFacts = { symbol: "FORTFINITE", gapSharePct: 61, status: "price_slips", tokenPctReal: 0 };
const signed = (pct: number, l: LeakFacts) =>
  `${pct}?${leakQuery({ ...l, sig: signLeak(E2E_SHARE_SECRET!, { pct, example: false, about: false }, l) })}`;

async function openSheet(page: Page) {
  const r = walletReport();
  await mockWallet(page, TEST_WALLET, r);
  await page.goto(`/w/${TEST_WALLET}`);
  await page
    .getByRole("button", { name: `Share ${r.share!.pctReal}%` })
    .locator("visible=true")
    .first()
    .click();
  const sheet = page.getByRole("dialog", { name: `Share ${r.share!.pctReal}%` });
  await expect(sheet.getByTestId("share-preview")).toBeVisible();
  return sheet;
}

/** The panel's box, and whether it scrolls inside. */
const panelBox = (page: Page) =>
  page.locator(".lt-sheet-panel").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, scrolls: el.scrollHeight > el.clientHeight + 1 };
  });

test.describe("the share sheet fits and holds still", () => {
  test("from 1024 the whole sheet fits short screens with room above and below, square and wide, light and dark", async ({
    page,
  }) => {
    test.skip(!!test.info().project.use.isMobile, "the centred panel is a desktop layout");
    test.skip(!E2E_SHARE_SECRET, "needs the share secret npm run e2e makes (the switch row is the tallest sheet)");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await startWithPick(page, "auto");
    for (const [width, height] of [
      [1440, 810],
      [1280, 720],
      [1440, 900],
    ] as const) {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ colorScheme });
        const sheet = await openSheet(page);
        await expect(sheet.getByTestId("share-leak-row")).toBeVisible();
        for (const shape of ["Square", "Wide"]) {
          await sheet.getByRole("radio", { name: shape }).click();
          const at = `${width}x${height} ${shape} ${colorScheme}`;
          const box = await panelBox(page);
          expect(box.scrolls, `${at}: scrolls inside`).toBe(false);
          expect(box.top, `${at}: room above`).toBeGreaterThanOrEqual(16);
          expect(height - box.bottom, `${at}: room below`).toBeGreaterThanOrEqual(16);
          await expect(sheet.getByRole("button", { name: "Copy text" })).toBeInViewport({ ratio: 1 });
          const ratio = shape === "Square" ? 1 : 1200 / 630;
          await expect
            .poll(
              async () => {
                const card = (await sheet.getByTestId("share-preview").boundingBox())!;
                return Math.abs(card.width / card.height - ratio);
              },
              { message: `${at}: the card keeps its shape` },
            )
            .toBeLessThan(0.02);
        }
        await page.keyboard.press("Escape");
      }
    }
  });

  test("on short laptop windows the card stays readable and the panel scrolls below it", async ({ page }) => {
    test.skip(!!test.info().project.use.isMobile, "the centred panel is a desktop layout");
    test.skip(!E2E_SHARE_SECRET, "needs the share secret npm run e2e makes");
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height] of [
      [1366, 657],
      [1280, 610],
      [1024, 600],
    ] as const) {
      await page.setViewportSize({ width, height });
      const sheet = await openSheet(page);
      for (const shape of ["Square", "Wide"]) {
        await sheet.getByRole("radio", { name: shape }).click();
        // The preview's scale follows its measured width a frame after the shape changes, so wait for it to settle.
        await expect
          .poll(async () => (await sheet.getByTestId("share-preview").boundingBox())!.height, {
            message: `${width}x${height} ${shape}: the card is never a thumbnail`,
          })
          .toBeGreaterThanOrEqual(219);
        const box = await panelBox(page);
        expect(box.top, `${width}x${height} ${shape}: the panel starts on screen`).toBeGreaterThanOrEqual(0);
        expect(box.bottom, `${width}x${height} ${shape}: the panel ends on screen`).toBeLessThanOrEqual(height);
        await expect(sheet.getByRole("button", { name: /^(Share|Copy link)$/ })).toBeVisible();
      }
      await page.keyboard.press("Escape");
    }
  });

  test("on phones the switch moves neither the sheet's top nor the Copy button", async ({ page }) => {
    test.skip(!test.info().project.use.isMobile, "the bottom sheet is a phone layout");
    test.skip(!E2E_SHARE_SECRET, "needs the share secret npm run e2e makes");
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const sheet = await openSheet(page);
      const sw = sheet.getByRole("switch");
      const copy = sheet.getByRole("button", { name: "Copy text" });
      const where = async () => ({ top: (await panelBox(page)).top, copy: (await copy.boundingBox())!.y });
      const on = await where();
      await sw.click();
      await expect(sw).toHaveAttribute("aria-checked", "false");
      expect(await where(), `${width}: off`).toEqual(on);
      await sw.click();
      await expect(sw).toHaveAttribute("aria-checked", "true");
      expect(await where(), `${width}: on again`).toEqual(on);
      await page.keyboard.press("Escape");
    }
  });
});

test.describe("the square card on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone sizes, touch");

  test("the square card is the posted card, with no button, and the headline in its two set lines", async ({
    page,
  }) => {
    await mockWallet(page, "example-basket", exampleReport());
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/w/example-basket");
    await page
      .getByRole("button", { name: /^Share \d+%$/ })
      .locator("visible=true")
      .first()
      .click();
    const card = page.getByRole("dialog").getByTestId("share-card");
    await expect(card).toHaveAttribute("data-shape", "square");
    await expect(card).not.toContainText("Check yours");
    await expect(card.getByTestId("share-card-credit")).toHaveText("Powered by CoinGecko API · Sell quotes: Jupiter");
    // "This example basket" / "is 85% real.": two set lines, each on one line of its own.
    const lines = card.getByText(/^(This example basket|is \d+% real\.)$/);
    await expect(lines).toHaveCount(2);
    for (const line of await lines.all()) {
      const rows = await line.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return [...r.getClientRects()].filter((x) => x.width > 1).length;
      });
      expect(rows).toBe(1);
    }
  });
});

test("S7's lead: percentages only, never one number", async ({ page }) => {
  await mockLanding(page);
  await page.goto("/");
  const lead = page.getByTestId("s7").locator(".sg-lead span").locator("visible=true");
  await expect(lead).toHaveText(
    test.info().project.use.isMobile
      ? "Percentages only on the card. No balances, no address. The link lets friends check their own wallet."
      : "Your card shows percentages only. The link opens a page where friends can check their own wallet.",
  );
  await expect(page.getByTestId("s7")).not.toContainText("one number", { ignoreCase: true });
});

test.describe("the share page's Vessel", () => {
  for (const [name, link, pct] of [
    ["plain", "72", 72],
    ["signed", "21", 21],
  ] as const) {
    test(`${name}: the card's Vessel filled to the %, no number in it, the % said once`, async ({ page, errors }) => {
      test.skip(name === "signed" && !E2E_SHARE_SECRET, "needs the share secret npm run e2e makes");
      await page.goto(`/s/${name === "signed" ? signed(pct, FORT) : link}`);
      const vessel = page.getByTestId("share-vessel");
      await expect(vessel).toBeVisible();
      await expect(vessel).toHaveAttribute("data-level", String(pct));
      await expect(vessel.locator("svg")).toHaveAttribute("aria-hidden", "true");
      expect(await vessel.textContent()).toBe("");
      await expect(page.locator(".sg-gauge")).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(`My wallet is ${pct}% real.`);
      if (name === "signed") await expect(page.getByTestId("share-leak")).toBeVisible();
      const box = await vessel.boundingBox();
      expect([Math.round(box!.width), Math.round(box!.height)]).toEqual([176, 176]);
      expect(errors).toEqual([]);
    });
  }

  test("≈100 fills the Vessel to the top", async ({ page }) => {
    await page.goto("/s/100?about=1");
    await expect(page.getByTestId("share-vessel")).toHaveAttribute("data-level", "100");
  });
});

test("no sideways scroll from 320 to 1920, light and dark: the landing, the share page and the sheet", async ({
  page,
}) => {
  test.skip(!!test.info().project.use.isMobile, "one run covers every width");
  test.skip(!E2E_SHARE_SECRET, "needs the share secret npm run e2e makes");
  test.setTimeout(180_000);
  await mockLanding(page);
  await startWithPick(page, "auto");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await page.getByTestId("s7").scrollIntoViewIfNeeded();
      expect(await sideways(page), `/ at ${width} ${colorScheme}`).toBe(0);
      await page.goto(`/s/${signed(21, { ...FORT, symbol: "LONGESTNAME1" })}`);
      await expect(page.getByTestId("share-vessel")).toBeVisible();
      expect(await sideways(page), `/s at ${width} ${colorScheme}`).toBe(0);
      await openSheet(page);
      expect(await sideways(page), `sheet at ${width} ${colorScheme}`).toBe(0);
      await page.keyboard.press("Escape");
    }
  }
});
