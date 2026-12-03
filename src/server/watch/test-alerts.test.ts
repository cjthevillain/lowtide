/**
 * The alerts in the screen tests and review screenshots (e2e/app-data.ts, TEST DATA) must be alerts the watcher could
 * really send. Each one is replayed here through the watcher's own rules (evaluate, the same thresholds: a pool drop of
 * WATCH_POOL_DROP_PCT% or more within WATCH_POOL_WINDOW_MINUTES, under WATCH_POOL_EMPTY_USD for pool_emptied, two checks
 * in a row for no buyers, % real crossing the watch's line), starting from the alert's own "before" reading; the rules
 * must give back exactly the same alert (kind, readings, change, window and text). An alert the rules cannot make
 * (a 31% drop, a drop over 16 hours, `pool_up`, a rule that is off) fails here.
 */
import { describe, expect, it } from 'vitest';
import { WATCH_CONFIRM_CHECKS, WatchState, type WalletReport, type WatchAlert, type WatchRules } from '@/contracts';
import { walletReport, watchState } from '../../../e2e/app-data';
import { emptyMemory, evaluate, type Seen, type TokenSeen, type WalletSeen, type WatchMemory } from './rules';

type Check = WalletSeen;

const seen = (k: WatchAlert['from']): Seen => ({ value: k.value!, source: k.source!, at: k.at!, ...('from' in k && k.from ? { from: k.from } : {}) });

/** The checks that lead to this alert, as the watcher would see them (null when no rule makes this kind). */
function checksFor(a: WatchAlert, report: WalletReport): Check[] | null {
  const fromAt = Date.parse(a.from.at!);
  const at = Date.parse(a.at);
  const holding = a.token ? report.holdings.find((h) => h.token.mint === a.token!.mint) : null;
  const screen = (ms: number): Seen | null => (holding?.onScreenUsd.value != null ? { value: holding.onScreenUsd.value, source: 'coingecko', at: new Date(ms).toISOString() } : null);
  const token = (ms: number, o: Partial<TokenSeen>): TokenSeen => ({ mint: a.token!.mint, token: a.token!, screen: screen(ms), sale: null, pools: null, ...o });
  const wallet = (ms: number, tokens: TokenSeen[], pctReal: Seen | null = null): Check => ({
    at: ms,
    tokens,
    pctReal,
    screenUsd: report.totals.onScreenUsd.value,
    sellUsd: report.totals.ifSoldNowUsd.value,
  });
  // Checks between the first and the alert, evenly spaced (the confirmations of a route change).
  const between = (n: number) => Array.from({ length: n }, (_, i) => fromAt + ((at - fromAt) * (i + 1)) / n);
  switch (a.kind) {
    case 'pool_down':
    case 'pool_emptied':
      return [
        wallet(fromAt, [token(fromAt, { pools: { usd: a.from.value!, at: fromAt } })]),
        wallet(at, [token(at, { pools: { usd: a.to.value!, at: Date.parse(a.to.at!) } })]),
      ];
    case 'no_buyers':
    case 'buyers_returned': {
      const before = a.kind === 'no_buyers' ? 'route' : 'no_route';
      const after = a.kind === 'no_buyers' ? 'no_route' : 'route';
      return [
        wallet(fromAt, [token(fromAt, { sale: { kind: before, gets: seen(a.from) } })]),
        ...between(WATCH_CONFIRM_CHECKS).map((ms) => wallet(ms, [token(ms, { sale: { kind: after, gets: { ...seen(a.to), at: new Date(ms).toISOString() } } })])),
      ];
    }
    case 'pct_real_below':
      return [wallet(fromAt, [], seen(a.from)), wallet(at, [], seen(a.to))];
    default:
      // pool_up: no rule of the watcher sends it.
      return null;
  }
}

/** What the watcher's rules make of those checks: the alerts of the last check. */
function replay(a: WatchAlert, rules: WatchRules, report: WalletReport): WatchAlert[] {
  const checks = checksFor(a, report);
  if (!checks) return [];
  let memory: WatchMemory = emptyMemory();
  let out: WatchAlert[] = [];
  for (const check of checks) {
    const r = evaluate({ address: a.address!, rules, memory, seen: check, newId: () => a.id });
    memory = JSON.parse(JSON.stringify(r.memory)) as WatchMemory;
    out = r.alerts;
  }
  return out;
}

describe('test alerts (e2e/app-data.ts) are alerts the watcher could send', () => {
  const state = watchState();
  const report = walletReport();

  it('the test watch is a valid WatchState with alerts of several kinds', () => {
    expect(WatchState.parse(state)).toEqual(state);
    expect(new Set(state.alerts.map((a) => a.kind)).size).toBeGreaterThan(1);
  });

  for (const a of state.alerts) {
    it(`${a.id} (${a.kind}) comes out of the watcher's rules exactly as written`, () => {
      expect(replay(a, state.subscription.rules, report)).toEqual([a]);
    });
  }

  it('the replay catches alerts the rules would never send', () => {
    const a = state.alerts.find((x) => x.kind === 'pool_down')!;
    const rules = state.subscription.rules;
    // A 31% drop (under the rule's line).
    const small: WatchAlert = { ...a, to: { value: a.from.value! * 0.69, source: 'coingecko', at: a.to.at! }, changePct: -31 };
    expect(replay(small, rules, report)).toEqual([]);
    // The same drop over 16 hours (outside the rule's window).
    const late = new Date(Date.parse(a.from.at!) + 16 * 3600_000).toISOString();
    const slow: WatchAlert = { ...a, at: late, to: { value: a.to.value!, source: 'coingecko', at: late } };
    expect(replay(slow, rules, report)).toEqual([]);
    // The rule switched off.
    expect(replay(a, { ...rules, poolDropsByHalf: false }, report)).toEqual([]);
    // Words that do not match the numbers.
    expect(replay({ ...a, text: 'DELIA: the money in its pools fell 31%.' }, rules, report)).not.toEqual([{ ...a, text: 'DELIA: the money in its pools fell 31%.' }]);
    // A kind the watcher never sends.
    expect(replay({ ...a, kind: 'pool_up' }, rules, report)).toEqual([]);
  });
});
