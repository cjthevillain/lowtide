/**
 * The engine on recorded real responses (fixtures/engine/<stamp>/, see scripts/fixtures/record-engine.ts): the
 * example basket, two token pages and three round trips, replayed at the recorded clock. The numbers must be exactly
 * the ones the recorder wrote, and every payload must keep the contracts' rules.
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { RoundTripCheck, TokenDetail, WalletReport, findBlankLabels, findNonFinite, nearlyEqual } from '@/contracts';
import { GOLDEN_CHECKS, loadEngineRecording, newestEngineRecording, replayEngine, runGolden, summarise, type GoldenRun } from '../../scripts/fixtures/engine-golden';
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from './context';
import { createEngine } from './engine';
import { EXAMPLE_BASKET } from './example-basket';
import { replayFetch, type Exchange } from './transport';

const dir = newestEngineRecording();
const { manifest, exchanges, expected } = loadEngineRecording(dir);
const misses: string[] = [];
let run: GoldenRun;

beforeAll(async () => {
  run = await runGolden(replayEngine(manifest.clockMs, exchanges, (u) => misses.push(u)));
}, 30_000);

describe(`engine golden run (${path.basename(dir)})`, () => {
  it('asks only for calls that were recorded, and gives exactly the recorded numbers', () => {
    expect(misses).toEqual([]);
    expect(summarise(run)).toEqual(expected);
  });

  it('every payload passes its contract, with no NaN and no blank labels', () => {
    expect(WalletReport.safeParse(run.wallet).success).toBe(true);
    for (const t of run.tokens) expect(TokenDetail.safeParse(t).success).toBe(true);
    for (const c of run.checks) expect(RoundTripCheck.safeParse(c).success).toBe(true);
    for (const p of [run.wallet, ...run.tokens, ...run.checks]) {
      expect(findNonFinite(p)).toEqual([]);
      expect(findBlankLabels(p)).toEqual([]);
    }
  });

  it('rows sum to the totals and the breakdown sums to the gap', () => {
    const w = run.wallet;
    const inT = w.holdings.filter((h) => h.inTotals);
    const sum = (f: (h: (typeof inT)[number]) => number | null) => inT.reduce((a, h) => a + (f(h) ?? 0), 0);
    expect(nearlyEqual(sum((h) => h.onScreenUsd.value), w.totals.onScreenUsd.value!)).toBe(true);
    expect(nearlyEqual(sum((h) => h.sellNowUsd.value), w.totals.ifSoldNowUsd.value!)).toBe(true);
    const g = w.totals.gap;
    expect(nearlyEqual(g.priceSlipsUsd.value! + g.noBuyersUsd.value!, g.totalUsd.value!)).toBe(true);
    expect(w.progress).toEqual({ complete: true, rowsDone: 6, rowsToQuote: 6, pollAfterMs: null });
    expect(w.example?.label).toMatch(/^Example/);
    expect(w.attribution.text).toBe('Powered by CoinGecko API');
  });

  it('% real is capped at 100 with the price-lag flag, and no route is a measured 0', () => {
    for (const h of run.wallet.holdings) {
      if (h.pctReal.value === null) continue;
      expect(h.pctReal.value).toBeLessThanOrEqual(100);
      if ('raw' in h.pctReal) expect(h.pctReal.priceLag).toBe(h.pctReal.raw > 100);
      if (h.quote.kind === 'no_route') {
        expect(h.sellNowUsd.value).toBe(0);
        expect(['no_buyers', 'dead', 'lookalike']).toContain(h.status);
      }
    }
  });

  it('the token page shares the snapshot, and its curve ends at the row’s own full-sale quote', () => {
    const delia = run.tokens[0]!;
    expect(delia.snapshotId).toBe(run.wallet.snapshotId);
    const row = run.wallet.holdings.find((h) => h.token.mint === delia.token.mint)!;
    expect('points' in delia.curve).toBe(true);
    if ('points' in delia.curve) {
      const last = delia.curve.points.at(-1)!;
      expect(last.pctOfBag).toBe(100);
      expect(last.sizeRaw).toBe(row.amount.raw);
      expect(nearlyEqual(last.receivedUsd!, row.sellNowUsd.value!)).toBe(true);
      expect(delia.curve.points.length).toBeGreaterThanOrEqual(14);
    }
    expect(delia.attribution.text).toBe('Powered by CoinGecko API');
    const ted = run.tokens[1]!;
    expect(ted.holding.quote.kind).toBe('no_route');
  });

  it('round trips: amounts go up, the asked amount is included, no route back is a measured 0', () => {
    for (const [i, c] of run.checks.entries()) {
      expect(c.selectedUsd).toBe(GOLDEN_CHECKS[i]!.usd);
      expect(c.rows.map((r) => r.putInUsd)).toContain(c.selectedUsd);
      expect(c.assumption).toBe('if the price stays the same');
    }
    const ted = run.checks[1]!;
    for (const r of ted.rows) if (r.sell.kind === 'no_route') expect(r.backOutUsd.value).toBe(0);
  });
});

describe('example basket', () => {
  it('uses the same mints and amounts as the recorded example basket', () => {
    const recorded = fs.readdirSync(path.resolve(import.meta.dirname, '../../fixtures/recorded')).sort().at(-1)!;
    const m = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../../fixtures/recorded', recorded, 'manifest.json'), 'utf8'));
    expect(EXAMPLE_BASKET.map((t) => [t.mint, t.raw])).toEqual(m.basket.map((t: { mint: string; raw: string }) => [t.mint, t.raw]));
  });
});

/** The recording, with some answers swapped: a replay engine whose fetch can hold or change calls. */
function engineWith(change: (url: string, res: () => Promise<Response>) => Promise<Response>) {
  const replay = replayFetch(exchanges as Exchange[]);
  const t0 = Date.now();
  return createEngine({
    fetch: (url, init) => change(url, () => replay(url, init)),
    now: () => manifest.clockMs + (Date.now() - t0),
    random: () => 0.5,
    config: { coingeckoKey: 'replay', offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
  });
}

describe('progressive delivery', () => {
  it('answers partial (rows Checking), then the same snapshot fills in until complete', async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const engine = engineWith(async (url, res) => {
      if (url.includes('/swap/v1/quote')) await gate;
      return res();
    });
    const first = await engine.wallet('example-basket', { waitMs: 0 });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const p = first.value;
    expect(p.progress).toEqual({ complete: false, rowsDone: 0, rowsToQuote: 6, pollAfterMs: 1000 });
    expect(p.holdings.every((h) => h.status === 'checking' && h.quote.kind === 'not_quoted')).toBe(true);
    expect(p.totals.ifSoldNowUsd).toMatchObject({ value: null, reason: 'pending' });
    open();
    let last = p;
    for (let i = 0; i < 20 && !last.progress.complete; i++) {
      const next = await engine.wallet('example-basket', { snapshotId: p.snapshotId, waitMs: 2000 });
      if (!next.ok) throw new Error(next.error.message);
      expect(next.value.snapshotId).toBe(p.snapshotId);
      expect(next.value.progress.rowsDone).toBeGreaterThanOrEqual(last.progress.rowsDone);
      last = next.value;
    }
    expect(last.progress.complete).toBe(true);
    expect(summarise({ ...run, wallet: last }).wallet).toEqual((expected as ReturnType<typeof summarise>).wallet);
  });
});

