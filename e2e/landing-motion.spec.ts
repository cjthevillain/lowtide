import type { Page } from '@playwright/test';
import { expect, revealAll, settled, test } from './fixtures';
import { fixture, mockLanding, unexpected } from './landing-mock';

/**
 * The landing's motion (3 Dec 2026). What must hold whatever the timing: under reduced motion and without
 * JavaScript the page is at rest from the first frame; with motion the hero only ever drains down from the on-screen
 * value to the real one (never the real value, then a jump up, then a count down), and the scroll reveals leave
 * nothing hidden.
 */
const usd = (v: number) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IF_SOLD = usd(fixture.totals.ifSoldNowUsd.value!);
const ON_SCREEN = usd(fixture.totals.onScreenUsd.value!);
const PCT = String(Math.floor(fixture.totals.pctReal.value!));
const ARMED = '[data-rv],[data-rvg],[data-rw],[data-play="wait"],[data-play="in"]';
const SECTIONS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's11'];
const amount = (s: string) => Number(s.replace(/[^0-9.]/g, ''));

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
      const t = (v ?? '').trim();
      if (t && t !== '–' && list[list.length - 1] !== t) list.push(t);
    };
    const read = () => {
      const v = document.querySelector('[data-testid="peek-value"]');
      if (v && !v.querySelector('.sg-skel')) push(seen.peek, (v.querySelector(':scope > [aria-hidden="true"]') ?? v).textContent);
      push(seen.peekPct, document.querySelector('.sg-peek .sg-gauge-n')?.textContent);
      push(seen.stepPct, document.querySelector('.sg-stepg .sg-gauge-n')?.textContent);
      if (document.querySelector('.sg-count')) seen.countUps++;
    };
    new MutationObserver(read).observe(document, { subtree: true, childList: true, characterData: true });
  });
}
const seenOf = (page: Page) => page.evaluate(() => (window as unknown as { __seen: Seen }).__seen);

/** Visible elements in the viewport drawn fainter than at rest, or still moving. */
const unsettled = (page: Page) =>
  page.evaluate(() => {
    const faint: string[] = [];
    for (const el of document.querySelectorAll('.sg *')) {
      // Decor, screen-reader text, closed answers and SVG parts (the logo's water clip) are not reading content.
      if (!(el instanceof HTMLElement) || el.closest('[aria-hidden="true"], [hidden], .sg-sr, .sg-qa:not(.is-open) .sg-qa-a')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > window.innerHeight) continue;
      const cs = getComputedStyle(el);
      // A revealed element keeps a still translate (0 0); anything else is still on its way.
      const moved = !['none', '0px', '0px 0px'].includes(cs.translate);
      if (Number(cs.opacity) < 0.99 || cs.visibility === 'hidden' || moved || cs.clipPath !== 'none') faint.push(`${el.tagName.toLowerCase()}.${el.className}`);
    }
    const moving = document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? 'transition');
    return { faint: faint.slice(0, 10), moving };
  });

