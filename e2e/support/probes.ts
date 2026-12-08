/**
 * Probes the specs share: how a page or a block measures, and waits that end on what the page does rather than on a
 * clock. Every one reads the page as it is drawn; none changes it.
 */
import { expect, type Locator, type Page } from "@playwright/test";

/** The first visible match of a test id: phone and desktop layouts can both be in the page, one of them hidden. */
export const visible = (page: Page, testId: string) => page.getByTestId(testId).locator("visible=true").first();

/** The first visible match of any locator. */
export const firstVisible = (l: Locator) => l.locator("visible=true").first();

/** How far the page scrolls sideways (0 when it fits). */
export const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * The number of lines a block of text takes. Boxes whose tops are within 4 px share a line: an inline box and the text
 * inside it can start a pixel apart (WebKit).
 */
export const lines = (l: Locator) =>
  l.evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    const tops = [...r.getClientRects()].filter((c) => c.width > 0).map((c) => c.top);
    return tops.filter((t, i) => tops.slice(0, i).every((u) => Math.abs(t - u) > 4)).length;
  });

/** A drawn box, rounded to whole pixels. Throws when the element is not drawn, so a missing box fails loudly. */
export async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error(`${l} is not drawn`);
  return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) };
}

/**
 * Let the page draw `n` more frames. Whatever a click, a scroll or a resize starts (a resize observer, an intersection
 * observer, the state change it sets off) has run by the second frame; the default leaves one frame to spare.
 */
export const nextFrames = (page: Page, n = 3) =>
  page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        let left = n;
        const tick = () => (--left <= 0 ? done() : requestAnimationFrame(tick));
        requestAnimationFrame(tick);
      }),
    n,
  );

/**
 * Wait until the layout holds still: the scroll position, the page's size and every element's layout box (offset
 * position and size, which transforms and opacity do not touch, so a looping pulse does not count) unchanged for three
 * frames in a row. This is the end of a reflow that script takes part in (a resize observer, a media query read by
 * React) and of a scroll still gliding (a wheel, a smooth scroll).
 */
export async function stableLayout(page: Page) {
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __layout?: { sig: string; same: number } };
      const parts = [
        window.scrollX,
        window.scrollY,
        document.documentElement.scrollWidth,
        document.documentElement.scrollHeight,
      ];
      for (const el of document.body.querySelectorAll<HTMLElement>("*"))
        parts.push(el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight);
      const sig = parts.join(",");
      if (w.__layout?.sig === sig) w.__layout.same++;
      else w.__layout = { sig, same: 0 };
      if (w.__layout.same < 3) return false;
      w.__layout = undefined;
      return true;
    },
    null,
    { polling: "raf", timeout: 10_000 },
  );
}

/** Resize the window and wait for the page to finish reflowing at the new size. */
export async function resizeTo(page: Page, width: number, height = page.viewportSize()!.height) {
  await page.setViewportSize({ width, height });
  await page.waitForFunction(([w, h]) => window.innerWidth === w && window.innerHeight === h, [width, height]);
  await stableLayout(page);
}

/** Scroll the window and wait until the scroll has landed and the page has drawn it. */
export async function scrollToY(page: Page, y: number | "end") {
  await page.evaluate((y) => window.scrollTo(0, y === "end" ? document.documentElement.scrollHeight : y), y);
  await nextFrames(page);
}

/**
 * The colour a CSS colour variable (a design token such as `--color-down`) resolves to where `l` sits, in the theme it
 * is in, written the way getComputedStyle writes colours.
 */
export const tokenColor = (l: Locator, variable: string) =>
  l.evaluate((el, variable) => {
    const probe = document.createElement("i");
    probe.style.display = "none";
    probe.style.color = `var(${variable})`;
    (el.parentElement ?? el).appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, variable);

/** Wait until a colour property of `l` is the design token's colour (a colour may still be in its transition). */
export async function expectTokenColor(l: Locator, property: "color" | "background-color", variable: string) {
  const want = await tokenColor(l, variable);
  await expect
    .poll(() => l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property), {
      message: `${property} is ${variable}`,
    })
    .toBe(want);
}

/**
 * A size or place measured against the design: within `px` (2 by default) of the designed value. Font rendering and
 * sub-pixel rounding differ a little between machines; a real change to the design moves more than that.
 */
export function expectNear(actual: number, designed: number, message: string, px = 2) {
  expect(Math.abs(actual - designed), `${message}: ${actual} px, designed ${designed} px (±${px})`).toBeLessThanOrEqual(
    px,
  );
}
