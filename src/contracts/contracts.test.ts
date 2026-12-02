import { describe, expect, it } from 'vitest';
import {
  API_ERROR_STATUS,
  ATTRIBUTION,
  ApiErrorBody,
  EXAMPLE_ADDRESS,
  EXIT_DOOR_LABEL,
  GAP_LABEL,
  Health,
  PctReal,
  RawAmount,
  RoundTripCheck,
  STATUS_LABEL,
  STATUS_MEANING,
  SharePayload,
  SolanaAddress,
  SourceHealth,
  TokenDetail,
  UNKNOWN_NOTE,
  Usd,
  WalletAddress,
  WalletReport,
  WatchAlert,
  findBlankLabels,
  findNonFinite,
  pctRealOf,
  worstSource,
  type ApiError,
  type Holding,
  type RoundTripCheck as RoundTripCheckT,
  type TokenDetail as TokenDetailT,
} from './index';
import { SNAP, T0, T1, TEST_WALLET, testHolding, testReport, testToken } from './test-factory';

const clone = <T>(x: T): T => structuredClone(x);
const issues = (r: { success: boolean; error?: { issues: { message: string }[] } }) => (r.success ? [] : r.error!.issues.map((i) => i.message));

describe('primitives', () => {
  it('accepts Solana addresses and rejects everything else', () => {
    expect(SolanaAddress.safeParse('So11111111111111111111111111111111111111112').success).toBe(true);
    expect(SolanaAddress.safeParse(TEST_WALLET).success).toBe(true);
    for (const bad of ['', 'abc', '0OIl' + 'x'.repeat(40), EXAMPLE_ADDRESS, 'So1111111111111111111111111111111111111111']) {
      expect(SolanaAddress.safeParse(bad).success, bad).toBe(false);
    }
    expect(WalletAddress.safeParse(EXAMPLE_ADDRESS).success).toBe(true);
  });

  it('keeps raw amounts as BigInt-safe strings within u64', () => {
    expect(RawAmount.safeParse('18446744073709551615').success).toBe(true);
    expect(RawAmount.safeParse('18446744073709551616').success).toBe(false);
    expect(RawAmount.safeParse('01').success).toBe(false);
    expect(RawAmount.safeParse('1.5').success).toBe(false);
    expect(RawAmount.safeParse(5).success).toBe(false);
  });

  it('unknown is { value: null, reason }, never 0, and every known number has a source and a time', () => {
    expect(Usd.safeParse({ value: null, reason: 'timeout', source: 'jupiter', at: T1 }).success).toBe(true);
    expect(Usd.safeParse({ value: 0, reason: 'timeout' }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5 }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5, source: 'coingecko' }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5, source: 'coingecko', at: '2026-12-02 14:01' }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5, source: 'coingecko', at: '2026-12-02T14:01:00+01:00' }).success).toBe(false);
    // A derived number lists its inputs.
    expect(Usd.safeParse({ value: 1, source: 'lowtide', at: T1 }).success).toBe(false);
    expect(Usd.safeParse({ value: 1, source: 'lowtide', from: ['coingecko'], at: T1 }).success).toBe(true);
  });

  it('rejects NaN and infinity in numbers', () => {
    expect(Usd.safeParse({ value: Number.NaN, source: 'coingecko', at: T0 }).success).toBe(false);
    expect(Usd.safeParse({ value: Infinity, source: 'coingecko', at: T0 }).success).toBe(false);
    expect(findNonFinite({ a: [1, { b: Number.NaN }] })).toEqual([{ path: ['a', 1, 'b'], message: 'number is NaN' }]);
  });

  it('% real over 100 is capped at 100 with the price-lag flag', () => {
    const p = pctRealOf(105, 100, T1);
    expect(p).toMatchObject({ value: 100, priceLag: true });
    expect(p.value !== null && p.raw).toBeCloseTo(105);
    expect(PctReal.safeParse(p).success).toBe(true);
    expect(PctReal.safeParse({ ...p, priceLag: false }).success).toBe(false);
    expect(PctReal.safeParse({ ...p, value: 105 }).success).toBe(false);
    expect(pctRealOf(72, 100, T1)).toMatchObject({ value: 72, raw: 72, priceLag: false });
    expect(pctRealOf(5, 0, T1)).toMatchObject({ value: null, reason: 'not_applicable' });
  });
});