test.describe('landing motion', () => {
  test('reduced motion: nothing hidden at any scroll position, every number final from the first frame, instant accordion', async ({ page, errors }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await recordNumbers(page);
    await mockLanding(page);
    await page.goto('/');
    await expect(page.getByTestId('peek-value')).toHaveText(IF_SOLD);
    await expect(page.locator('html')).not.toHaveClass(/lt-motion/);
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
    const durations = await page.locator('.sg-qa button, .sg-qa-a, .sg-qa-in > p').evaluateAll((els) => els.flatMap((e) => getComputedStyle(e).transitionDuration.split(', ').map(parseFloat)));
    expect(Math.max(...durations)).toBeLessThanOrEqual(0.001);
    expect(unexpected(errors)).toEqual([]);
  });

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });
    test('the page reads at rest: no motion class, every section and number shown', async ({ page }) => {
      await page.goto('/');
      await expect(page.locator('html')).not.toHaveClass(/lt-motion/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('What’s your wallet really worth?');
      for (const id of SECTIONS) await expect(page.getByTestId(id), id).toBeVisible();
      await expect(page.locator(ARMED)).toHaveCount(0);
      await expect(page.getByTestId('s2')).toContainText('$6,580');
      await expect(page.getByTestId('s5')).toContainText('$95.84');
      await expect(page.getByTestId('s6')).toContainText('1,251');
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 400) {
        await page.evaluate((y) => window.scrollTo(0, y), y);
        expect((await unsettled(page)).faint, `at ${y}px`).toEqual([]);
      }
    });
  });

  test('with motion the hero drains down from the on-screen value to the real one, never the other way round', async ({ page, errors }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await recordNumbers(page);
    await mockLanding(page);
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/lt-motion/);
    // The count is drawn aside from the real value while it drains; at the end only the real value is left.
    await expect(page.getByTestId('peek-value')).toHaveText(IF_SOLD);
    const { peek, peekPct } = await seenOf(page);
    // Either it drained (hydration in time) or it rested at once (too late to drain): never the end value first.
    if (peek.length > 1) {
      expect(peek[0]).toBe(ON_SCREEN);
      expect(peekPct[0]).toBe('100');
    }
    expect(peek[peek.length - 1]).toBe(IF_SOLD);
    expect(peek.indexOf(IF_SOLD)).toBe(peek.length - 1);
    const values = peek.map(amount);
    expect(values, 'never counts up').toEqual([...values].sort((a, b) => b - a));
    expect(peekPct[peekPct.length - 1]).toBe(PCT);
    expect(unexpected(errors)).toEqual([]);
  });

  test('with motion, a snapshot that comes too late for the drain shows the real value at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await recordNumbers(page);
    await mockLanding(page);
    // Held back for 1.5 s (registered last, so it runs first, then hands over to the mock).
    await page.route(
      (u) => u.pathname === '/api/wallet/example-basket',
      async (r) => {
        await new Promise((done) => setTimeout(done, 1500));
        await r.fallback();
      },
    );
    await page.goto('/');
    await expect(page.getByTestId('peek-value')).toHaveText(IF_SOLD);
    await settled(page);
    const { peek, peekPct } = await seenOf(page);
    expect(peek).toEqual([IF_SOLD]);
    expect(peekPct).toEqual([PCT]);
  });

  test('with motion, the page is at rest until the first scroll, what is on screen then never waits, and every reveal comes in once and stays', async ({ page, errors }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await mockLanding(page);
    await page.goto('/');
    await expect(page.getByTestId('peek-value')).toHaveText(IF_SOLD);
    await settled(page);
    // Nothing waits before the visitor scrolls: an audit or a reader that does not scroll sees the page at rest.
    await expect(page.locator(ARMED)).toHaveCount(0);
    await expect(page.locator('.sg-count')).toHaveCount(0);
    expect((await unsettled(page)).faint).toEqual([]);
    // The first scroll arms what is still below the fold, and only that.
    await page.mouse.move(100, 100);
    await page.mouse.wheel(0, 60);
    await expect(page.locator('[data-rvg="wait"]').first()).toBeAttached();
    const onScreen = await page.evaluate(() =>
      [...document.querySelectorAll('[data-rv="wait"],[data-rvg="wait"],[data-rw="wait"],[data-play="wait"]')].filter((e) => e.getBoundingClientRect().top < window.innerHeight).length,
    );
    expect(onScreen).toBe(0);
    await revealAll(page);
    await settled(page);
    expect(await page.locator('[data-rv="in"],[data-rvg="in"]').count()).toBeGreaterThan(10);
    await expect(page.getByTestId('s2')).toContainText('$6,580');
    await expect(page.getByTestId('s5')).toContainText('$95.84');
    await expect(page.getByTestId('s6')).toContainText('1,251');
    await expect(page.locator('.sg-count')).toHaveCount(0);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const step = await page.evaluate(() => Math.round(window.innerHeight / 2));
    for (let y = 0; y < height; y += step) {
      await page.evaluate((y) => window.scrollTo(0, y), y);
      const { faint, moving } = await unsettled(page);
      expect(faint, `at ${y}px`).toEqual([]);
      // Only the hero aurora drifts (paused off screen) and the S3 "Checking" ring turns.
      expect(moving.filter((n) => n !== 'sg-drift' && n !== 'sg-spin'), `at ${y}px`).toEqual([]);
    }
    expect(unexpected(errors)).toEqual([]);
  });
});
