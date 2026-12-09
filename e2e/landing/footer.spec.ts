import AxeBuilder from "@axe-core/playwright";
import type { Page, Route } from "@playwright/test";
import { COINGECKO_API_URL } from "../../src/contracts/constants";
import { expect, expectNear, hasAxTree, nextFrames, readOut, settled, startWithPick, test, wheel } from "../fixtures";
import { PENDING_ROWS, fixture, mockLanding, unexpected } from "../support/landing-mock";

/**
 * The landing footer, the "Waterline": the links and the live "Low tide now" line, then one big
 * "lowtide" cut by the accent waterline. Above the line the word is in text-1; below it the same letters carry on in the
 * accent at 22% inside the water band, shifted a little to the right, and the credits sit in the water.
 */

/** The spec's size table: font size, the clip above the line, the water strip, the word's top in the clip, the shift. */
const SIZES = {
  1440: { font: 280, clip: 200, strip: 64, top: 24, shift: 5, side: 120 },
  1280: { font: 280, clip: 200, strip: 64, top: 24, shift: 5, side: 40 },
  1024: { font: 200, clip: 143, strip: 46, top: 17, shift: 4, side: 32 },
  768: { font: 160, clip: 114, strip: 37, top: 14, shift: 3, side: 32 },
  390: { font: 112, clip: 96, strip: 28, top: 26, shift: 2, side: 16 },
} as const;
type Width = keyof typeof SIZES;
const widthsFor = (project: string): Width[] => (project.startsWith("mobile") ? [390] : [1440, 1280, 1024, 768]);

const COLOURS = {
  light: {
    ink: "rgb(16, 17, 20)",
    learn: "rgb(91, 96, 108)",
    live: "rgb(8, 106, 134)",
    top: "rgb(228, 228, 224)",
    band: "rgb(225, 241, 246)",
    line: "rgb(8, 106, 134)",
    glass: "rgb(8, 106, 134)",
    credit: "rgb(8, 106, 134)",
  },
  dark: {
    ink: "rgb(243, 244, 241)",
    learn: "rgb(164, 170, 181)",
    live: "rgb(98, 224, 255)",
    top: "rgb(42, 46, 53)",
    band: "rgb(21, 34, 40)",
    line: "rgb(98, 224, 255)",
    glass: "rgb(98, 224, 255)",
    credit: "rgb(98, 224, 255)",
  },
} as const;

const PRODUCT = ["Check a wallet", "Check before you buy", "Watch", "Share"];
const LEARN = ["How we calculate", "What we found", "Questions"];
const PCT = Math.floor(fixture.totals.pctReal.value!);
/** The snapshot's quote time in UTC, read straight from the ISO string. */
const HHMM = (fixture.quotedTo ?? fixture.snapshotAt).slice(11, 16);
/** The line in the visitor's clock (no day: it is now), then the full UTC time that screen readers hear. */
const liveLine = (pct: number) =>
  new RegExp(
    String.raw`^Low tide now: the example basket is ${pct}% real · \d\d:\d\d \(\d{1,2} [A-Z][a-z]{2} \d{4}, ${HHMM} UTC\)$`,
  );
const LIVE_LINE = liveLine(PCT);
const isFirst = (u: URL) => u.pathname === "/api/wallet/example-basket" && !u.searchParams.has("snapshot");
const isPoll = (u: URL) => u.pathname === "/api/wallet/example-basket" && u.searchParams.has("snapshot");

