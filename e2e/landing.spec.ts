import type { Page, Route } from '@playwright/test';
import { CROSS_CHECK_PROBE_USD, CROSS_CHECK_RULE_TEXT, CURVE_POINTS_TARGET, DEAD_RESERVE_USD, DUST_LINE_USD } from '../src/contracts/rules';
import { TEST_WALLET, expect, expectNoSeriousA11y, test } from './fixtures';
import { PENDING_ROWS, fixture, mockLanding, unexpected } from './landing-mock';
import { MEDIA_VERSION } from '../src/lib/media';

const LABEL = fixture.example!.label;
const isPoll = (u: URL) => u.pathname === '/api/wallet/example-basket' && u.searchParams.has('snapshot');

test.describe('landing', () => {
  test('hero: headline, proof pill, credit; the paste box checks the address before it goes', async ({ page, errors }) => {
    await mockLanding(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/The tide goes out\.\s*See what’s really there\./);
    await expect(page.getByRole('link', { name: /40 real wallets.*26\.5% real/ })).toBeVisible();
    const credit = page.getByTestId('attribution').locator('visible=true').first();
    await expect(credit).toContainText('Powered by CoinGecko API');
    await expect(credit.getByRole('link', { name: 'CoinGecko API' })).toHaveAttribute('href', 'https://www.coingecko.com/en/api');

    const form = page.getByRole('search', { name: 'Check a wallet' }).first();
    const button = form.getByRole('button', { name: 'See my real value' });
    const alert = page.locator('#lt-addr-hero-err');
    await expect(alert).toHaveAttribute('role', 'alert');
    await button.click();
    await expect(alert).toHaveText('Paste a Solana address first.');
    await expect(form.getByLabel('Solana address')).toHaveAttribute('aria-invalid', 'true');
    await form.getByLabel('Solana address').fill('not an address');
    await button.click();
    await expect(alert).toContainText('That is not a Solana address');
    await form.getByLabel('Solana address').fill(`  ${TEST_WALLET} `);
    await button.click();
    await expect(page).toHaveURL(new RegExp(`/w/${TEST_WALLET}$`));
    expect(unexpected(errors).filter((e) => !e.includes('/w/'))).toEqual([]);
  });

  test('live numbers come from the one snapshot, with its label, time and credit', async ({ page, errors }) => {
    await mockLanding(page, 'ready');
    await page.goto('/');
    const caption = page.getByTestId('ticker-caption');
    await expect(caption).toContainText(LABEL);
    await expect(caption).toContainText(/quoted \d\d:\d\d to \d\d:\d\d UTC/);
    await expect(caption).toContainText('Powered by CoinGecko API');
    await expect(page.getByRole('region', { name: 'Live quotes on the example basket' })).toContainText(fixture.holdings[0]!.token.symbol);
    // There is no recorded round trip: the check answers 503 in tests, and its tile says so instead of a number.
    await expect(page.getByRole('article').filter({ hasText: 'Check before you buy' })).toContainText('Jupiter is not answering right now.');
    await expect(page.getByText('Example alert')).toBeVisible();
    expect(unexpected(errors)).toEqual([]);
  });

  test('a partial snapshot shows what is in, says Checking, and polls the same snapshot until it is complete', async ({ page, errors }) => {
    const { asked } = await mockLanding(page, 'partial');
    await page.goto('/');
    const caption = page.getByTestId('ticker-caption');
    const total = fixture.progress.rowsToQuote;
    // The first answer is partial; the poll after pollAfterMs completes it. Either may be on screen first.
    await expect(caption).toContainText(/quoted \d\d:\d\d to \d\d:\d\d UTC/);
    expect(asked[0]).toBe('/api/wallet/example-basket');
    expect(asked).toContain(`/api/wallet/example-basket?snapshot=${fixture.snapshotId}`);
    await expect(caption).not.toContainText('still checking');
    await expect(page.locator('#the-app')).not.toContainText('Checking');
    await expect(page.getByRole('region', { name: 'Live quotes on the example basket' })).not.toContainText('Checking');
    expect(total).toBeGreaterThan(PENDING_ROWS);
    expect(unexpected(errors)).toEqual([]);
  });

  test('while quotes are on their way, the rows say Checking and the caption counts them', async ({ page }) => {
    await mockLanding(page, 'partial');
    // Hold the polls open (no answer yet) until the test lets them through to the mock, which completes the snapshot.
    const held: Route[] = [];
    await page.route(isPoll, (r) => void held.push(r));
    await page.goto('/');
    const total = fixture.progress.rowsToQuote;
    await expect(page.getByTestId('ticker-caption')).toContainText(`${total - PENDING_ROWS} of ${total} quotes in, still checking`);
    await expect(page.getByRole('region', { name: 'Live quotes on the example basket' })).toContainText('Checking');
    await expect(page.locator('#the-app .lt-sr')).toContainText('still checking');
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await page.unroute(isPoll);
    for (const r of held) await r.fallback();
    await expect(page.getByTestId('ticker-caption')).toContainText(/quoted \d\d:\d\d to \d\d:\d\d UTC/);
    await expect(page.getByRole('region', { name: 'Live quotes on the example basket' })).not.toContainText('Checking');
  });

  test('when a source is down, the page names it and offers a retry, never a made-up number', async ({ page, errors }) => {
    const { set } = await mockLanding(page, 'down');
    await page.goto('/');
    const strip = page.getByRole('region', { name: 'Live quotes on the example basket' });
    await expect(strip).toContainText('CoinGecko API is not answering right now. Try again in a minute.');
    await expect(page.locator('#the-app')).toContainText('CoinGecko API is not answering right now.');
    await expect(page.getByRole('article').filter({ hasText: 'Check before you buy' })).toContainText('CoinGecko API is not answering right now.');
    set('ready');
    await strip.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('ticker-caption')).toContainText(LABEL);
    expect(unexpected(errors)).toEqual([]);
  });

  test('when this connection is over the limit, the page says when to try again', async ({ page, errors }) => {
    await mockLanding(page, 'busy');
    await page.goto('/');
    const strip = page.getByRole('region', { name: 'Live quotes on the example basket' });
    await expect(strip).toContainText('Too many checks from this connection. Try again in 8 seconds.');
    await expect(strip.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(unexpected(errors)).toEqual([]);
  });

  test('offline, the page says so, and loads the live example by itself when the connection is back', async ({ page, context, errors }) => {
    const { set } = await mockLanding(page, 'down');
    await page.goto('/');
    const strip = page.getByRole('region', { name: 'Live quotes on the example basket' });
    await expect(strip.getByRole('button', { name: 'Try again' })).toBeVisible();
    await context.setOffline(true);
    await strip.getByRole('button', { name: 'Try again' }).click();
    await expect(strip).toContainText('You are offline. Live quotes load again when you reconnect.');
    await expect(strip.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    set('ready');
    await context.setOffline(false);
    await expect(page.getByTestId('ticker-caption')).toContainText(LABEL);
    expect(unexpected(errors)).toEqual([]);
  });

  test('research figures carry their source and date', async ({ page }) => {
    await mockLanding(page);
    await page.goto('/');
    const research = page.locator('#research');
    await expect(research.getByRole('heading', { level: 2 })).toHaveText('In 40 real wallets, two thirds of the value wasn’t there.');
    await expect(research).toContainText('Research, 2 Dec 2026, 40 real wallets');
    await expect(research).toContainText('$9,901');
    await expect(research).toContainText('$3,321');
  });

  test('no serious a11y issues (reduced motion), and no motion layer under reduced motion', async ({ page, errors }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockLanding(page);
    const asked: string[] = [];
    page.on('request', (r) => asked.push(new URL(r.url()).pathname));
    await page.goto('/');
    await expect(page.getByTestId('ticker-caption')).toContainText(LABEL);
    await page.waitForTimeout(1500);
    // The shore poster stays; the loop never loads (no source, no bytes) and its element is not shown.
    await expect(page.locator('.lt-scene img')).toBeVisible();
    expect(asked.filter((p) => /\.(webm|mp4)$/.test(p))).toEqual([]);
    await expect(page.locator('.lt-hero video source')).toHaveCount(0);
    await expect(page.locator('.lt-hero video')).toBeHidden();
    await expectNoSeriousA11y(page);
    expect(unexpected(errors)).toEqual([]);
  });

  test('the hero poster is in the first HTML, high priority, with matching preloads', async ({ request }) => {
    const html = await (await request.get('/')).text();
    expect(html).toMatch(/<link[^>]+rel="preload"[^>]+as="image"[^>]+shore-desk-poster\.avif[^>]+media="\(min-width: 701px\)"/);
    expect(html).toMatch(/<link[^>]+rel="preload"[^>]+as="image"[^>]+shore-phone-poster\.avif[^>]+media="\(max-width: 700px\)"/);
    expect(html).toMatch(/<img[^>]+shore-desk-poster\.jpg[^>]+fetchPriority="high"/i);
    expect(html).toMatch(/<source[^>]+media="\(max-width: 700px\)"[^>]+type="image\/avif"[^>]+shore-phone-poster\.avif/);
    // The loop asks for nothing before the page has loaded: no source in the HTML, preload none.
    expect(html).toMatch(/<video[^>]+preload="none"/);
    expect(html).not.toMatch(/\.(webm|mp4)\b/);
    // The old still and its preloads are not on this hero.
    expect(html).not.toContain('hero-tide-');
    expect(html).not.toContain(fixture.snapshotId);
    expect(html).toContain('property="og:image"');
  });
});

test.describe('landing hero (shore loop)', () => {
  /** Record CSP violations from the very start of the document. */
  const watchCsp = (page: Page) =>
    page.addInitScript(() => {
      const list: string[] = [];
      (window as unknown as { __csp: string[] }).__csp = list;
      document.addEventListener('securitypolicyviolation', (e) => list.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
  const video = (page: Page) => page.locator('.lt-hero video');
  const state = (page: Page) =>
    video(page).evaluate((v: HTMLVideoElement) => ({ t: v.currentTime, paused: v.paused, on: v.classList.contains('is-on') }));

  test('the poster paints first; after load the loop gets AV1 then H.264 and plays over it; no horizon, glow or sweep', async ({ page, errors }) => {
    const cut = test.info().project.name === 'mobile' ? 'phone' : 'desk';
    await mockLanding(page);
    await watchCsp(page);
    const asked: string[] = [];
    const askedAt: number[] = [];
    const media: { status: number; range: string; ranges: string }[] = [];
    page.on('request', (r) => {
      const p = new URL(r.url()).pathname;
      if (!p.startsWith('/landing/shore-') && !p.startsWith('/media/')) return;
      asked.push(p);
      askedAt.push(Date.now());
    });
    page.on('response', (r) => {
      if (new URL(r.url()).pathname.startsWith('/media/'))
        media.push({ status: r.status(), range: r.headers()['content-range'] ?? '', ranges: r.headers()['accept-ranges'] ?? '' });
    });
    await page.goto('/');

    // The poster for this screen, at once.
    const poster = page.locator('.lt-scene img');
    await expect(poster).toBeVisible();
    await expect.poll(() => poster.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
    const posterUrl = new URL(await poster.evaluate((i: HTMLImageElement) => i.currentSrc));
    expect(posterUrl.pathname + posterUrl.search).toBe(`/landing/shore-${cut}-poster.avif?v=${MEDIA_VERSION}`);
    expect(await poster.getAttribute('fetchpriority')).toBe('high');

    // This hero has no horizon line, glow or light sweep.
    await expect(page.locator('.lt-hero .lt-horizon, .lt-hero .lt-glow, .lt-hero .lt-sweep')).toHaveCount(0);

    // A muted, inline, looping, silent-to-assistive-tech video, with no controls and no picture-in-picture.
    const v = video(page);
    for (const a of ['muted', 'playsinline', 'loop', 'disablepictureinpicture']) await expect(v).toHaveAttribute(a, '');
    await expect(v).toHaveAttribute('aria-hidden', 'true');
    await expect(v).not.toHaveAttribute('controls');

    // After load and idle: AV1 WebM first, H.264 MP4 next, for this screen's cut, from /media/. It plays and fades in.
    await expect(v.locator('source')).toHaveCount(2, { timeout: 15_000 });
    expect(await v.locator('source').evaluateAll((els) => els.map((e) => [e.getAttribute('src'), e.getAttribute('type')]))).toEqual([
      [`/media/shore-${cut}.webm?v=${MEDIA_VERSION}`, 'video/webm; codecs="av01.0.08M.08"'],
      [`/media/shore-${cut}.mp4?v=${MEDIA_VERSION}`, 'video/mp4; codecs="avc1.640028"'],
    ]);
    await expect(v).toHaveClass(/\bis-on\b/, { timeout: 20_000 });
    const t0 = (await state(page)).t;
    await expect.poll(async () => (await state(page)).t, { timeout: 10_000 }).toBeGreaterThan(t0);
    expect(new URL(await v.evaluate((el: HTMLVideoElement) => el.currentSrc)).pathname).toMatch(new RegExp(`^/media/shore-${cut}\\.(webm|mp4)$`));

    // The server answers byte ranges (Safari plays video only then): the browser's media request got a 206 with a
    // Content-Range, and the browser can seek anywhere in the loop.
    expect(media.some((m) => m.status === 206 && /^bytes \d+-\d+\/\d+$/.test(m.range) && m.ranges === 'bytes'), JSON.stringify(media)).toBe(true);
    await expect
      .poll(() => v.evaluate((el: HTMLVideoElement) => (el.seekable.length ? el.seekable.end(el.seekable.length - 1) : 0)))
      .toBeGreaterThan(20);

    // The poster was asked for before any video byte, and the video only after the page had loaded. (This project
    // emulates a phone on a desktop-sized screen, so its preload scanner may also fetch the desk poster.)
    const firstVideo = asked.findIndex((p) => p.startsWith('/media/'));
    expect(firstVideo).toBeGreaterThan(0);
    expect(asked.indexOf(`/landing/shore-${cut}-poster.avif`)).toBeGreaterThanOrEqual(0);
    expect(asked.indexOf(`/landing/shore-${cut}-poster.avif`)).toBeLessThan(firstVideo);
    const { loadedAt } = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      return { loadedAt: performance.timeOrigin + nav.loadEventEnd };
    });
    expect(askedAt[firstVideo]!).toBeGreaterThanOrEqual(Math.floor(loadedAt));

    // The policy lets it play: no CSP violation, no page error.
    expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
    expect(unexpected(errors)).toEqual([]);
  });

  test('the loop pauses off screen and in a hidden tab, and plays again when back', async ({ page }) => {
    await mockLanding(page);
    await page.goto('/');
    await expect(video(page)).toHaveClass(/\bis-on\b/, { timeout: 20_000 });

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => (await state(page)).paused).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(async () => (await state(page)).paused).toBe(false);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await state(page)).paused).toBe(true);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(async () => (await state(page)).paused).toBe(false);
  });

  test('with Save-Data on, the poster stays and no video byte loads', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'connection', { configurable: true, get: () => ({ saveData: true }) }));
    await mockLanding(page);
    const asked: string[] = [];
    page.on('request', (r) => asked.push(new URL(r.url()).pathname));
    await page.goto('/');
    await expect(page.locator('.lt-scene img')).toBeVisible();
    await page.waitForLoadState('load');
    await page.waitForTimeout(3000);
    expect(asked.filter((p) => /\.(webm|mp4)$/.test(p))).toEqual([]);
    await expect(video(page).locator('source')).toHaveCount(0);
    await expect(video(page)).not.toHaveClass(/\bis-on\b/);
  });
});

