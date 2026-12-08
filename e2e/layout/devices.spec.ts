/**
 * Every main page at real device sizes: phones from 320 to 430 and one in landscape, iPads upright
 * and landscape (the phone project: touch, an iPhone agent), laptops and desktops up to 2560 (the desktop project).
 * On each page, scrolled to the end as a visitor would: the page never scrolls sideways, no element runs past the
 * screen's edge, and no fixed bar (the app's tab bar, the iPhone Home Screen hint) covers the last thing on the page.
 * TEST DATA: the landing's example from the fixture (landing-mock.ts), every app /api answer from app-data.ts.
 */
import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, settled, stableLayout, test } from "../fixtures";
import { mockLanding } from "../support/landing-mock";
import { exampleReport, marketLists, tokenDetail, walletReport, watchConfig } from "../support/app-data";
import { mockMarketLists, mockToken, mockWallet } from "../support/app-mock";
import { mockWatchApi } from "../support/watch-mock";

type Device = { name: string; width: number; height: number; touch: boolean };
const DEVICES: Device[] = [
  { name: "iPhone SE", width: 320, height: 568, touch: true },
  { name: "Galaxy S", width: 360, height: 800, touch: true },
  { name: "iPhone SE (2nd)", width: 375, height: 667, touch: true },
  { name: "iPhone 15", width: 393, height: 852, touch: true },
  { name: "iPhone 15 Pro Max", width: 430, height: 932, touch: true },
  { name: "phone landscape", width: 844, height: 390, touch: true },
  { name: "iPad mini", width: 768, height: 1024, touch: true },
  { name: "iPad Pro 11", width: 834, height: 1194, touch: true },
  { name: "iPad landscape", width: 1180, height: 820, touch: true },
  { name: "laptop", width: 1024, height: 768, touch: false },
  { name: "laptop", width: 1280, height: 800, touch: false },
  { name: "desktop", width: 1536, height: 864, touch: false },
  { name: "desktop", width: 1920, height: 1080, touch: false },
  { name: "wide screen", width: 2560, height: 1440, touch: false },
];

const DELIA = exampleReport().holdings.find((h) => h.token.symbol === "DELIA")!.token.mint;

const PAGES: [string, string, (page: Page) => Promise<unknown>, string][] = [
  ["landing", "/", (p) => mockLanding(p), "[data-testid=peek]"],
  ["wallet", `/w/${TEST_WALLET}`, (p) => mockWallet(p, TEST_WALLET, walletReport()), "[data-testid=summary]"],
  [
    "holdings",
    `/w/${TEST_WALLET}/holdings`,
    (p) => mockWallet(p, TEST_WALLET, walletReport()),
    "[data-testid=holding-row]",
  ],
  [
    "token",
    `/w/${TEST_WALLET}/t/${DELIA}`,
    async (p) => {
      const r = walletReport();
      await mockWallet(p, TEST_WALLET, r);
      await mockToken(p, DELIA, tokenDetail(r, "DELIA"));
    },
    "[data-testid=pool-activity]",
  ],
  ["check", "/check", (p) => mockMarketLists(p, marketLists()), "[data-testid=market-row]"],
  ["watch", "/watch", (p) => mockWatchApi(p, { config: watchConfig("not_configured") }), "[data-testid=watch-pick]"],
  ["how we calculate", "/how", async () => {}, "[data-testid=attribution]"],
  ["share page", "/s/72", async () => {}, "#sp-title"],
];

/** Scrolls to the end as a visitor would (so the landing's reveals and the Home Screen hint run), then measures. */
async function audit(page: Page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const vh = page.viewportSize()!.height;
  for (let y = 0; y < h; y += Math.round(vh * 0.8)) {
    await page.mouse.wheel(0, Math.round(vh * 0.8));
    // A wheel scroll glides: the next one starts once it has landed and the page has answered it.
    await stableLayout(page);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  // At the end: every reveal has played and whatever the scroll brought in (the Home Screen hint) is in place.
  await settled(page);
  await stableLayout(page);
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const H = window.innerHeight;
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""}.${String(el.className).split(" ").slice(0, 2).join(".")}`;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false;
      for (let a: Element | null = el; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (
          s.display === "none" ||
          s.visibility === "hidden" ||
          s.opacity === "0" ||
          (s.clip && s.clip.startsWith("rect(0"))
        )
          return false;
      }
      return true;
    };
    // Inside a box that clips (a scroller or a clipped decoration that itself fits), running past the edge is fine.
    const clipped = (el: Element) => {
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.overflowX !== "visible" || s.clipPath !== "none") {
          const r = a.getBoundingClientRect();
          if (r.right <= W + 1 && r.left >= -1) return true;
        }
      }
      return false;
    };
    const all = [...document.body.querySelectorAll("*")];
    const wide = all
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (r.right > W + 1 || r.left < -1) && !el.closest("[aria-hidden=true]") && shown(el) && !clipped(el);
      })
      .map(name);
    const bars = all.filter((el) => {
      const s = getComputedStyle(el);
      if (s.position !== "fixed" || !shown(el)) return false;
      const r = el.getBoundingClientRect();
      return r.height < H / 3 && r.bottom > H - 100 && r.width > W / 3;
    });
    let covered: string | null = null;
    if (bars.length) {
      const top = Math.min(...bars.map((b) => b.getBoundingClientRect().top));
      // Spacers kept for a bar (aria-hidden, empty) are meant to sit under it.
      const leaves = all.filter(
        (el) =>
          !el.children.length &&
          shown(el) &&
          !el.closest("[aria-hidden=true]") &&
          !bars.some((b) => b.contains(el)) &&
          getComputedStyle(el).position !== "fixed",
      );
      const last = leaves.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom)[0];
      if (last && last.getBoundingClientRect().bottom > top + 1)
        covered = `${name(last)} "${last.textContent?.trim().slice(0, 40)}" under ${bars.map(name).join(", ")}`;
    }
    return { sideways: document.documentElement.scrollWidth - W, wide, covered };
  });
}

test.describe("devices: every main page fits the screen", () => {
  for (const d of DEVICES) {
    test(`${d.name} ${d.width}×${d.height}`, async ({ page, isMobile }) => {
      test.skip(
        isMobile !== d.touch,
        d.touch ? "touch devices run in the phone project" : "desktops run in the desktop project",
      );
      test.setTimeout(120_000);
      await page.setViewportSize({ width: d.width, height: d.height });
      for (const [label, path, mock, ready] of PAGES) {
        await mock(page);
        await page.goto(path);
        await expect(page.locator(ready).locator("visible=true").first(), `${label} loads`).toBeVisible();
        const a = await audit(page);
        expect(a.sideways, `${label} at ${d.width}: no sideways scroll`).toBe(0);
        expect(a.wide, `${label} at ${d.width}: nothing wider than the screen`).toEqual([]);
        expect(a.covered, `${label} at ${d.width}: the last line is not under a fixed bar`).toBeNull();
      }
    });
  }
});
