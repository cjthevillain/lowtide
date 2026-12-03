/**
 * TEST DATA for the landing's live numbers. The landing reads one snapshot (/api/wallet/example-basket, polled with
 * ?snapshot= while it is partial) and one round-trip check (/api/check). In tests the snapshot is served from
 * fixtures/example-basket.json, a recording of real quotes kept for tests only (the production build is checked to
 * contain none of it). There is no recorded round trip, so tests answer the check the way the offline CI server
 * does (503, source not answering) and assert the page says so.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { WalletReport as WalletReportSchema, type Holding, type WalletReport } from '../src/contracts';

export const FIXTURE_PATH = path.join(process.cwd(), 'fixtures/example-basket.json');
export const fixture = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as WalletReport;

/** How many rows the partial snapshot leaves on their way. */
export const PENDING_ROWS = 2;

/**
 * The fixture as a partial report, built the way the engine builds one: the last rows still waiting for their quote
 * ("Checking", out of the totals), the totals over the rows quoted so far, and `progress` asking to poll. Checked
 * against the contract, so the test data can never drift from what the server may send.
 */
export function partialFixture(): WalletReport {
  const r = structuredClone(fixture);
  const waiting = r.holdings.slice(-PENDING_ROWS);
  for (const h of waiting) {
    Object.assign(h, {
      sellNowUsd: { value: null, reason: 'pending', source: 'jupiter' },
      pctReal: { value: null, reason: 'pending' },
      quote: { kind: 'not_quoted', reason: 'pending' },
      crossCheck: { kind: 'not_checked', reason: 'pending' },
      status: 'checking',
      exitDoor: { kind: 'unknown', reason: 'pending' },
      feesInQuote: null,
      inTotals: false,
      notInTotalsReason: 'not_quoted',
    } satisfies Partial<Holding>);
  }
  const inT = r.holdings.filter((h) => h.inTotals);
  const sum = (xs: (number | null)[]) => xs.reduce<number>((s, x) => s + (x ?? 0), 0);
  const screen = sum(inT.map((h) => h.onScreenUsd.value));
  const sell = sum(inT.map((h) => h.sellNowUsd.value));
  const noBuyers = sum(inT.filter((h) => h.quote.kind === 'no_route').map((h) => h.onScreenUsd.value));
  const t = r.totals;
  t.onScreenUsd = { ...t.onScreenUsd, value: screen } as typeof t.onScreenUsd;
  t.ifSoldNowUsd = { ...t.ifSoldNowUsd, value: sell } as typeof t.ifSoldNowUsd;
  const pct = (sell / screen) * 100;
  t.pctReal = { ...t.pctReal, value: Math.min(100, pct), raw: pct, priceLag: pct > 100 } as typeof t.pctReal;
  t.gap.totalUsd = { ...t.gap.totalUsd, value: screen - sell } as typeof t.gap.totalUsd;
  t.gap.noBuyersUsd = { ...t.gap.noBuyersUsd, value: noBuyers } as typeof t.gap.noBuyersUsd;
  t.gap.priceSlipsUsd = { ...t.gap.priceSlipsUsd, value: screen - sell - noBuyers } as typeof t.gap.priceSlipsUsd;
  t.fees.poolFeeLegs = inT.reduce(
    (a, h) => ({ withFee: a.withFee + (h.feesInQuote?.poolLegs.withFee ?? 0), total: a.total + (h.feesInQuote?.poolLegs.total ?? 0) }),
    { withFee: 0, total: 0 },
  );
  t.counts.inTotals = inT.length;
  t.counts.notInTotals = r.holdings.length - inT.length;
  for (const k of Object.keys(t.counts.byStatus) as (keyof typeof t.counts.byStatus)[]) t.counts.byStatus[k] = r.holdings.filter((h) => h.status === k).length;
  r.progress = { complete: false, rowsDone: r.progress.rowsToQuote - PENDING_ROWS, rowsToQuote: r.progress.rowsToQuote, pollAfterMs: 300 };
  const ok = WalletReportSchema.safeParse(r);
  if (!ok.success) throw new Error(`partial test snapshot breaks the contract: ${ok.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return r;
}

const json = (status: number, body: unknown) => ({ status, contentType: 'application/json', headers: { 'cache-control': 'no-store' }, body: JSON.stringify(body) });

/** The offline CI server's answer for a data route: a source is not answering. */
const down = (source: 'coingecko' | 'jupiter') => ({ error: { code: 'upstream_unavailable', message: 'A data source is not answering right now.', source, retryAfterSec: null } });
/** The per-visitor limit's answer. */
export const BUSY = { error: { code: 'rate_limited', message: 'Too many requests from this connection. Try again in a few seconds.', retryAfterSec: 8 } };

export type SnapshotMode = 'ready' | 'partial' | 'busy' | 'down';

/**
 * `ready`: the snapshot comes from the fixture. `partial`: the first answer is partial, polls (?snapshot=) get the
 * complete fixture. `busy`: 429. `down`: 503 (CoinGecko not answering). The check is always 503 (Jupiter).
 * Returns the paths the page asked for (to assert the polling) and a switch for the next answers.
 */
export async function mockLanding(page: Page, mode: SnapshotMode = 'ready') {
  const asked: string[] = [];
  let now = mode;
  await page.route((u) => u.pathname === '/api/wallet/example-basket', (r) => {
    const url = new URL(r.request().url());
    asked.push(url.pathname + url.search);
    if (now === 'busy') return r.fulfill(json(429, BUSY));
    if (now === 'down') return r.fulfill(json(503, down('coingecko')));
    if (now === 'partial' && !url.searchParams.has('snapshot')) return r.fulfill(json(200, partialFixture()));
    return r.fulfill({ status: 200, contentType: 'application/json', path: FIXTURE_PATH });
  });
  await page.route((u) => u.pathname === '/api/check', (r) => r.fulfill(json(503, down('jupiter'))));
  return { asked, set: (m: SnapshotMode) => void (now = m) };
}

/** Console errors the mocked 429 and 503 answers (and an offline test) cause by design; anything else still fails the test. */
export const unexpected = (errors: string[]) =>
  errors.filter((e) => !/Failed to load resource: (the server responded with a status of (429|503)|net::ERR_INTERNET_DISCONNECTED)/.test(e));

/**
 * Waits for the landing's load intro (motion spec 1, about 2.6 s: headline blur, copy rising, address box fading in)
 * to finish, so an accessibility check reads the page at rest rather than a frame mid-fade. Endless motion (water,
 * marquee, sweep) and scroll-linked motion never finish, so only finite, time-based animations are awaited.
 */
export async function settleIntro(page: Page) {
  await page.evaluate(async () => {
    const intro = document
      .getAnimations()
      .filter((a) => a.timeline === document.timeline && Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity));
    await Promise.all(intro.map((a) => a.finished.catch(() => undefined)));
  });
}
