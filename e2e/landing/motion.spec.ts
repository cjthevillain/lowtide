import type { Locator, Page } from "@playwright/test";
import { NO_SCRIPT_LINE } from "../../src/components/landing/NoScript";
import { COINGECKO_API_URL, COINGECKO_ATTRIBUTION_TEXT } from "../../src/contracts/constants";
import {
  expect,
  expectNoSeriousA11yWithoutScripts,
  hasAxTree,
  readOut,
  revealAll,
  settled,
  startWithPick,
  test,
  wheel,
} from "../fixtures";
import { fixture, mockLanding, unexpected } from "../support/landing-mock";
import { shownTotals } from "../support/app-data";

/**
 * The landing's motion. What must hold whatever the timing: under reduced motion and without
 * JavaScript the page is at rest from the first frame; with motion the hero only ever drains down from the on-screen
 * value to the real one (never the real value, then a jump up, then a count down), and the scroll reveals leave
 * nothing hidden.
 */
const usd = (v: number) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IF_SOLD = usd(shownTotals(fixture).ifSoldNow);
const ON_SCREEN = usd(shownTotals(fixture).onScreen);
const PCT = String(Math.floor(fixture.totals.pctReal.value!));
const ARMED = '[data-rv],[data-rvg],[data-rw],[data-play="wait"],[data-play="in"]';
const SECTIONS = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s11"];
const amount = (s: string) => Number(s.replace(/[^0-9.]/g, ""));
/** The landing's text-2 colour in each scheme (sea.css). */
const TEXT_2 = { light: "rgb(59, 63, 73)", dark: "rgb(201, 205, 212)" } as const;
/** The S8 band is dark in both schemes; its text-2 is the dark scheme's. */
const BAND_TEXT_2 = TEXT_2.dark;