describe('WalletReport', () => {
  it('parses a consistent report', () => {
    const r = WalletReport.safeParse(testReport());
    expect(issues(r)).toEqual([]);
  });

  it('rows must sum to the totals', () => {
    const r = testReport();
    r.totals.onScreenUsd = { value: 171, source: 'lowtide', from: ['coingecko'], at: T1 };
    expect(issues(WalletReport.safeParse(r)).join('\n')).toMatch(/rows sum to the on-screen total/);
    const s = testReport();
    s.totals.ifSoldNowUsd = { value: 1, source: 'lowtide', from: ['jupiter'], at: T1 };
    expect(issues(WalletReport.safeParse(s)).join('\n')).toMatch(/rows sum to the if-sold-now total/);
  });

  it('the breakdown must sum to the gap', () => {
    const r = testReport();
    r.totals.gap.priceSlipsUsd = { value: 1, source: 'lowtide', from: ['jupiter'], at: T1 };
    const msgs = issues(WalletReport.safeParse(r)).join('\n');
    expect(msgs).toMatch(/breakdown sums to the gap/);
    expect(msgs).toMatch(/price-slips part/);
  });

  it('the gap splits into price slips (routed rows) and no buyers (no-route rows)', () => {
    const r = WalletReport.parse(testReport());
    // Rows: 100 -> 99 (sells in full), 50 -> 30 (price slips), 20 -> no route.
    expect(r.totals.gap.totalUsd.value).toBeCloseTo(41);
    expect(r.totals.gap.priceSlipsUsd.value).toBeCloseTo(21);
    expect(r.totals.gap.noBuyersUsd.value).toBeCloseTo(20);
    expect(r.totals.pctReal.value).toBeCloseTo((129 / 170) * 100);
    expect(r.holdings.map((h) => h.status)).toEqual(['sells_in_full', 'price_slips', 'no_buyers']);
  });

  it('rows of one report share one snapshot id', () => {
    const r = testReport();
    r.holdings[1]!.snapshotId = 'snap_other_0001';
    expect(issues(WalletReport.safeParse(r)).join('\n')).toMatch(/shares the report snapshot id/);
  });

  it('no blank labels', () => {
    const r = testReport();
    r.holdings[0]!.token.symbol = '   ';
    expect(WalletReport.safeParse(r).success).toBe(false);
    expect(findBlankLabels({ rows: [{ name: ' ' }] })).toEqual([{ path: ['rows', 0, 'name'], message: 'blank label' }]);
  });

  it('errors stay separate from no buyers', () => {
    const base = testReport();
    const h = clone(base.holdings[1]!);
    h.quote = { kind: 'error', source: 'jupiter', at: T1, error: 'rate_limited', message: null };
    h.feesInQuote = null;
    // A failed quote is NOT no buyers and NOT a 0.
    const asNoBuyers: Holding = { ...h, status: 'no_buyers', sellNowUsd: { value: 0, source: 'jupiter', at: T1 } };
    const msgs = issues(WalletReport.safeParse(testReport([base.holdings[0]!, asNoBuyers]))).join('\n');
    expect(msgs).toMatch(/never a status like No buyers/);
    expect(msgs).toMatch(/unknown sell value, not 0/);
    // The right way: unavailable, unknown value, out of the totals.
    const right: Holding = {
      ...h,
      status: 'unavailable',
      sellNowUsd: { value: null, reason: 'rate_limited', source: 'jupiter', at: T1 },
      pctReal: { value: null, reason: 'rate_limited' },
      exitDoor: { kind: 'unknown', reason: 'rate_limited' },
      inTotals: false,
      notInTotalsReason: 'quote_failed',
    };
    expect(issues(WalletReport.safeParse(testReport([base.holdings[0]!, right])))).toEqual([]);
  });

  it('no route is a measured 0 from Jupiter', () => {
    const r = testReport();
    r.holdings[2]!.sellNowUsd = { value: null, reason: 'source_error' };
    expect(issues(WalletReport.safeParse(r)).join('\n')).toMatch(/no route means the sale pays 0/);
  });

  it('status words follow the 95% line', () => {
    const r = testReport();
    r.holdings[1]!.status = 'sells_in_full'; // 60% real
    expect(issues(WalletReport.safeParse(r)).join('\n')).toMatch(/Sells in full needs 95% or more/);
  });

  it('the example basket uses the placeholder address and the example label, and only it', () => {
    const r = testReport();
    r.address = EXAMPLE_ADDRESS;
    expect(issues(WalletReport.safeParse(r)).join('\n')).toMatch(/example placeholder address and the example label go together/);
    const s = testReport();
    s.holdings[0]!.amount.source = 'example';
    expect(issues(WalletReport.safeParse(s)).join('\n')).toMatch(/example amounts appear only in the example basket/);
    const ok = testReport();
    ok.address = EXAMPLE_ADDRESS;
    ok.example = { label: 'Example basket, real quotes recorded 2 Dec 2026 14:01 UTC', recordedAt: T1 };
    ok.holdings.forEach((h) => (h.amount.source = 'example'));
    expect(issues(WalletReport.safeParse(ok))).toEqual([]);
    ok.example = { label: 'Basket', recordedAt: T1 };
    expect(WalletReport.safeParse(ok).success).toBe(false);
  });

  it('counts match the rows and each token appears once', () => {
    const r = testReport();
    r.totals.counts.byStatus.dead = 1;
    expect(issues(WalletReport.safeParse(r)).join('\n')).toMatch(/status count matches the rows/);
    const d = testReport([testHolding(1, 10, 9), testHolding(1, 10, 9)]);
    expect(issues(WalletReport.safeParse(d)).join('\n')).toMatch(/each token appears once/);
  });

  it('every quote falls inside the quote window', () => {
    const r = testReport();
    r.quotedTo = T0;
    r.quotedFrom = T0;
    expect(issues(WalletReport.safeParse(r)).join('\n')).toMatch(/outside the quote window/);
  });
});

