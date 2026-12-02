import { describe, expect, it } from 'vitest';
import { CURVE_POINTS_MAX, DEAD_RESERVE_USD, DEAD_VOLUME_24H_USD, DUST_LINE_USD, SELLS_IN_FULL_LINE } from '@/contracts/rules';
import { bestPool, compareUnitPrices, crossCheckRaw, curvePlan, exitDoorOf, isDust, noRouteStatus, routedStatus, shownUnitPrice, type DoorSample } from './classify';

const T = '2026-12-02T18:00:00.000Z';

describe('Dead vs No buyers (no route)', () => {
  it('no pool at all is dead', () => {
    expect(noRouteStatus(bestPool([]))).toBe('dead');
    expect(noRouteStatus(null)).toBe('dead');
  });

  it('dead needs BOTH a reserve under $100 and 24h volume under $1', () => {
    expect(DEAD_RESERVE_USD).toBe(100);
    expect(DEAD_VOLUME_24H_USD).toBe(1);
    expect(noRouteStatus({ reserveUsd: 99.99, volume24hUsd: 0.99 })).toBe('dead');
    expect(noRouteStatus({ reserveUsd: 99.99, volume24hUsd: null })).toBe('dead'); // missing volume counts as none
    expect(noRouteStatus({ reserveUsd: 100, volume24hUsd: 0 })).toBe('no_buyers'); // the line itself is not under
    expect(noRouteStatus({ reserveUsd: 5, volume24hUsd: 1 })).toBe('no_buyers');
    expect(noRouteStatus({ reserveUsd: null, volume24hUsd: 0 })).toBe('no_buyers'); // unknown reserve is not "empty"
  });

  it('judges by the pool with the biggest reserve', () => {
    const pools = [
      { reserveUsd: 3, volume24hUsd: 0 },
      { reserveUsd: 25_000, volume24hUsd: 0 },
      { reserveUsd: null, volume24hUsd: 9 },
    ];
    expect(bestPool(pools)?.reserveUsd).toBe(25_000);
    expect(noRouteStatus(bestPool(pools))).toBe('no_buyers');
  });
});

describe('status words follow the 95% line', () => {
  it('routed rows', () => {
    expect(SELLS_IN_FULL_LINE).toBe(95);
    expect(routedStatus(95)).toBe('sells_in_full');
    expect(routedStatus(94.999)).toBe('price_slips');
    expect(routedStatus(101.5)).toBe('sells_in_full');
    expect(routedStatus(0)).toBe('price_slips');
  });

  it('dust is under one cent on screen', () => {
    expect(DUST_LINE_USD).toBe(0.01);
    expect(isDust(0.0099)).toBe(true);
    expect(isDust(0.01)).toBe(false);
  });
});

describe('cross-check', () => {
  it('sells 1% of the bag, capped at $50, at least one raw unit', () => {
    expect(crossCheckRaw(1_000_000n, 6, 1)).toBe(10_000n); // 1% = $0.01
    expect(crossCheckRaw(1_000_000_000_000n, 6, 1)).toBe(50_000_000n); // 1% = $10,000 -> capped at $50
    expect(crossCheckRaw(50n, 0, 1)).toBe(1n);
    expect(crossCheckRaw(0n, 6, 1)).toBe(0n);
  });

  it('agrees within 10%, else shows the LOWER price', () => {
    const near = compareUnitPrices(1, 0.91, T);
    expect(near.kind).toBe('agree');
    expect(shownUnitPrice(1, near)).toEqual({ price: 1, from: 'coingecko' });
    const low = compareUnitPrices(1, 0.5, T);
    expect(low).toMatchObject({ kind: 'disagree', shown: 'lower', diffPct: -50 });
    expect(shownUnitPrice(1, low)).toEqual({ price: 0.5, from: 'jupiter' });
    // A small sale paying MORE than CoinGecko never raises the shown price.
    const high = compareUnitPrices(1, 1.5, T);
    expect(high.kind).toBe('disagree');
    expect(shownUnitPrice(1, high)).toEqual({ price: 1, from: 'coingecko' });
    expect(shownUnitPrice(1, { kind: 'not_checked', reason: 'not_requested' })).toEqual({ price: 1, from: 'coingecko' });
  });
});

const s = (pctOfBag: number, outcome: DoorSample['outcome'], keepsPct: number | null): DoorSample => ({ pctOfBag, amountRaw: BigInt(pctOfBag * 10), screenUsd: pctOfBag, outcome, keepsPct, at: T });

describe('exit door', () => {
  it('whole bag when the full sale keeps the line', () => {
    expect(exitDoorOf([s(1, 'quoted', 99), s(100, 'quoted', 96)], true).kind).toBe('whole_bag');
  });
  it('part of the bag: the largest sampled size that keeps the line', () => {
    const door = exitDoorOf([s(1, 'quoted', 99), s(10, 'quoted', 97), s(30, 'quoted', 95), s(40, 'quoted', 94), s(100, 'quoted', 80)], true);
    expect(door).toMatchObject({ kind: 'part_of_bag', measured: { pctOfBag: 30, usd: 30 } });
    // The wallet report samples one small size: a door exists but is not placed.
    expect(exitDoorOf([s(1, 'quoted', 99), s(100, 'quoted', 80)], false)).toMatchObject({ kind: 'part_of_bag', measured: null });
  });
  it('none when nothing keeps the line or there is no route; unknown when the full sale failed', () => {
    expect(exitDoorOf([s(1, 'quoted', 90), s(100, 'quoted', 50)], true).kind).toBe('none');
    expect(exitDoorOf([s(1, 'quoted', 99), s(100, 'no_route', 0)], true).kind).toBe('none');
    expect(exitDoorOf([s(1, 'quoted', 99), { ...s(100, 'error', null), errorReason: 'rate_limited' }], true)).toEqual({ kind: 'unknown', reason: 'rate_limited' });
    expect(exitDoorOf([s(100, 'quoted', 50)], true)).toEqual({ kind: 'unknown', reason: 'not_requested' });
  });
});

describe('curve plan', () => {
  it('starts at the cross-check size, grows strictly and ends at the whole bag', () => {
    const raw = 13_000_000_000_000n;
    const plan = curvePlan(raw, crossCheckRaw(raw, 6, 0.0001));
    expect(plan.length).toBeGreaterThanOrEqual(14);
    expect(plan.length).toBeLessThanOrEqual(CURVE_POINTS_MAX);
    expect(plan.at(-1)).toEqual({ raw, pctOfBag: 100 });
    for (let i = 1; i < plan.length; i++) {
      expect(plan[i]!.raw > plan[i - 1]!.raw).toBe(true);
      expect(plan[i]!.pctOfBag).toBeGreaterThan(plan[i - 1]!.pctOfBag);
    }
  });
  it('collapses for tiny bags', () => {
    expect(curvePlan(3n, 1n).map((p) => p.raw)).toEqual([1n, 2n, 3n]);
    expect(curvePlan(1n, 1n)).toEqual([{ raw: 1n, pctOfBag: 100 }]);
  });
});
