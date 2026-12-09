import { test as base, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import axe from "axe-core";
import { answerMintLookup, isMintLookup } from "./support/mint-lookup";

/** A generated 32-byte key (all bytes 7), not anybody's wallet (src/contracts/test-wallet.json). */
export { TEST_WALLET } from "../src/contracts/test-factory";
export const JUP_MINT = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";

// 1x1 transparent PNG, served for every third-party image so tests never touch the network.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

/** Page fixture: blocks all non-local requests (images get a stub) and collects console errors. */
export const test = base.extend<{ errors: string[]; page: Page }>({
  // eslint-disable-next-line no-empty-pattern
  errors: async ({}, provide) => provide([]),
  page: async ({ page, errors }, provide) => {
    // On the context, not the page: a test that clears its own mocks with page.unrouteAll() keeps this block, so a
    // token logo never goes out to the real network (where a network blip once failed a test).
    // The mint lookup a wallet field makes (support/mint-lookup.ts) is answered "nothing there", so the field opens the
    // wallet page as before; a test that types a token address answers it itself (mockMintLookup).
    await page
      .context()
      .route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) =>
        isMintLookup(route)
          ? answerMintLookup(route, () => null)
          : route.request().resourceType() === "image"
            ? route.fulfill({ status: 200, contentType: "image/png", body: PNG })
            : route.abort(),
      );
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      // The browser logs every non-2xx fetch. An /api/ answer with an error envelope (501 not built yet, 429, 503...)
      // is a handled state the page shows, so that log line is not a page error.
      if (
        m.text().startsWith("Failed to load resource") &&
        /^\/api\//.test(new URL(m.location().url || "about:blank", "http://x").pathname)
      )
        return;
      errors.push(`console: ${m.text()}`);
    });
    // WebKit fails the module loads a page still has in flight when the test opens the next page, and reports that as
    // an error of the page being left. That one error, from the next page's request until that page has been read
    // (no module of its own loads before then), is not counted.
    let leaving = false;
    page.on("request", (r) => {
      if (r.isNavigationRequest() && r.frame() === page.mainFrame()) leaving = true;
    });
    page.on("domcontentloaded", () => (leaving = false));
    page.on("pageerror", (e) => {
      if (leaving && /Importing a module script failed\.$/.test(e.message)) return;
      errors.push(`pageerror: ${e.message}`);
    });
    await provide(page);
  },
});
export { expect };

/**
 * Start as a visitor who has made this theme pick before (src/lib/theme.ts): it is in storage before the page's first
 * script, on every load until the page makes a pick of its own. A first visit with no pick is dark on every device, so
 * a test about light picks "light", and one that drives the theme with the emulated device picks "auto".
 */
export async function startWithPick(page: Page, pick: "light" | "dark" | "auto") {
  await page.addInitScript((pick) => {
    try {
      if (localStorage.getItem("lowtide-theme") === null) localStorage.setItem("lowtide-theme", pick);
    } catch {
      /* a page without storage (about:blank) */
    }
  }, pick);
}

/**
 * Wait until every animation that ends has ended (the landing's load sequence, the wallet report's tide going out), so
 * checks see the page at rest. The page must stay at rest for `restMs` (250 ms by default): right after the data
 * lands, the next fade or the tide may not have started yet. A test that proves something does not happen once the
 * page is at rest passes the product's own delay for it, held with room to spare.
 * The rest is counted from this call: a rest that began before it may have been before the last action.
 */
export async function settled(page: Page, restMs = 250) {
  await page.evaluate(() => delete (window as unknown as { __restSince?: number }).__restSince);
  await page.waitForFunction(
    (restMs) => {
      const w = window as unknown as { __restSince?: number };
      const atRest =
        !document.querySelector('[data-tide="moving"]') &&
        document
          .getAnimations()
          .every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity);
      if (!atRest) {
        w.__restSince = undefined;
        return false;
      }
      w.__restSince ??= performance.now();
      return performance.now() - w.__restSince >= restMs;
    },
    restMs,
    { timeout: 10_000 + restMs },
  );
}

/**
 * The landing's scroll reveals: elements still waiting below the fold are drawn near-transparent until they scroll in.
 * Scroll through the page once so every one of them has come in (they stay in), then back to the top.
 */