test.describe('how we calculate', () => {
  test('prints the rule numbers from the contracts', async ({ page }) => {
    await page.goto('/how');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How we calculate');
    await expect(page.getByText('A full sale keeps 95% or more of the screen price.')).toBeVisible();
    await expect(page.getByText(CROSS_CHECK_RULE_TEXT)).toBeVisible();
    await expect(page.getByText(/lower one/)).toHaveCount(0);
    await expect(page.getByText(`${CURVE_POINTS_TARGET} sell quotes, from $${CROSS_CHECK_PROBE_USD} to the whole amount`, { exact: false })).toBeVisible();
    await expect(page.getByText(/refresh every 60 seconds/)).toBeVisible();
    await expect(page.getByText(/These are targets, not promises/)).toBeVisible();
    await expect(page.getByText(`Tokens worth under $${DUST_LINE_USD} on screen are not quoted.`, { exact: false })).toBeVisible();
    await expect(page.getByText(`its biggest pool holds under $${DEAD_RESERVE_USD}`, { exact: false })).toBeVisible();
  });
});

test.describe('share', () => {
  test('a shared result shows one percentage and links its card', async ({ page, request, errors }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/s/72');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('My wallet is 72% real.');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/api\/og\/share\/72$/);
    await expectNoSeriousA11y(page);
    expect(errors).toEqual([]);
    const card = await request.get('/api/og/share/72');
    expect(card.status()).toBe(200);
    expect(card.headers()['content-type']).toBe('image/png');
    expect((await request.get('/api/og/share/101')).status()).toBe(404);
    expect((await request.get('/api/og/share/7x')).status()).toBe(404);
    const site = await request.get('/api/og/site');
    expect(site.headers()['content-type']).toBe('image/png');
  });

  test('a shared example basket says so, and "≈100" keeps its mark; nothing else rides along', async ({ page, request }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/s/33?example=1&address=x');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This example basket is 33% real.');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', /\/api\/og\/share\/33\?example=1$/);
    await page.goto('/s/100?about=1');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('My wallet is ≈100% real.');
    await page.goto('/s/72?about=1');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('My wallet is 72% real.');
    for (const url of ['/api/og/share/33?example=1', '/api/og/share/100?about=1']) {
      const card = await request.get(url);
      expect(card.status()).toBe(200);
      expect(card.headers()['content-type']).toBe('image/png');
    }
  });

  test('a share link with anything but 0 to 100 goes to the landing page', async ({ page }) => {
    await mockLanding(page);
    await page.goto('/s/9901');
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe('install', () => {
  test('manifest, icons, service worker and offline page are served', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.status()).toBe(200);
    const m = await res.json();
    expect(m).toMatchObject({ name: 'Lowtide', start_url: '/w', scope: '/', display: 'standalone' });
    for (const icon of m.icons as { src: string; purpose: string }[]) expect((await request.get(icon.src)).status()).toBe(200);
    expect((m.icons as { purpose: string }[]).some((i) => i.purpose === 'maskable')).toBe(true);
    expect((await request.get('/brand/apple-touch-icon.png')).status()).toBe(200);
    expect((await request.get('/favicon.ico')).status()).toBe(200);
    const sw = await request.get('/sw.js');
    expect(sw.status()).toBe(200);
    expect(await sw.text()).toContain('/api/');
    expect((await request.get('/offline.html')).status()).toBe(200);
  });
});
