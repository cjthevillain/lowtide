/**
 * The alerts in the screen tests and review screenshots (app-data.ts, TEST DATA) must be alerts the watcher could
 * really send. Each one is replayed here through the watcher's own rules (evaluate, the same thresholds: a pool drop of
 * WATCH_POOL_DROP_PCT% or more within WATCH_POOL_WINDOW_MINUTES, under WATCH_POOL_EMPTY_USD for pool_emptied, two checks
 * in a row for no buyers, % real crossing the watch's line, a token gone from the balances for two complete checks, the
 * wallet from $10 or more to under $1), starting from the alert's own "before" reading; the rules must give back exactly
 * the same alert (kind, readings, change, window and text). An alert the rules cannot make (a 31% drop, a drop over 16
 * hours, `pool_up`, a rule that is off, a bag the recording does not have) fails here.
 */
import { describe, expect, it } from "vitest";
import {
  WATCH_CONFIRM_CHECKS,
  WatchState,
  type Holding,
  type WalletReport,
  type WatchAlert,
  type WatchRules,
} from "../../src/contracts";
import {
  emptyMemory,
  evaluate,
  type Seen,
  type TokenSeen,
  type WalletSeen,
  type WatchMemory,
} from "../../src/server/watch/rules";
import { walletReport, watchLeftState, watchState } from "./app-data";

type Check = WalletSeen;

const seen = (k: WatchAlert["from"]): Seen => ({
  value: k.value!,
  source: k.source!,
  at: k.at!,
  ...("from" in k && k.from ? { from: k.from } : {}),
});

/** A report row as one check sees it: the recorded balance and screen value, read at `ms`. */
const row = (h: Holding, ms: number): TokenSeen => ({
  mint: h.token.mint,
  token: h.token,
  amount: { raw: h.amount.raw, decimals: h.amount.decimals },
  screen:
    h.onScreenUsd.value != null
      ? { value: h.onScreenUsd.value, source: "coingecko", at: new Date(ms).toISOString() }
      : null,
  sale: null,
  pools: null,
});

/**
 * The checks that lead to this alert, as the watcher would see them (null when no rule makes this kind). `goneBefore`:
 * tokens that left the wallet in earlier alerts of the same watch.
 */
function checksFor(a: WatchAlert, report: WalletReport, goneBefore: string[] = []): Check[] | null {
  const fromAt = Date.parse(a.from.at!);
  const at = Date.parse(a.at);
  const holding = a.token ? report.holdings.find((h) => h.token.mint === a.token!.mint) : null;
  const token = (ms: number, o: Partial<TokenSeen>): TokenSeen => ({
    ...(holding
      ? row(holding, ms)
      : { mint: a.token!.mint, token: a.token!, amount: null, screen: null, sale: null, pools: null }),
    ...o,
  });
  // Complete checks whose balances hold exactly their rows.
  const wallet = (ms: number, tokens: TokenSeen[], pctReal: Seen | null = null): Check => ({
    at: ms,
    complete: true,
    held: tokens.map((t) => t.mint),
    tokens,
    pctReal,
    screenUsd: report.totals.onScreenUsd.value,
    sellUsd: report.totals.ifSoldNowUsd.value,
  });
  // Checks between the first and the alert, evenly spaced (the confirmations of a route change).
  const between = (n: number) => Array.from({ length: n }, (_, i) => fromAt + ((at - fromAt) * (i + 1)) / n);
  switch (a.kind) {
    case "pool_down":
    case "pool_emptied":
      return [
        wallet(fromAt, [token(fromAt, { pools: { usd: a.from.value!, at: fromAt } })]),
        wallet(at, [token(at, { pools: { usd: a.to.value!, at: Date.parse(a.to.at!) } })]),
      ];
    case "no_buyers":
    case "buyers_returned": {
      const before = a.kind === "no_buyers" ? "route" : "no_route";
      const after = a.kind === "no_buyers" ? "no_route" : "route";
      return [
        wallet(fromAt, [token(fromAt, { sale: { kind: before, gets: seen(a.from) } })]),
        ...between(WATCH_CONFIRM_CHECKS).map((ms) =>
          wallet(ms, [token(ms, { sale: { kind: after, gets: { ...seen(a.to), at: new Date(ms).toISOString() } } })]),
        ),
      ];
    }
    case "pct_real_below":
      return [wallet(fromAt, [], seen(a.from)), wallet(at, [], seen(a.to))];
    case "token_left": {
      // The last check that had it as a row (with the wallet's other rows), then two complete checks without it.
      if (!holding) return null;
      const others = (ms: number) =>
        report.holdings
          .filter((h) => h.token.mint !== holding.token.mint && !goneBefore.includes(h.token.mint))
          .map((h) => row(h, ms));
      return [
        wallet(fromAt, [token(fromAt, {}), ...others(fromAt)]),
        ...between(WATCH_CONFIRM_CHECKS).map((ms) => wallet(ms, others(ms))),
      ];
    }
    case "wallet_emptied": {
      // Every row still there (the recorded screen values), then two complete checks that hold nothing.
      const rows = (ms: number) =>
        report.holdings.filter((h) => !goneBefore.includes(h.token.mint)).map((h) => row(h, ms));
      return [wallet(fromAt, rows(fromAt)), ...between(WATCH_CONFIRM_CHECKS).map((ms) => wallet(ms, []))];
    }
    default:
      // pool_up: no rule of the watcher sends it.
      return null;
  }
}