export async function revealAll(page: Page) {
  const armed = '[data-rv="wait"],[data-rvg="wait"],[data-rw="wait"],[data-play="wait"]';
  if (!(await page.locator(armed).count())) return;
  await page.evaluate(async (armed) => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const waitingOnScreen = () =>
      [...document.querySelectorAll(armed)].some((el) => {
        const r = el.getBoundingClientRect();
        return el.getClientRects().length > 0 && r.bottom > 0 && r.top < window.innerHeight;
      });
    for (let y = 0; y <= document.documentElement.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await frame();
      await frame();
      // Move on once what is on screen has come in, not after a set time: on a busy machine a timed step can scroll
      // past a reveal before it has seen it, and it then waits off screen for good. The safety net brings in the
      // last ones within 400 ms on screen (1 s for the S3 mini UIs), so 3 s is ample.
      const until = performance.now() + 3000;
      while (waitingOnScreen() && performance.now() < until) await frame();
    }
    window.scrollTo(0, 0);
  }, armed);
  await expect(page.locator(armed)).toHaveCount(0);
}

const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

function expectNoSerious(violations: axe.Result[]) {
  const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    bad.map((v) => `${v.impact}: ${v.id} (${v.nodes.length}) ${v.help} -> ${v.nodes[0]?.target.join(" ")}`),
    "axe serious/critical violations",
  ).toEqual([]);
}

/** Fail on serious or critical axe violations (WCAG 2.1 A and AA), checked once the page is at rest. */
export async function expectNoSeriousA11y(page: Page) {
  await revealAll(page);
  await settled(page);
  const { violations } = await new AxeBuilder({ page: page as never }).withTags(A11Y_TAGS).analyze();
  expectNoSerious(violations);
}

/**
 * The same check on a page loaded without JavaScript (the page is at rest from the start). Such a page fires no
 * timers or events, so AxeBuilder refuses it; axe-core itself runs once this page's timers are promise callbacks
 * (swapped in by the test, after the page has loaded). axe skips what is inside <noscript>: test that content directly.
 */
export async function expectNoSeriousA11yWithoutScripts(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { setTimeout: unknown; clearTimeout: unknown };
    w.setTimeout = (run: (...args: unknown[]) => void, _ms?: number, ...args: unknown[]) => {
      void Promise.resolve().then(() => run(...args));
      return 0;
    };
    w.clearTimeout = () => {};
  });
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(
    (tags) => (window as unknown as { axe: typeof axe }).axe.run(document, { runOnly: { type: "tag", values: tags } }),
    A11Y_TAGS,
  );
  expectNoSerious(violations);
}

/** Whether the page runs in Chromium (the default projects) rather than WebKit (the opt-in mobile-webkit project). */
export const isChromium = (page: Page) => page.context().browser()?.browserType().name() === "chromium";

/** Whether readOut can ask this browser for its accessibility tree (Chromium only: it uses the DevTools protocol). */
export const hasAxTree = isChromium;

/** Scrolls by `dy` as a visitor would: the mouse wheel, or on a phone in WebKit (no wheel there) the page itself. */
export async function wheel(page: Page, dy: number) {
  if (isChromium(page)) await page.mouse.wheel(0, dy);
  else await page.evaluate((d) => window.scrollBy(0, d), dy);
}

/**
 * Lets the test read what the page copies. Playwright grants clipboard permissions in Chromium only; in WebKit the
 * page's own clipboard write is kept in the page instead. Call it again after the page loads anew.
 */
export async function catchCopies(page: Page) {
  if (isChromium(page)) await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  else
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (t: string) => void ((window as { copied?: string }).copied = t);
    });
}

/** What the page copied last (after catchCopies). */
export const copiedText = (page: Page) =>
  page.evaluate(() => (window as { copied?: string }).copied ?? navigator.clipboard.readText());

/**
 * For each element that matches `selector`, how many nodes in its part of Chromium's accessibility tree a screen reader
 * can read with exactly this accessible name (0 when the element is not shown). Playwright's aria snapshot leaves out
 * everything inside <noscript>, even on a page without JavaScript where the browser draws and exposes it; this asks the
 * browser's own tree instead.
 */
export async function readOut(page: Page, selector: string, name: string): Promise<number[]> {
  if (!hasAxTree(page)) throw new Error("readOut needs Chromium: guard the call with hasAxTree(page)");
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
    const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector });
    const counts: number[] = [];
    for (const nodeId of nodeIds) {
      const { nodes } = await cdp.send("Accessibility.queryAXTree", { nodeId, accessibleName: name });
      counts.push(nodes.filter((n) => !n.ignored).length);
    }
    return counts;
  } finally {
    await cdp.detach();
  }
}
export * from "./support/probes";