/** Where the footer's parts sit, relative to the footer's top, and each letter of the two copies of the word. */
const geometry = (page: Page) =>
  page.evaluate(() => {
    const foot = document.querySelector("footer.sg-foot")!;
    const f = foot.getBoundingClientRect();
    const box = (el: Element | null) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return {
        left: b.left,
        right: b.right,
        top: b.top - f.top,
        bottom: b.bottom - f.top,
        width: b.width,
        height: b.height,
      };
    };
    const letters = (el: Element) => {
      const t = el.firstChild as Text;
      return [...t.data].map((_, i) => {
        const r = document.createRange();
        r.setStart(t, i);
        r.setEnd(t, i + 1);
        const b = r.getBoundingClientRect();
        return { x: b.left, top: b.top - f.top, bottom: b.bottom - f.top };
      });
    };
    /**
     * The copy in the water is drawn by CSS (::before), which has no text to measure: set the same word as text in the
     * same box (a probe with the same classes, its own ::before off), read its letters, and take it out again.
     */
    const inWater = (glass: Element) => {
      const off = document.createElement("style");
      off.textContent = ".sg-wl-glass[data-probe]::before{content:none}";
      document.head.append(off);
      const probe = document.createElement("span");
      probe.className = glass.className;
      probe.dataset.probe = "";
      probe.textContent = "lowtide";
      glass.after(probe);
      const same = JSON.stringify(box(probe)) === JSON.stringify(box(glass));
      const out = letters(probe).map((l) => ({ ...l, same }));
      probe.remove();
      off.remove();
      return out;
    };
    const links = [...foot.querySelectorAll(".sg-foot-nav a")].map((a) => box(a)!);
    return {
      vw: document.documentElement.clientWidth,
      scroll: document.documentElement.scrollWidth,
      nav: box(foot.querySelector(".sg-foot-nav")),
      links,
      now: box(foot.querySelector(".sg-wl-now")),
      clip: box(foot.querySelector(".sg-wl-clip"))!,
      water: box(foot.querySelector(".sg-wl-water"))!,
      strip: box(foot.querySelector(".sg-wl-strip"))!,
      credits: box(foot.querySelector(".sg-wl-credits"))!,
      /** The two copies' boxes: each is its line box (line height = font size). */
      inkBox: box(foot.querySelector(".sg-wl-ink"))!,
      glassBox: box(foot.querySelector(".sg-wl-glass"))!,
      ink: letters(foot.querySelector(".sg-wl-ink")!),
      glass: inWater(foot.querySelector(".sg-wl-glass")!),
    };
  });

/** The word's size, and the two copies joined at the waterline (the same baseline, the letters shifted by the table's shift). */
async function expectWaterline(page: Page, width: Width, at: string) {
  const s = SIZES[width];
  await expect(page.locator(".sg-wl-ink"), at).toHaveText("lowtide");
  // The copy in the water is the same word, drawn by CSS with the same type.
  const type = (sel: string, pseudo?: string) =>
    page.locator(sel).evaluate((el, pseudo) => {
      const cs = getComputedStyle(el, pseudo);
      return [
        cs.fontFamily,
        cs.fontSize,
        cs.fontWeight,
        cs.letterSpacing,
        cs.lineHeight,
        cs.textAlign,
        cs.whiteSpace,
        cs.fontKerning,
        cs.fontFeatureSettings,
      ].join(" | ");
    }, pseudo);
  expect(await page.locator(".sg-wl-glass").evaluate((el) => getComputedStyle(el, "::before").content), at).toBe(
    '"lowtide" / ""',
  );
  expect(await type(".sg-wl-glass", "::before"), `${at}: the same type in the water`).toBe(await type(".sg-wl-ink"));
  for (const sel of [".sg-wl-ink", ".sg-wl-glass"]) {
    const word = page.locator(sel);
    await expect(word, `${at} ${sel}`).toHaveCSS("font-size", `${s.font}px`);
    await expect(word, `${at} ${sel}`).toHaveCSS("line-height", `${s.font}px`);
    await expect(word, `${at} ${sel}`).toHaveCSS("font-weight", "600");
    // To 0.01 px: WebKit reports -16.8 as -16.799999.
    const spacing = await word.evaluate((e) => parseFloat(getComputedStyle(e).letterSpacing));
    expect(spacing, `${at} ${sel}: letter-spacing`).toBeCloseTo(s.font * -0.06, 2);
  }
  const g = await geometry(page);
  expect(g.clip.height, `${at}: clip`).toBeCloseTo(s.clip, 1);
  expect(g.strip.height, `${at}: strip`).toBeCloseTo(s.strip, 1);
  // The waterline: the water band starts where the clip ends, with the 1.5 px line, then the strip.
  expect(g.water.top, `${at}: water under the clip`).toBeCloseTo(g.clip.bottom, 1);
  expect(g.strip.top - g.water.top, `${at}: the line`).toBeCloseTo(1.5, 1);
  // One line box for both copies: its top is the table's text top in the clip, whichever clip the copy sits in.
  expect(g.inkBox.top - g.clip.top, `${at}: text top`).toBeCloseTo(s.top, 0);
  expect(g.glassBox.top, `${at}: the water's copy on the same line box`).toBeCloseTo(g.inkBox.top, 1);
  expect(g.inkBox.height, `${at}: line height`).toBeCloseTo(s.font, 1);
  expect(g.glassBox.height, `${at}: line height`).toBeCloseTo(s.font, 1);
  expect(g.glassBox.width, `${at}: the same box width`).toBeCloseTo(g.inkBox.width, 1);
  expect(g.glassBox.left - g.inkBox.left, `${at}: the shift`).toBeCloseTo(s.shift, 1);
  expect(g.glass[0]!.same, `${at}: the probe sits in the water's box`).toBe(true);
  expect(g.ink.length).toBe(7);
  expect(g.glass.length).toBe(7);
  for (let i = 0; i < g.ink.length; i++) {
    const a = g.ink[i]!;
    const b = g.glass[i]!;
    // Letter by letter on the same baseline (the same glyph boxes, top and bottom).
    expect(Math.abs(b.top - a.top), `${at}: letter ${i} baseline`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(b.bottom - a.bottom), `${at}: letter ${i} baseline`).toBeLessThanOrEqual(0.5);
    // Letter by letter, the water's copy is the one above moved right by the shift, within 1 px.
    expect(Math.abs(b.x - a.x - s.shift), `${at}: letter ${i} across the line`).toBeLessThanOrEqual(1);
  }
  // Centred on the page.
  const mid = (g.ink[0]!.x + g.ink[6]!.x) / 2;
  expect(Math.abs(mid - g.vw / 2), `${at}: centred`).toBeLessThan(s.font * 0.3);
  return g;
}

