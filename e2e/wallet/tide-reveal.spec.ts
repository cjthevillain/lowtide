/**
 * Details around the wallet report's reveal: Share keeps its % unseen until the tide rests the first time (and only
 * then), the loading skeleton says "On screen" as the reveal starts, and the example basket's note is dated the way
 * the header is and never breaks inside the date. TEST DATA from app-data.ts (the recorded example basket); every
 * /api answer mocked.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, test, visible } from "../fixtures";
import { exampleReport, tokenDetail, walletReport } from "../support/app-data";
import { mockToken, mockWallet } from "../support/app-mock";
import { formatUtc, pctRealWhole } from "../../src/lib/format";

const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

type Frame = { t: number; vessel: string; tide: string; opacity: number; width: number };

/** On every animation frame once Share shows: its %'s opacity, the pill's width, the summary's Vessel number and state. */
async function recordShare(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __share: Frame[] };
    w.__share = [];
    const shown = (sel: string) =>
      [...document.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length > 0) ?? null;
    const tick = (t: number) => {
      const pct = shown('[data-testid="share-pct"]');
      const summary = shown('[data-testid="summary"]');
      if (pct && summary) {
        const vessel = [...summary.querySelectorAll<HTMLElement>('[data-testid="vessel"]')].find(
          (el) => el.getClientRects().length > 0,
        );
        w.__share.push({
          t,
          vessel: vessel?.querySelector("[data-count]")?.textContent ?? "",
          tide: summary.dataset.tide ?? "",
          opacity: Number(getComputedStyle(pct).opacity),
          width: Math.round(pct.closest("button")!.getBoundingClientRect().width * 100) / 100,
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** The frames so far, and a fresh start. */
const framesOf = (page: Page) => page.evaluate(() => (window as unknown as { __share: Frame[] }).__share.splice(0));

test.describe("Share during the reveal", () => {
  // The % shows in Share from 1024 px only; below, the pill says "Share" and the % is by the Vessel.
  test.skip(({ isMobile }) => isMobile, "the header's Share from 1024 px");

  test("the first time, the % holds its place unseen until the tide rests, then fades in", async ({ page }) => {
    const r = walletReport();
    const pct = String(pctRealWhole(r.totals.pctReal.value!));
    await recordShare(page);
    await mockWallet(page, TEST_WALLET, r);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "summary")).toHaveAttribute("data-tide", "rest");
    await expect(visible(page, "share-pct")).toHaveCSS("opacity", "1");
    // The recorder notes a frame after the page draws it: wait until it has noted the fade's end too.
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __share: Frame[] }).__share.at(-1)?.opacity))
      .toBe(1);
    const frames = await framesOf(page);
    expect(frames.length).toBeGreaterThan(10);
    // From the first frame: there, unseen, while the Vessel still says 100.
    expect(frames[0]!.vessel).toBe("100");
    expect(frames[0]!.opacity).toBe(0);
    // Never seen before the Vessel shows the answer.
    for (const f of frames.filter((x) => x.vessel !== pct))
      expect(f.opacity, `at ${Math.round(f.t)} ms the Vessel says ${f.vessel}`).toBe(0);
    // It fades (some frames part way), and ends fully there.
    const fading = frames.filter((f) => f.opacity > 0 && f.opacity < 1);
    expect(fading.length, "frames part way through the fade").toBeGreaterThan(0);
    const firstSeen = frames.find((f) => f.opacity > 0)!;
    const allIn = frames.find((f) => f.opacity === 1)!;
    expect(allIn.t - firstSeen.t).toBeLessThan(400);
    expect(frames.at(-1)!.opacity).toBe(1);
    // The pill keeps its width the whole time.
    expect(new Set(frames.map((f) => f.width)).size, "Share pill width").toBe(1);
    await expect(visible(page, "share-pct").locator("xpath=ancestor::button[1]")).toHaveText(`Share ${pct}%`);
  });

  test("shown again in this tab (the way back from a token): the % is there from the first frame", async ({ page }) => {
    const r = walletReport();
    await mockWallet(page, TEST_WALLET, r);
    await mockToken(page, mintOf("DELIA"), tokenDetail(r, "DELIA"));
    await recordShare(page);
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "summary")).toHaveAttribute("data-tide", "rest");
    await page.getByRole("link", { name: "Delia" }).locator("visible=true").first().click();
    await expect(page).toHaveURL(new RegExp(`/t/${mintOf("DELIA")}$`));
    await expect(page.getByTestId("token-hero")).toBeVisible();
    await framesOf(page);
    await page.goBack();
    await expect(visible(page, "summary")).toBeVisible();
    // Every frame from the way back until the page is at rest: a fade would be among them.
    await settled(page);
    const frames = await framesOf(page);
    expect(frames.length).toBeGreaterThan(0);
    expect(new Set(frames.map((f) => f.opacity))).toEqual(new Set([1]));
  });

  test("reduced motion: the % is there from the first frame", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await recordShare(page);
    await mockWallet(page, TEST_WALLET, walletReport());
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(visible(page, "summary")).toHaveAttribute("data-tide", "rest");
    await settled(page);
    const frames = await framesOf(page);
    expect(frames.length).toBeGreaterThan(0);
    expect(new Set(frames.map((f) => f.opacity))).toEqual(new Set([1]));
  });
});

test('while the report loads, the label says "On screen", as the reveal starts', async ({ page }) => {
  await mockWallet(page, TEST_WALLET, walletReport(), 2500);
  await page.goto(`/w/${TEST_WALLET}`);
  const loading = page.getByTestId("report-loading");
  await expect(loading).toBeVisible();
  await expect(loading.getByText("On screen", { exact: true })).toBeVisible();
  await expect(loading.getByText("If sold now", { exact: true })).toHaveCount(0);
  // The report in: the skeleton goes, and the reveal takes over from the same word (its first frame: wallet/tide.spec.ts).
  await expect(loading).toHaveCount(0, { timeout: 10_000 });
});

test("the example note is dated as the header is, and never breaks inside the date", async ({ page }, info) => {
  const r = exampleReport();
  await mockWallet(page, "example-basket", r);
  const date = formatUtc(r.example!.recordedAt!); // "2 Dec 2026, 18:12 UTC"
  const widths = info.project.name.startsWith("mobile") ? [320, 360, 390] : [1024, 1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/w/example-basket");
    await expect(visible(page, "freshness")).toHaveText(`Recorded ${date}`);
    const note = page.getByTestId("example-label").locator("span").nth(1);
    const text = await note.evaluate((el) => el.textContent ?? "");
    expect(text.replace(/\u00a0/g, " ")).toBe(`Example basket, real quotes recorded ${date}`);
    // The date ("2 Dec 2026") and "18:12 UTC" each sit on one line.
    const lines = await note.evaluate((el) => {
      const node = el.firstChild!;
      const s = node.textContent!;
      const linesOf = (part: string) => {
        const range = document.createRange();
        const at = s.indexOf(part);
        range.setStart(node, at);
        range.setEnd(node, at + part.length);
        return new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size;
      };
      const [day, clock] = s.slice(s.indexOf("recorded ") + 9).split(", ");
      return { day: linesOf(day!), clock: linesOf(clock!) };
    });
    expect(lines, `${width} px`).toEqual({ day: 1, clock: 1 });
  }
});