function testDetail(): TokenDetailT {
  const report = testReport();
  const holding = report.holdings[1]!;
  const point = (pct: number, sizeUsd: number, received: number) => ({
    sizeRaw: String(sizeUsd * 1e6),
    sizeUsd,
    pctOfBag: pct,
    outcome: 'quoted' as const,
    receivedUsd: received,
    pctReceived: (received / sizeUsd) * 100,
    at: T1,
  });
  return {
    kind: 'token_detail',
    schemaVersion: 1,
    snapshotId: SNAP,
    snapshotAt: T1,
    address: TEST_WALLET,
    example: null,
    token: holding.token,
    holding,
    price: { usd: holding.priceUsd, change24hPct: holding.change24hPct },
    curve: { snapshotId: SNAP, source: 'jupiter', line: 95, points: [point(10, 5, 4.9), point(50, 25, 20), point(100, 50, 30)], at: T1 },
    tiles: [{ id: 'pool_size', label: 'Pool size', value: { value: 36500, source: 'coingecko', at: T0 }, unit: 'usd' }],
    reasons: [],
    ai: { label: 'AI explanation', text: 'A big bag in a small pool. Each sale moves the price.', generatedAt: T1, basedOn: 'numbers_on_this_page' },
    freshness: report.freshness,
    sourceHealth: [],
    attribution: ATTRIBUTION,
  };
}

describe('TokenDetail', () => {
  it('parses, and the curve goes up in size', () => {
    expect(issues(TokenDetail.safeParse(testDetail()))).toEqual([]);
    const d = testDetail();
    if ('points' in d.curve) d.curve.points.reverse();
    expect(issues(TokenDetail.safeParse(d)).join('\n')).toMatch(/curve sizes go up/);
  });

  it('a failed curve point is a gap, not a zero', () => {
    const d = testDetail();
    if ('points' in d.curve) d.curve.points[1] = { ...d.curve.points[1]!, outcome: 'error', receivedUsd: 0, pctReceived: 0 };
    expect(TokenDetail.safeParse(d).success).toBe(false);
  });

  it('the row and the curve share the snapshot', () => {
    const d = testDetail();
    if ('points' in d.curve) d.curve.snapshotId = 'snap_other_0001';
    expect(issues(TokenDetail.safeParse(d)).join('\n')).toMatch(/curve shares the snapshot id/);
  });
});

function testRoundTrip(): RoundTripCheckT {
  const token = testToken(9);
  const row = (put: number, back: number | null) => ({
    putInUsd: put,
    buy: { kind: 'not_quoted' as const, reason: 'not_implemented' as const },
    sell: { kind: 'not_quoted' as const, reason: 'not_implemented' as const },
    backOutUsd: back === null ? { value: null, reason: 'not_implemented' as const } : { value: back, source: 'jupiter' as const, at: T1 },
    comesBackPct: back === null ? { value: null, reason: 'not_implemented' as const } : { value: (back / put) * 100, source: 'lowtide' as const, from: ['jupiter' as const], at: T1 },
  });
  return {
    kind: 'round_trip_check',
    schemaVersion: 1,
    snapshotId: SNAP,
    snapshotAt: T1,
    token,
    assumption: 'if the price stays the same',
    selectedUsd: 500,
    rows: [row(50, 48), row(100, 96), row(500, 460), row(1000, null)],
    reasons: [],
    sourceHealth: [],
    attribution: ATTRIBUTION,
  };
}