const waitForLine = (page: Page) => expect(page.getByTestId("tide-now")).toHaveAttribute("data-state", "ready");

test.describe("landing footer: the waterline", () => {
  test("at 1440, 1280, 1024, 768 and 390, light and dark: the word at the table size, both copies joined at the waterline, the water colours, the links and the live line, no sideways scroll, axe clean", async ({
    page,
    errors,
  }, testInfo) => {
    test.setTimeout(150_000);
    await mockLanding(page);
    await startWithPick(page, "auto");
    for (const width of widthsFor(testInfo.project.name)) {
      const s = SIZES[width];
      await page.setViewportSize({ width, height: 900 });
      for (const scheme of ["light", "dark"] as const) {
        const at = `${width} ${scheme}`;
        const c = COLOURS[scheme];
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await page.goto("/");
        await waitForLine(page);
        const foot = page.getByTestId("s11");
        await foot.scrollIntoViewIfNeeded();
        const g = await expectWaterline(page, width, at);

        // Colours: the top line, the word in text-1, the water, the waterline, the accent at 22%, the credits.
        await expect(foot, at).toHaveCSS("border-top-color", c.top);
        await expect(page.locator(".sg-wl-ink"), at).toHaveCSS("color", c.ink);
        await expect(page.locator(".sg-wl-glass"), at).toHaveCSS("color", c.glass);
        await expect(page.locator(".sg-wl-glass"), at).toHaveCSS("opacity", "0.22");
        const water = page.getByTestId("wl-water");
        await expect(water, at).toHaveCSS("background-color", c.band);
        expect(await water.evaluate((el) => getComputedStyle(el, "::before").backgroundColor), `${at}: waterline`).toBe(
          c.line,
        );
        const credits = page.locator(".sg-wl-credits");
        await expect(credits, at).toHaveCSS("color", c.credit);
        await expect(credits, at).toHaveCSS("font-size", "13px");
        await expect(credits, at).toHaveCSS("line-height", "18px");
        // The credits sit in the water.
        expect(g.credits.top, `${at}: credits in the water`).toBeGreaterThanOrEqual(g.strip.bottom - 0.5);
        expect(g.credits.bottom, `${at}: credits in the water`).toBeLessThanOrEqual(g.water.bottom + 0.5);
        expect(await credits.innerText(), at).toMatch(
          /^Powered by CoinGecko API · Sell quotes: Jupiter · Balances: Solana\s+Estimates only\. Not advice\.$/,
        );
        const cg = credits.getByRole("link", { name: "CoinGecko API" });
        await expect(cg, at).toHaveAttribute("href", COINGECKO_API_URL);
        await expect(cg, at).toHaveCSS("text-decoration-line", "underline");

        // The links: Product in text-1, Learn in text-3, 15/20, from the page's side padding.
        const nav = foot.getByRole("navigation", { name: "Footer" });
        await expect(nav.getByRole("link"), at).toHaveText([...PRODUCT, ...LEARN]);
        for (const name of PRODUCT)
          await expect(nav.getByRole("link", { name, exact: true }), `${at} ${name}`).toHaveCSS("color", c.ink);
        for (const name of LEARN)
          await expect(nav.getByRole("link", { name, exact: true }), `${at} ${name}`).toHaveCSS("color", c.learn);
        await expect(nav.getByRole("link").first(), at).toHaveCSS("font-size", "15px");
        expect(g.nav!.left, `${at}: side padding`).toBeCloseTo(s.side, 0);
        expect(g.credits.left, `${at}: credits side padding`).toBeCloseTo(s.side, 0);

        // The live line, from the hero's snapshot: the % rounded down and the quote time in UTC, 13/18 in the accent.
        const live = page.getByTestId("tide-now");
        await expect(live, at).toHaveText(LIVE_LINE);
        await expect(live, at).toHaveCSS("color", c.live);
        await expect(live, at).toHaveCSS("font-size", "13px");
        await expect(live, at).toHaveCSS("line-height", "18px");
        await expect(live.locator(".sg-wl-dot"), at).toHaveCSS("width", "6px");
        await expect(live.locator(".sg-wl-dot"), at).toHaveCSS("background-color", c.live);
        const lastWord = g.links[PRODUCT.length - 1]!;
        if (width >= 1280) {
          // One row: the links on the left, the live line on the right edge of the content.
          expect(
            Math.abs(g.now!.top + g.now!.height / 2 - (g.nav!.top + g.nav!.height / 2)),
            `${at}: one row`,
          ).toBeLessThanOrEqual(1);
          expect(g.now!.right, `${at}: live line on the right`).toBeCloseTo(width - s.side, 0);
          expect(g.nav!.top, `${at}: 56 above the links`).toBeCloseTo(1 + 56, 0);
        } else if (width >= 1024) {
          // 1024 to 1279 (between the designed sizes): the live line under the links, left-aligned, 16 between.
          expect(g.now!.left, `${at}: left-aligned`).toBeCloseTo(g.nav!.left, 0);
          expect(g.now!.top - g.nav!.bottom, `${at}: 16 between`).toBeCloseTo(16, 0);
        } else {
          // Tablets and phones, as designed: Product and Learn in two columns 24 apart (200 px wide on tablets),
          // each link a 44 px tap row with no gap between rows; the live line 28 under the last word.
          for (const l of g.links) expect(l.height, `${at}: tap row`).toBeGreaterThanOrEqual(44);
          for (let i = 1; i < PRODUCT.length; i++)
            expect(g.links[i]!.top - g.links[i - 1]!.top, `${at}: rows`).toBeCloseTo(44, 0);
          expect(g.links[PRODUCT.length]!.left, `${at}: Learn column`).toBeGreaterThan(g.links[0]!.right);
          expect(g.links[PRODUCT.length]!.left - g.links[0]!.right, `${at}: 24 between the columns`).toBeCloseTo(24, 0);
          if (width === 768) expect(g.links[0]!.width, `${at}: 200 px columns`).toBeCloseTo(200, 0);
          expect(g.links[0]!.top + 12, `${at}: 40 above the first word`).toBeCloseTo(1 + 40, 0);
          expect(g.now!.left, `${at}: live line left-aligned`).toBeCloseTo(g.nav!.left, 0);
          expect(g.now!.top - (lastWord.bottom - 12), `${at}: 28 above the live line`).toBeCloseTo(28, 0);
        }
        // The clip sits right under the link row.
        expect(g.clip.top, `${at}: the clip under the link row`).toBeCloseTo(Math.max(g.now!.bottom, g.nav!.bottom), 0);

        // Read out once: the copy in the water is hidden from screen readers.
        await expect(
          page.locator(".sg-wl-glass").locator('xpath=ancestor-or-self::*[@aria-hidden="true"]'),
          at,
        ).toHaveCount(1);
        await expect(
          page.locator(".sg-wl-ink").locator('xpath=ancestor-or-self::*[@aria-hidden="true"]'),
          at,
        ).toHaveCount(0);
        if (hasAxTree(page))
          expect(await readOut(page, "footer.sg-foot", "lowtide"), `${at}: read out once`).toEqual([1]);

        // Nothing sticks out sideways.
        expect(g.scroll, `${at}: sideways scroll`).toBeLessThanOrEqual(g.vw);
        const { violations } = await new AxeBuilder({ page: page as never })
          .include("footer.sg-foot")
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          violations.map((v) => `${v.impact}: ${v.id} ${v.nodes[0]?.target.join(" ")}`),
          `${at}: axe`,
        ).toEqual([]);
      }
    }
    // The old footer's parts are gone.
    const foot = page.getByTestId("s11");
    await expect(foot.locator(".sg-lockup, .sg-foot-h, .sg-foot-brand, .sg-foot-word")).toHaveCount(0);
    await expect(foot.getByText("Real sell quotes for any Solana wallet")).toHaveCount(0);
    for (const h of ["Product", "Learn"]) await expect(foot.getByText(h, { exact: true })).toHaveCount(0);
    expect(unexpected(errors)).toEqual([]);
  });

  test("matches the footer design at 1440, 768 and 390: where each part starts, the gaps and the footer's height", async ({
    page,
  }, testInfo) => {
    /**
     * From the top of the footer (its 1 px top line included), as the desktop, tablet and phone designs lay them out: the first link
     * box, the live line, the clip, the water (the 1.5 px line, then the strip), the credits, the whole footer.
     */
    const DESIGNED = {
      1440: { link: 57, now: 58, clip: 77, water: 277, credits: 362.5, height: 416.5 },
      768: { link: 29, now: 221, clip: 239, water: 353, credits: 411.5, height: 465.5 },
      390: { link: 29, now: 221, clip: 239, water: 335, credits: 380.5, height: 472.5 },
    } as const;
    await mockLanding(page);
    await startWithPick(page, "light");
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    for (const width of testInfo.project.name.startsWith("mobile") ? ([390] as const) : ([1440, 768] as const)) {
      const at = `${width}`;
      const p = DESIGNED[width];
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      await waitForLine(page);
      const g = await geometry(page);
      const f = await page.getByTestId("s11").evaluate((el) => {
        const top = el.getBoundingClientRect().top;
        return {
          height: el.getBoundingClientRect().height,
          wrap: getComputedStyle(el.querySelector(".sg-foot-top")!).flexWrap,
          credits: [...el.querySelectorAll(".sg-wl-credits > p")].map((c) => {
            const b = c.getBoundingClientRect();
            return { top: b.top - top, bottom: b.bottom - top, left: b.left, right: b.right };
          }),
        };
      });
      expectNear(g.links[0]!.top, p.link, `${at}: first link`);
      expectNear(g.now!.top, p.now, `${at}: live line`);
      expectNear(g.clip.top, p.clip, `${at}: clip`);
      expectNear(g.water.top, p.water, `${at}: water`);
      expectNear(f.credits[0]!.top, p.credits, `${at}: credits`);
      expectNear(f.height, p.height, `${at}: footer height`);
      const side = SIZES[width].side;
      if (width === 1440) {
        // One row that wraps when it doesn't fit; the links 28 apart, 15/20.
        expect(f.wrap, at).toBe("wrap");
        for (let i = 1; i < g.links.length; i++)
          expect(g.links[i]!.left - g.links[i - 1]!.right, `${at}: 28 between links`).toBeCloseTo(28, 0);
        for (const l of g.links) expect(l.height, `${at}: 20 px line`).toBeCloseTo(20, 1);
      } else {
        // The Learn column 24 after the Product column: 200 px columns on tablets, two equal columns on phones.
        const col = width === 768 ? 200 : (width - 2 * side - 24) / 2;
        expect(g.links[PRODUCT.length]!.left, `${at}: Learn column`).toBeCloseTo(side + col + 24, 0);
        for (const l of g.links) expect(l.height, `${at}: 44 px rows`).toBeCloseTo(44, 1);
      }
      // The credits: one row on desktops and tablets (the note on the right edge), stacked 6 apart on phones, where the
      // first line wraps after "Balances:" as on M1.
      if (width === 390) {
        expect(f.credits[0]!.bottom - f.credits[0]!.top, `${at}: two lines`).toBeCloseTo(36, 1);
        expect(f.credits[1]!.top - f.credits[0]!.bottom, `${at}: 6 between`).toBeCloseTo(6, 1);
      } else {
        expect(f.credits[1]!.top, `${at}: one row`).toBeCloseTo(f.credits[0]!.top, 1);
        expect(f.credits[1]!.right, `${at}: note on the right`).toBeCloseTo(width - side, 0);
      }
    }
  });

  test("the live line rounds the % down", async ({ page }) => {
    await page.route(isFirst, (r) => {
      const report = structuredClone(fixture);
      report.totals.pctReal = { ...report.totals.pctReal, value: 79.996, raw: 79.996 } as typeof report.totals.pctReal;
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report) });
    });
    await page.goto("/");
    await expect(page.getByTestId("tide-now")).toHaveText(liveLine(79));
  });

  test("while the snapshot loads the live line keeps its height at opacity 0, and nothing in the footer shifts when it arrives (motion on)", async ({
    page,
  }, testInfo) => {
    const sizes: [number, number][] = testInfo.project.name.startsWith("mobile")
      ? [
          [390, 18],
          [360, 36],
        ]
      : [
          [1440, 18],
          [1024, 18],
          [768, 18],
        ];
    await mockLanding(page);
    for (const [width, reserved] of sizes) {
      const at = `${width}`;
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      const held: Route[] = [];
      const hold = (r: Route) => void held.push(r);
      await page.route(isFirst, hold);
      // A fresh load at the top (going to the same address again would reload it at the old scroll position).
      await page.goto("about:blank");
      await page.goto("/");
      await expect.poll(() => held.length).toBeGreaterThan(0);
      await expect(page.locator("html")).toHaveClass(/lt-motion/);
      // The first scroll arms the word; then down to the footer, its top at 60% of the viewport (past the 90% line,
      // and not at the very end of the page), and let the word rise and settle.
      await page.mouse.move(100, 100);
      await wheel(page, 60);
      await expect(page.getByTestId("s11"), at).toHaveAttribute("data-rw", "wait");
      await page.evaluate(() => {
        const f = document.querySelector("footer")!;
        window.scrollTo(0, f.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.6);
      });
      await expect(page.getByTestId("s11"), at).toHaveAttribute("data-rw", "in");
      await settled(page);
      const live = page.getByTestId("tide-now");
      await expect(live, at).toHaveAttribute("data-state", "wait");
      await expect(live, at).toHaveAttribute("aria-hidden", "true");
      await expect(live, at).toHaveCSS("opacity", "0");
      await expect(live, at).toHaveText("");
      const before = await geometry(page);
      expect(before.now!.height, `${at}: kept height`).toBeCloseTo(reserved, 1);
      await page.evaluate(() => {
        const w = window as unknown as { __shifts: { value: number; inFoot: boolean }[] };
        w.__shifts = [];
        const foot = document.querySelector("footer")!;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as (PerformanceEntry & { value: number; sources: { node?: Node }[] })[]) {
            // Inside the footer: any of its parts moving within it (the footer moving as a whole is counted in view).
            w.__shifts.push({
              value: e.value,
              inFoot: e.sources.some((s) => !!s.node && s.node !== foot && foot.contains(s.node)),
            });
          }
        }).observe({ type: "layout-shift" });
      });
      await page.unroute(isFirst, hold);
      for (const r of held) await r.fallback();
      await expect(live, at).toHaveText(LIVE_LINE);
      await expect(live, at).toHaveCSS("opacity", "1");
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 300)))),
      );
      const shifts = await page.evaluate(
        () => (window as unknown as { __shifts: { value: number; inFoot: boolean }[] }).__shifts,
      );
      const footCls = shifts.filter((s) => s.inFoot).reduce((sum, s) => sum + s.value, 0);
      const allCls = shifts.reduce((sum, s) => sum + s.value, 0);
      testInfo.annotations.push({
        type: "footer CLS",
        description: `${at}: footer ${footCls.toFixed(4)}, in view ${allCls.toFixed(4)}`,
      });
      // Inside the footer nothing moves. (The footer as a whole can move by a few px here: the S4 window and the S8
      // receipt change height above it when the snapshot lands; that is outside the footer and reported, not tested.)
      expect(footCls, `${at}: footer CLS`).toBe(0);
      const after = await geometry(page);
      for (const k of ["now", "clip", "water", "credits", "inkBox", "glassBox"] as const)
        expect(after[k]!.top, `${at}: ${k} stays`).toBeCloseTo(before[k]!.top, 1);
      expect(after.now!.height, `${at}: the line's height`).toBeCloseTo(before.now!.height, 1);
    }
  });

  test("when the snapshot fails, the recorded example shows and the line says it is recorded, with its day, at the same height", async ({
    page,
    errors,
    isMobile,
  }) => {
    await mockLanding(page, "down");
    await page.goto("/");
    await expect(page.getByTestId("peek").locator(".sg-sum-meta")).toHaveAttribute("data-state", "recorded");
    const line = page.getByTestId("tide-now");
    await expect(line).toHaveAttribute("data-state", "recorded");
    await expect(line).toHaveText(
      new RegExp(String.raw`^Recorded \d{1,2} [A-Z][a-z]{2} \(.+ UTC\): the example basket was ${PCT}% real$`),
    );
    if (!isMobile) {
      // From 1280 it shares the links' row, on its right edge, like the live line.
      const footer = page.getByRole("navigation", { name: "Footer" });
      for (const width of [1440, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        const [nav, at] = [(await footer.boundingBox())!, (await line.boundingBox())!];
        expect(Math.abs(at.y + at.height / 2 - (nav.y + nav.height / 2)), `${width}: on the links' row`).toBeLessThan(
          2,
        );
      }
    }
    // One line, the height the line keeps for itself while it waits.
    expect((await line.boundingBox())!.height).toBeCloseTo(18, 1);
    expect(await page.getByTestId("s11").innerText()).not.toContain("Low tide now");
    expect(unexpected(errors)).toEqual([]);
  });

  test("with no % in the snapshot the live line stays hidden", async ({ page }) => {
    await page.route(isFirst, (r) => {
      const report = structuredClone(fixture);
      report.totals.pctReal = { ...report.totals.pctReal, value: null } as unknown as typeof report.totals.pctReal;
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(report) });
    });
    await page.goto("/");
    await expect(page.getByTestId("app-value")).not.toHaveText(/Asking/);
    const live = page.getByTestId("tide-now");
    await expect(live).toHaveAttribute("data-state", "wait");
    await expect(live).toBeHidden();
    expect(await page.getByTestId("s11").innerText()).not.toMatch(/\d\s*%/);
  });

  test("a partial snapshot leaves the live line hidden until every quote is in", async ({ page }) => {
    await mockLanding(page, "partial");
    const held: Route[] = [];
    await page.route(isPoll, (r) => void held.push(r));
    await page.goto("/");
    const total = fixture.progress.rowsToQuote;
    await expect(page.getByTestId("peek")).toContainText(`${total - PENDING_ROWS} of ${total} quotes in`);
    await expect(page.getByTestId("tide-now")).toHaveAttribute("data-state", "wait");
    await expect(page.getByTestId("tide-now")).toBeHidden();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await page.unroute(isPoll);
    for (const r of held) await r.fallback();
    await expect(page.getByTestId("tide-now")).toHaveText(LIVE_LINE);
  });

  test("reduced motion: the word is at rest from the start, also after scrolling to the footer", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockLanding(page);
    await page.goto("/");
    await page.mouse.move(100, 100);
    await wheel(page, 60);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await waitForLine(page);
    const foot = page.getByTestId("s11");
    await expect(foot).not.toHaveAttribute("data-rw", /.*/);
    for (const sel of [".sg-wl-ink", ".sg-wl-glass"]) await expect(page.locator(sel)).toHaveCSS("translate", "none");
    expect(await foot.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  });

  test("with motion, both copies rise together from 40% (30% on phones) over 1000 ms when the footer top passes 90% of the viewport; the water does not move", async ({
    page,
    errors,
  }, testInfo) => {
    const phone = testInfo.project.name.startsWith("mobile");
    const s = SIZES[phone ? 390 : 1440];
    const from = phone ? 0.3 : 0.4;
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await mockLanding(page);
    await page.goto("/");
    await waitForLine(page);
    await settled(page);
    await page.mouse.move(100, 100);
    await wheel(page, 60);
    const foot = page.getByTestId("s11");
    await expect(foot).toHaveAttribute("data-rw", "wait");
    // Armed: both copies sit 40% (30%) of the line box lower in their clips; the water band is where it rests.
    // Places the footer, waits two frames and gives back its state then (read in the same call, so a slow browser
    // still reads it well before the 400 ms safety net).
    const placeFootTop = (share: number) =>
      page.evaluate(async (share) => {
        const f = document.querySelector("footer")!;
        window.scrollTo(0, f.getBoundingClientRect().top + window.scrollY - window.innerHeight * share);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return f.getAttribute("data-rw");
      }, share);
    // Below the 90% line it waits.
    expect(await placeFootTop(0.95)).toBe("wait");
    const armed = await geometry(page);
    expect(armed.inkBox.top - armed.clip.top, "armed: lower by the rise").toBeCloseTo(s.top + s.font * from, 0);
    expect(armed.glassBox.top - armed.inkBox.top, "armed: still joined").toBeCloseTo(0, 0);
    await placeFootTop(0.85);
    // Read as soon as it comes in, in the same call: a slow browser could otherwise finish the rise first.
    const anim = await page.evaluate(async () => {
      const f = document.querySelector("footer")!;
      for (let i = 0; i < 120 && f.getAttribute("data-rw") !== "in"; i++)
        await new Promise((r) => requestAnimationFrame(r));
      const one = (sel: string) => {
        const a = document.querySelector(sel)!.getAnimations()[0] as CSSAnimation | undefined;
        if (!a) return null;
        const k = (a.effect as KeyframeEffect).getKeyframes()[0]!;
        return {
          name: a.animationName,
          start: a.startTime,
          duration: a.effect!.getTiming().duration,
          easing: k.easing,
          translate: k.translate,
        };
      };
      return {
        ink: one(".sg-wl-ink"),
        glass: one(".sg-wl-glass"),
        water: document.querySelector(".sg-wl-water")!.getAnimations({ subtree: false }).length,
      };
    });
    for (const k of ["ink", "glass"] as const) {
      expect(anim[k], k).toMatchObject({
        name: "sg-word",
        duration: 1000,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        translate: `0px ${from * 100}%`,
      });
    }
    await expect(foot).toHaveAttribute("data-rw", "in");
    expect(anim.glass!.start, "together").toBe(anim.ink!.start);
    expect(anim.water, "the water band does not move").toBe(0);
    // While it rises the two copies stay joined, and the water band stays put: checked frame by frame to the end.
    const rising = () => page.locator(".sg-wl-ink").evaluate((el) => el.getAnimations().length > 0);
    let i = 0;
    for (; await rising(); i++) {
      const g = await geometry(page);
      expect(Math.abs(g.glassBox.top - g.inkBox.top), `rising ${i}`).toBeLessThanOrEqual(0.5);
      expect(g.water.top, `water ${i}`).toBeCloseTo(armed.water.top, 1);
      await nextFrames(page, 1);
    }
    expect(i, "frames checked while it rose").toBeGreaterThan(0);
    await settled(page);
    const rest = await geometry(page);
    expect(rest.inkBox.top - rest.clip.top, "at rest").toBeCloseTo(s.top, 0);
    expect(rest.water.top).toBeCloseTo(armed.water.top, 1);
    for (const sel of [".sg-wl-ink", ".sg-wl-glass"])
      expect(await page.locator(sel).evaluate((el) => el.getAnimations().length)).toBe(0);
    expect(unexpected(errors)).toEqual([]);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("the footer is at rest and complete: links, the word joined at the waterline, the credits; no live line and none of the old parts", async ({
      page,
    }, testInfo) => {
      const widths: Width[] = testInfo.project.name.startsWith("mobile") ? [390] : [1440, 1024, 768];
      for (const width of widths) {
        const at = `${width} without JavaScript`;
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/");
        const foot = page.getByTestId("s11");
        await foot.scrollIntoViewIfNeeded();
        await expect(foot, at).not.toHaveAttribute("data-rw", /.*/);
        await expect(page.locator("html"), at).not.toHaveClass(/lt-motion/);
        const live = page.getByTestId("tide-now");
        await expect(live, at).toHaveCSS("display", "none");
        await expect(live, at).toBeHidden();
        expect(await foot.innerText(), at).not.toContain("Low tide now");
        await expect(foot.getByRole("navigation", { name: "Footer" }).getByRole("link"), at).toHaveText([
          ...PRODUCT,
          ...LEARN,
        ]);
        for (const l of await foot.getByRole("link").all()) await expect(l, at).toBeVisible();
        await expect(page.locator(".sg-wl-ink"), at).toBeVisible();
        for (const sel of [".sg-wl-ink", ".sg-wl-glass"])
          await expect(page.locator(sel), at).toHaveCSS("translate", "none");
        await expectWaterline(page, width, at);
        await expect(page.locator(".sg-wl-credits"), at).toBeVisible();
        await expect(page.locator(".sg-wl-credits").getByRole("link", { name: "CoinGecko API" }), at).toHaveAttribute(
          "href",
          COINGECKO_API_URL,
        );
        await expect(page.locator(".sg-wl-credits"), at).toContainText("Estimates only. Not advice.");
        await expect(foot.locator(".sg-lockup, .sg-foot-h, .sg-foot-brand, .sg-foot-word"), at).toHaveCount(0);
        const { scroll, vw } = await page.evaluate(() => ({
          scroll: document.documentElement.scrollWidth,
          vw: document.documentElement.clientWidth,
        }));
        expect(scroll, `${at}: sideways scroll`).toBeLessThanOrEqual(vw);
      }
    });
  });
});
