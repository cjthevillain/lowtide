import { test as base, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import axe from "axe-core";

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
    await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) =>
      route.request().resourceType() === "image"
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
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await provide(page);
  },
});
export { expect };

/**
 * Wait until every animation that ends has ended (the landing's load sequence, the wallet report's tide going out), so
 * checks see the page at rest. The page must stay at rest for 250 ms: right after the data lands, the next fade or
 * the tide may not have started yet.
 */
export async function settled(page: Page) {
  await page.waitForFunction(
    () => {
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
      return performance.now() - w.__restSince >= 250;
    },
    null,
    { timeout: 10_000 },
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
    const frame = () => new Promise((r) => setTimeout(r, 60));
    for (let y = 0; y <= document.documentElement.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await frame();
    }
    // The last ones in reveal by the safety net (on screen for 400 ms, 1 s for the S3 mini UIs).
    for (let i = 0; i < 40 && document.querySelector(armed); i++) await frame();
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

/**
 * For each element that matches `selector`, how many nodes in its part of Chromium's accessibility tree a screen reader
 * can read with exactly this accessible name (0 when the element is not shown). Playwright's aria snapshot leaves out
 * everything inside <noscript>, even on a page without JavaScript where the browser draws and exposes it; this asks the
 * browser's own tree instead.
 */
export async function readOut(page: Page, selector: string, name: string): Promise<number[]> {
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