describe('RoundTripCheck', () => {
  it('parses and keeps the assumption wording', () => {
    expect(issues(RoundTripCheck.safeParse(testRoundTrip()))).toEqual([]);
    expect(RoundTripCheck.safeParse({ ...testRoundTrip(), assumption: 'guaranteed' }).success).toBe(false);
  });
  it('comes back % matches back out / put in, and the selected amount is a row', () => {
    const c = testRoundTrip();
    c.rows[0]!.comesBackPct = { value: 99, source: 'lowtide', from: ['jupiter'], at: T1 };
    c.selectedUsd = 250;
    const msgs = issues(RoundTripCheck.safeParse(c)).join('\n');
    expect(msgs).toMatch(/comes back % is back out/);
    expect(msgs).toMatch(/selected amount is one of the rows/);
  });
});

describe('SharePayload', () => {
  const share = { kind: 'share', schemaVersion: 1, pctReal: 72, priceLag: false, tokenCount: 11, logos: [], snapshotAt: T1, example: false, attribution: ATTRIBUTION };
  it('carries a percentage only: amounts or an address are rejected', () => {
    expect(SharePayload.safeParse(share).success).toBe(true);
    expect(SharePayload.safeParse({ ...share, onScreenUsd: 12014.85 }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, address: TEST_WALLET }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, pctReal: 72.4 }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, pctReal: 104 }).success).toBe(false);
  });
});

describe('SourceHealth, WatchAlert, API errors and health', () => {
  it('a source that is not ok explains why; the banner picks the worst', () => {
    const ok = { source: 'coingecko', status: 'ok', checkedAt: T1, lastOkAt: T1, message: null, rateLimited: false, showingCachedFrom: null } as const;
    const slow = { ...ok, source: 'jupiter', status: 'slow', message: 'Sell quotes are slow right now.', showingCachedFrom: T0 } as const;
    expect(SourceHealth.safeParse(ok).success).toBe(true);
    expect(SourceHealth.safeParse({ ...slow, message: null }).success).toBe(false);
    expect(worstSource([ok, slow])?.source).toBe('jupiter');
    expect(worstSource([ok])).toBeNull();
  });

  it('watch alerts carry an example flag and a token unless wallet-wide', () => {
    const alert = {
      id: 'alert_0001',
      kind: 'pool_down',
      example: true,
      address: null,
      token: testToken(4),
      from: { value: 18078, source: 'coingecko', at: T0 },
      to: { value: 2136, source: 'coingecko', at: T1 },
      changePct: -88.2,
      windowMinutes: 360,
      at: T1,
      text: '$18,078 to $2,136 in six hours',
      source: 'coingecko',
    };
    expect(WatchAlert.safeParse(alert).success).toBe(true);
    expect(WatchAlert.safeParse({ ...alert, token: null }).success).toBe(false);
  });

  it('API errors are a closed union with a status for each code', () => {
    const e: ApiError = { code: 'not_implemented', message: 'Wallet reports are not built yet.', route: '/api/wallet/$address' };
    expect(ApiErrorBody.safeParse({ error: e }).success).toBe(true);
    expect(ApiErrorBody.safeParse({ error: { code: 'no_buyers', message: 'x' } }).success).toBe(false);
    expect(Object.keys(API_ERROR_STATUS).sort()).toEqual(
      ['internal', 'invalid_address', 'invalid_request', 'not_found', 'not_implemented', 'rate_limited', 'upstream_unavailable'].sort(),
    );
    expect(Health.safeParse({ ok: true, name: 'lowtide', version: '0.1.0', commit: null, uptimeSec: 3, sources: [] }).success).toBe(true);
  });
});

describe('UI words', () => {
  const all = [STATUS_LABEL, STATUS_MEANING, EXIT_DOOR_LABEL, GAP_LABEL, UNKNOWN_NOTE].flatMap((m) => Object.values(m));
  it('are never blank', () => {
    for (const s of all) expect(s.trim().length).toBeGreaterThan(0);
  });
  it('use no advice words and never say safe', () => {
    for (const s of all) expect(s).not.toMatch(/\bsafe|\bbuy now\b|\byou should\b|\bguarantee/i);
  });
});
