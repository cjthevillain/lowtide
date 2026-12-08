/**
 * Watching the counted numbers frame by frame: every animation frame, the page notes the digits each visible hero
 * value and % real gauge draws (the moving digits, not the screen-reader text), with the part of the page it sits in
 * (the wallet's summary, the token hero, the Watch card), so a test can say a number never showed anything but its
 * value (no count-up again on a resize or when a page is shown again).
 */
import type { Page } from "@playwright/test";

export type Frames = { hero: string[]; gauge: string[] };
export type Scope = "summary" | "token-hero" | "watch-card" | "round-trip";

/** Start noting the drawn digits on every frame, from the first frame of every page load. */
export async function watchCountedNumbers(page: Page) {
  await page.addInitScript(() => {
    type Seen = { scope: string; text: string };
    const w = window as unknown as { __frames: { hero: Seen[]; gauge: Seen[] } };
    w.__frames = { hero: [], gauge: [] };
    const seen = (sel: string): Seen[] =>
      [...document.querySelectorAll<HTMLElement>(sel)]
        .filter((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
        .map((el) => ({
          scope:
            el
              .closest(
                '[data-testid="summary"],[data-testid="token-hero"],[data-testid="watch-card"],[data-testid="round-trip"]',
              )
              ?.getAttribute("data-testid") ?? "",
          text: el.textContent ?? "",
        }));
    const tick = () => {
      w.__frames.hero.push(...seen('[data-testid="hero-value"] > [aria-hidden]'));
      w.__frames.gauge.push(...seen('[role="img"][aria-label*="real"] > span[aria-hidden]'));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

/** The distinct digits drawn since the last call, in one part of the page (or all of it), and start over. */
export async function framesSince(page: Page, scope?: Scope): Promise<Frames> {
  return page.evaluate((scope) => {
    type Seen = { scope: string; text: string };
    const w = window as unknown as { __frames: { hero: Seen[]; gauge: Seen[] } };
    const pick = (l: Seen[]) => [...new Set(l.filter((s) => !scope || s.scope === scope).map((s) => s.text))];
    const out = { hero: pick(w.__frames.hero), gauge: pick(w.__frames.gauge) };
    w.__frames.hero.length = 0;
    w.__frames.gauge.length = 0;
    return out;
  }, scope);
}

/** A width on the other side of the 1024 px line, where the layout swaps (sidebar and panel, or tab bar and page). */
export const acrossDesktopLine = (width: number) => (width >= 1024 ? 1000 : 1100);