describe('errors stay apart from no buyers', () => {
  it('a rate-limited quote is Not available, out of the totals, never 0', async () => {
    const jup = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
    const engine = engineWith(async (url, res) =>
      url.includes('/swap/v1/quote') && url.includes(`inputMint=${jup}`) ? new Response('{}', { status: 429, headers: { 'retry-after': '0' } }) : res(),
    );
    const r = await engine.wallet('example-basket', { waitMs: 20_000 });
    if (!r.ok) throw new Error(r.error.message);
    const row = r.value.holdings.find((h) => h.token.mint === jup)!;
    expect(row.status).toBe('unavailable');
    expect(row.quote).toMatchObject({ kind: 'error', error: 'rate_limited' });
    expect(row.sellNowUsd).toMatchObject({ value: null, reason: 'rate_limited' });
    expect(row.inTotals).toBe(false);
    const ted = r.value.holdings.find((h) => h.quote.kind === 'no_route')!;
    expect(ted.status).toBe('no_buyers');
    expect(ted.sellNowUsd.value).toBe(0);
    const jupHealth = r.value.sourceHealth.find((s) => s.source === 'jupiter')!;
    expect(jupHealth.status).toBe('degraded');
    expect(jupHealth.rateLimited).toBe(true);
  });

  it('balances or prices that cannot be read make the whole report a 503, not a report of zeros', async () => {
    const engine = engineWith(async (url, res) => (url.includes('coingecko.com') ? new Response('oops', { status: 500 }) : res()));
    const r = await engine.wallet('example-basket', { waitMs: 5_000 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: 'upstream_unavailable', source: 'coingecko' });
  });
});