/** WCAG contrast of an element's text colour on the first solid background behind it (its own or an ancestor's). */
const contrastOnSurface = (el: Locator) =>
  el.evaluate((node) => {
    const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
    const lum = (c: string) => {
      const [r, g, b] = rgb(c).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    let surface = "rgb(255, 255, 255)";
    for (let a: Element | null = node; a; a = a.parentElement) {
      const c = getComputedStyle(a).backgroundColor;
      if ((rgb(c)[3] ?? 1) === 1) {
        surface = c;
        break;
      }
    }
    const [hi, lo] = [lum(getComputedStyle(node).color), lum(surface)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  });

/** The heights of the windows with live numbers: the hero peek, the S4 window, the S7 share cards, the S8 receipt (0 when not shown). */
const windowHeights = (page: Page) =>
  page.evaluate(() => {
    const at: Record<string, string> = {
      peek: '[data-testid="peek"]',
      app: '[data-testid="s4"] .sg-win',
      "share wide": '[data-testid="s7"] [data-testid="share-card-wide"]',
      "share square": '[data-testid="s7"] [data-testid="share-card-square"]',
      receipt: '[data-testid="s8"] [data-testid="receipt"]',
    };
    return Object.fromEntries(
      Object.entries(at).map(([k, sel]) => [k, document.querySelector(sel)?.getBoundingClientRect().height ?? -1]),
    );
  });

type Seen = { peek: string[]; peekPct: string[]; stepPct: string[]; countUps: number };

/**
 * From the first parse on, record every value the hero peek draws (its visible number and gauge), the S3 gauge's
 * number, and whether a count-up (S2, S5, S6) was ever drawn.
 */
async function recordNumbers(page: Page) {
  await page.addInitScript(() => {
    const seen = { peek: [] as string[], peekPct: [] as string[], stepPct: [] as string[], countUps: 0 };
    (window as unknown as { __seen: typeof seen }).__seen = seen;
    const push = (list: string[], v: string | null | undefined) => {
      // "–" is the gauge before the snapshot is in (no number yet).
      const t = (v ?? "").trim();
      if (t && t !== "–" && list[list.length - 1] !== t) list.push(t);
    };
    const read = () => {
      const v = document.querySelector('[data-testid="peek-value"]');
      if (v && !v.querySelector(".sg-skel"))
        push(seen.peek, (v.querySelector(':scope > [aria-hidden="true"]') ?? v).textContent);
      push(seen.peekPct, document.querySelector(".sg-peek .sg-gauge-n")?.textContent);
      push(seen.stepPct, document.querySelector(".sg-stepg .sg-gauge-n")?.textContent);
      if (document.querySelector(".sg-count")) seen.countUps++;
    };
    new MutationObserver(read).observe(document, { subtree: true, childList: true, characterData: true });
  });
}
const seenOf = (page: Page) => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);

/** Visible elements in the viewport drawn fainter than at rest, or still moving. */
const unsettled = (page: Page) =>
  page.evaluate(() => {
    const faint: string[] = [];
    // Without JavaScript (the still line is drawn) the live slots' placeholders are hidden on purpose under it.
    const still = document.querySelector(".sg-nojs") ? ".sg-live > :not(noscript)" : null;
    for (const el of document.querySelectorAll(".sg *")) {
      // Decor, screen-reader text, closed answers and SVG parts (the logo's water clip) are not reading content; the
      // notch comes and goes with the scroll by design (shell/notch.spec.ts covers it).
      if (
        !(el instanceof HTMLElement) ||
        el.closest('[aria-hidden="true"], [hidden], .sg-sr, .sr-only, .sg-qa:not(.is-open) .sg-qa-a, .nt')
      )
        continue;
      if (still && el.closest(still)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > window.innerHeight) continue;
      const cs = getComputedStyle(el);
      // A revealed element keeps a still translate (0 0); anything else is still on its way.
      const moved = !["none", "0px", "0px 0px"].includes(cs.translate);
      if (Number(cs.opacity) < 0.99 || cs.visibility === "hidden" || moved || cs.clipPath !== "none")
        faint.push(`${el.tagName.toLowerCase()}.${el.className}`);
    }
    const moving = document
      .getAnimations()
      .filter((a) => !((a.effect as KeyframeEffect | null)?.target as Element | null)?.closest(".nt"))
      .map((a) => (a as CSSAnimation).animationName ?? "transition");
    return { faint: faint.slice(0, 10), moving };
  });

test.describe("landing motion", () => {
  test("reduced motion: nothing hidden at any scroll position, every number final from the first frame, instant accordion", async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await recordNumbers(page);
    await mockLanding(page);
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await expect(page.locator("html")).not.toHaveClass(/lt-motion/);
    await expect(page.locator(ARMED)).toHaveCount(0);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const step = await page.evaluate(() => Math.round(window.innerHeight / 2));
    for (let y = 0; y < height; y += step) {
      await page.evaluate((y) => window.scrollTo(0, y), y);
      expect(await unsettled(page), `at ${y}px`).toEqual({ faint: [], moving: [] });
    }
    const seen = await seenOf(page);
    expect(seen.peek).toEqual([IF_SOLD]);
    expect(seen.peekPct).toEqual([PCT]);
    expect(seen.stepPct).toEqual([PCT]);
    expect(seen.countUps).toBe(0);
    // At once: no transition longer than a millisecond.
    const durations = await page
      .locator(".sg-qa button, .sg-qa-a, .sg-qa-in > p")
      .evaluateAll((els) => els.flatMap((e) => getComputedStyle(e).transitionDuration.split(", ").map(parseFloat)));
    expect(Math.max(...durations)).toBeLessThanOrEqual(0.001);
    expect(unexpected(errors)).toEqual([]);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("the page reads at rest: no motion class, every section and number shown", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("html")).not.toHaveClass(/lt-motion/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("What’s your wallet really worth?");
      for (const id of SECTIONS) await expect(page.getByTestId(id), id).toBeVisible();
      await expect(page.locator(ARMED)).toHaveCount(0);
      await expect(page.getByTestId("s2")).toContainText("26.5%");
      await expect(page.getByTestId("s5")).toContainText("$95.84");
      await expect(page.getByTestId("s6")).toContainText("1,251");
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 400) {
        await page.evaluate((y) => window.scrollTo(0, y), y);
        expect((await unsettled(page)).faint, `at ${y}px`).toEqual([]);
      }
    });

    test("each live slot shows one still line instead of placeholders: centred, 15/22 in text-2, every window at its loaded height; no busy slot, and the S4 source line says the quotes load with JavaScript", async ({
      page,
      browser,
      baseURL,
      isMobile,
      hasTouch,
    }, testInfo) => {
      // The same page with JavaScript and the snapshot in, for the loaded heights (a new context takes this file's
      // options unless told otherwise).
      const ref = await browser.newContext({
        baseURL,
        isMobile,
        hasTouch,
        javaScriptEnabled: true,
        viewport: { width: 390, height: 844 },
        reducedMotion: "reduce",
        serviceWorkers: "block",
      });
      const loaded = await ref.newPage();
      await loaded.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => r.abort());
      await mockLanding(loaded);
      // Without JavaScript the landing is dark on every device; the loaded page shows the same look.
      await startWithPick(loaded, "dark");
      const sizes: [number, number][] = testInfo.project.name.startsWith("mobile")
        ? [[390, 844]]
        : [
            [1440, 900],
            [768, 1024],
          ];
      for (const [width, height] of sizes) {
        for (const device of ["light", "dark"] as const) {
          const at = `${width}, ${device} device`;
          for (const p of [page, loaded]) {
            await p.setViewportSize({ width, height });
            await p.emulateMedia({ colorScheme: device, reducedMotion: "reduce" });
            await p.goto("/");
          }
          await expect(loaded.getByTestId("peek-value")).toHaveText(IF_SOLD);

          // The hero peek, the S4 window's body, the S7 share card's middle (and the square card's, from 1280), the S8 receipt.
          const slots = page.locator(".sg-live").locator("visible=true");
          await expect(slots, at).toHaveCount(width >= 1280 ? 5 : 4);
          await expect(page.getByTestId("receipt"), at).toHaveClass(/\bsg-live\b/);
          for (const slot of await slots.all()) {
            const line = slot.locator(":scope > noscript > .sg-nojs");
            await expect(line, at).toHaveText(NO_SCRIPT_LINE);
            await expect(line, at).toBeVisible();
            await expect(line, at).toHaveCSS("font-size", "15px");
            await expect(line, at).toHaveCSS("line-height", "22px");
            const onBand = await slot.evaluate((el) => !!el.closest(".sg-band"));
            await expect(line, at).toHaveCSS("color", onBand ? BAND_TEXT_2 : TEXT_2.dark);
            // Centred: the words sit in the middle of the slot, both ways.
            const off = await slot.evaluate((el) => {
              const box = el.getBoundingClientRect();
              const words = document.createRange();
              words.selectNodeContents(el.querySelector(".sg-nojs")!);
              const t = words.getBoundingClientRect();
              return {
                x: Math.abs(t.left + t.width / 2 - (box.left + box.width / 2)),
                y: Math.abs(t.top + t.height / 2 - (box.top + box.height / 2)),
              };
            });
            expect(off.x, `${at}: across`).toBeLessThanOrEqual(1);
            expect(off.y, `${at}: down`).toBeLessThanOrEqual(1);
            // axe skips what is inside <noscript>, so the line's contrast is checked here, on the surface under it.
            expect(await contrastOnSurface(line), `${at}: contrast`).toBeGreaterThanOrEqual(4.5);
            // Nothing else in the slot is drawn: no icon, no placeholder.
            await expect(
              slot.locator(":scope > :not(noscript), :scope > :not(noscript) *").locator("visible=true"),
              at,
            ).toHaveCount(0);
          }
          await expect(page.locator(".sg-live .sg-skel").locator("visible=true"), at).toHaveCount(0);
          const asking = page.locator(".sg-live").getByText("Asking for live sell quotes");
          expect(await asking.count(), at).toBeGreaterThan(0);
          for (const t of await asking.all()) await expect(t, at).toBeHidden();
          for (const t of await page.getByTestId("s7").getByText("Not available").all())
            await expect(t, at).toBeHidden();
          // S8: no placeholder and no "Asking…" in the receipt, only the line.
          const receipt = page.getByTestId("receipt");
          await expect(receipt.locator(".sg-skel").locator("visible=true"), at).toHaveCount(0);
          await expect(receipt.getByText("Asking for live sell quotes"), at).toBeHidden();
          expect(await receipt.innerText(), at).toBe(NO_SCRIPT_LINE);
          // Read out: every shown slot's line is in the browser's accessibility tree (the hero peek's first), and
          // nothing in the page is marked busy.
          if (hasAxTree(page)) {
            const shown = await page.locator(".sg-live").evaluateAll((els) => els.map((el) => el.checkVisibility()));
            const read = await readOut(page, ".sg-live", NO_SCRIPT_LINE);
            expect(read.length, at).toBe(shown.length);
            expect(
              (await readOut(page, '[data-testid="peek"]', NO_SCRIPT_LINE))[0],
              `${at}: hero peek read out`,
            ).toBeGreaterThan(0);
            shown.forEach((on, i) =>
              on
                ? expect(read[i], `${at}: slot ${i} read out`).toBeGreaterThan(0)
                : expect(read[i], `${at}: slot ${i}`).toBe(0),
            );
          }
          await expect(page.locator("[aria-busy]"), at).toHaveCount(0);

          // The S4 source line: "quotes load with JavaScript" in place of "quoted live", the credit as it is.
          const src = page.getByTestId("s4").locator(".sg-src");
          expect((await src.innerText()).replace(/\s+/g, " "), at).toBe(
            `Example basket · real tokens, example sizes · quotes load with JavaScript · ${COINGECKO_ATTRIBUTION_TEXT} · Sell quotes: Jupiter`,
          );
          if (hasAxTree(page)) {
            expect(await readOut(page, '[data-testid="s4"] .sg-src', "quotes load with JavaScript"), at).toEqual([1]);
            expect(await readOut(page, '[data-testid="s4"] .sg-src', "quoted live"), at).toEqual([0]);
          }
          await expect(src.getByText("quoted live"), at).toBeHidden();
          const credit = src.getByRole("link", { name: "CoinGecko API" });
          await expect(credit, at).toBeVisible();
          await expect(credit, at).toHaveAttribute("href", COINGECKO_API_URL);
          await expect(credit, at).toHaveAttribute("target", "_blank");
          await expect(credit, at).toHaveAttribute("rel", "noopener noreferrer");

          // Every window keeps the height it has once the live numbers are in.
          const off = await windowHeights(page);
          const on = await windowHeights(loaded);
          for (const k of Object.keys(on))
            expect(Math.abs(off[k]! - on[k]!), `${at}: ${k} ${off[k]} vs ${on[k]}`).toBeLessThanOrEqual(2);

          const { scroll, vw } = await page.evaluate(() => ({
            scroll: document.documentElement.scrollWidth,
            vw: document.documentElement.clientWidth,
          }));
          expect(scroll, `${at}: sideways scroll`).toBeLessThanOrEqual(vw);
          await expectNoSeriousA11yWithoutScripts(page);
        }
      }
      await ref.close();
    });
  });

  test("with motion the hero drains down from the on-screen value to the real one, never the other way round", async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await recordNumbers(page);
    await mockLanding(page);
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(/lt-motion/);
    // The count is drawn aside from the real value while it drains; at the end only the real value is left.
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    const { peek, peekPct } = await seenOf(page);
    // Either it drained (hydration in time) or it rested at once (too late to drain): never the end value first.
    if (peek.length > 1) {
      expect(peek[0]).toBe(ON_SCREEN);
      expect(peekPct[0]).toBe("100");
    }
    expect(peek[peek.length - 1]).toBe(IF_SOLD);
    expect(peek.indexOf(IF_SOLD)).toBe(peek.length - 1);
    const values = peek.map(amount);
    expect(values, "never counts up").toEqual([...values].sort((a, b) => b - a));
    expect(peekPct[peekPct.length - 1]).toBe(PCT);
    expect(unexpected(errors)).toEqual([]);
  });

  test("with motion, a snapshot that comes too late for the drain shows the real value at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await recordNumbers(page);
    await mockLanding(page);
    // Held back for 1.5 s (registered last, so it runs first, then hands over to the mock).
    await page.route(
      (u) => u.pathname === "/api/wallet/example-basket",
      async (r) => {
        await new Promise((done) => setTimeout(done, 1500));
        await r.fallback();
      },
    );
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await settled(page);
    const { peek, peekPct } = await seenOf(page);
    expect(peek).toEqual([IF_SOLD]);
    expect(peekPct).toEqual([PCT]);
  });

  test("with motion, the nudge card's push shows with its card on phones (no empty band) and drops in on desktop", async ({
    browser,
  }, info) => {
    test.skip(info.project.name.startsWith("mobile"), "a fresh window per width");
    for (const [width, drop] of [
      [390, "none"],
      [1440, "sg-drop"],
    ] as const) {
      // A fresh window each time: a reveal plays once per tab.
      const ctx = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "no-preference" });
      const page = await ctx.newPage();
      await mockLanding(page);
      await page.goto("/");
      await expect(page.locator("html")).toHaveClass(/\blt-motion\b/);
      await page.waitForLoadState("networkidle");
      await page.mouse.move(100, 100);
      await wheel(page, 60);
      // Scroll down to chapter 3 as a reader would, watching every frame: the push's own animation, and whether its
      // card came in with motion.
      const seen = await page.evaluate(async () => {
        const chapter = document.querySelector('[data-testid="chapter-3"]')!;
        const ui = chapter.querySelector(".sg-ch-ui")!;
        const push = chapter.querySelector<HTMLElement>('[data-testid="push"]')!;
        const names = new Set<string>();
        let cardMoved = false;
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        const target = push.getBoundingClientRect().top + window.scrollY - window.innerHeight / 2;
        for (let y = window.scrollY; y < target; y += 120) {
          window.scrollTo(0, y);
          await frame();
        }
        window.scrollTo(0, target);
        const end = performance.now() + 3000;
        while (performance.now() < end) {
          await frame();
          if ([chapter, ui].some((el) => getComputedStyle(el).animationName !== "none")) cardMoved = true;
          names.add(getComputedStyle(push).animationName);
        }
        return { cardMoved, names: [...names].filter((n) => n !== "none") };
      });
      expect(seen.cardMoved, `${width} px: the card comes in with motion`).toBe(true);
      expect(seen.names, `${width} px`).toEqual(drop === "none" ? [] : [drop]);
      await ctx.close();
    }
  });

  test("with motion, the page is at rest until the first scroll, what is on screen then never waits, and every reveal comes in once and stays", async ({
    page,
    errors,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await mockLanding(page);
    await page.goto("/");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await settled(page);
    // Nothing waits before the visitor scrolls: an audit or a reader that does not scroll sees the page at rest.
    await expect(page.locator(ARMED)).toHaveCount(0);
    await expect(page.locator(".sg-count")).toHaveCount(0);
    expect((await unsettled(page)).faint).toEqual([]);
    // The first scroll arms what is still below the fold, and only that.
    await page.mouse.move(100, 100);
    await wheel(page, 60);
    await expect(page.locator('[data-rvg="wait"]').first()).toBeAttached();
    const onScreen = await page.evaluate(
      () =>
        [...document.querySelectorAll('[data-rv="wait"],[data-rvg="wait"],[data-rw="wait"],[data-play="wait"]')].filter(
          (e) => e.getBoundingClientRect().top < window.innerHeight,
        ).length,
    );
    expect(onScreen).toBe(0);
    await revealAll(page);
    await settled(page);
    expect(await page.locator('[data-rv="in"],[data-rvg="in"]').count()).toBeGreaterThan(10);
    await expect(page.getByTestId("s2")).toContainText("26.5%");
    await expect(page.getByTestId("s5")).toContainText("$95.84");
    await expect(page.getByTestId("s6")).toContainText("1,251");
    await expect(page.locator(".sg-count")).toHaveCount(0);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const step = await page.evaluate(() => Math.round(window.innerHeight / 2));
    for (let y = 0; y < height; y += step) {
      await page.evaluate((y) => window.scrollTo(0, y), y);
      const { faint, moving } = await unsettled(page);
      expect(faint, `at ${y}px`).toEqual([]);
      // Only the S3 "Checking" ring turns.
      expect(
        moving.filter((n) => n !== "sg-spin"),
        `at ${y}px`,
      ).toEqual([]);
    }
    expect(unexpected(errors)).toEqual([]);
  });
});