/** What the watcher's rules make of those checks: the alerts of the last check. */
function replay(a: WatchAlert, rules: WatchRules, report: WalletReport, goneBefore: string[] = []): WatchAlert[] {
  const checks = checksFor(a, report, goneBefore);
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

describe("test alerts (e2e/app-data.ts) are alerts the watcher could send", () => {
  const state = watchState();
  const report = walletReport();

  it("the test watch is a valid WatchState with alerts of several kinds", () => {
    expect(WatchState.parse(state)).toEqual(state);
    expect(new Set(state.alerts.map((a) => a.kind)).size).toBeGreaterThan(1);
  });

  for (const a of state.alerts) {
    it(`${a.id} (${a.kind}) comes out of the watcher's rules exactly as written`, () => {
      expect(replay(a, state.subscription.rules, report)).toEqual([a]);
    });
  }

  it("the replay catches alerts the rules would never send", () => {
    const a = state.alerts.find((x) => x.kind === "pool_down")!;
    const rules = state.subscription.rules;
    // A 31% drop (under the rule's line).
    const small: WatchAlert = {
      ...a,
      to: { value: a.from.value! * 0.69, source: "coingecko", at: a.to.at! },
      changePct: -31,
    };
    expect(replay(small, rules, report)).toEqual([]);
    // The same drop over 16 hours (outside the rule's window).
    const late = new Date(Date.parse(a.from.at!) + 16 * 3600_000).toISOString();
    const slow: WatchAlert = { ...a, at: late, to: { value: a.to.value!, source: "coingecko", at: late } };
    expect(replay(slow, rules, report)).toEqual([]);
    // The rule switched off.
    expect(replay(a, { ...rules, poolDropsByHalf: false }, report)).toEqual([]);
    // Words that do not match the numbers.
    expect(replay({ ...a, text: "DELIA: the money in its pools fell 31%." }, rules, report)).not.toEqual([
      { ...a, text: "DELIA: the money in its pools fell 31%." },
    ]);
    // A kind the watcher never sends.
    expect(replay({ ...a, kind: "pool_up" }, rules, report)).toEqual([]);
  });
});

describe("test alerts about tokens leaving (e2e/app-data.ts) are alerts the watcher could send", () => {
  const state = watchLeftState();
  const report = walletReport();
  /** Tokens that left in earlier alerts of this watch (the list is newest first). */
  const goneBefore = (a: WatchAlert) =>
    state.alerts
      .filter((x) => x.kind === "token_left" && Date.parse(x.at) < Date.parse(a.at))
      .map((x) => x.token!.mint);

  it("the test watch is a valid WatchState with both kinds", () => {
    expect(WatchState.parse(state)).toEqual(state);
    expect(state.alerts.map((a) => a.kind)).toEqual(["wallet_emptied", "token_left"]);
  });

  for (const a of state.alerts) {
    it(`${a.id} (${a.kind}) comes out of the watcher's rules exactly as written`, () => {
      expect(replay(a, state.subscription.rules, report, goneBefore(a))).toEqual([a]);
    });
  }

  it("the replay catches alerts the rules would never send", () => {
    const rules = state.subscription.rules;
    const [empty, left] = state.alerts as [WatchAlert, WatchAlert];
    // A bag the recording does not have.
    const bigger: WatchAlert = {
      ...left,
      from: { ...left.from, value: 710 } as WatchAlert["from"],
      text: left.text.replace("$1,520", "$710.00"),
    };
    expect(replay(bigger, rules, report)).not.toEqual([bigger]);
    // The rule switched off.
    expect(replay(left, { ...rules, tokensLeave: false }, report)).toEqual([]);
    expect(replay(empty, { ...rules, tokensLeave: false }, report, goneBefore(empty))).toEqual([]);
    // The wrong count of tokens before it emptied (DELIA had already left).
    const six = { ...empty, text: empty.text.replace("5 tokens", "6 tokens") };
    expect(replay(six, rules, report, goneBefore(empty))).not.toEqual([six]);
  });
});
