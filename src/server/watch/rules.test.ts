/**
 * The Watch rules. TEST DATA: every wallet, value and time below is synthetic, chosen to cross the rule lines.
 */
import { describe, expect, it } from "vitest";
import { WATCH_COOL_DOWN_MINUTES, WatchAlert, type WatchRules } from "@/contracts";
import { StoredWatch } from "./store";
import { TEST_WALLET, testHolding, testReport, testToken } from "@/contracts/test-factory";
import {
  WatchMemory as WatchMemorySchema,
  emptyMemory,
  evaluate,
  inQuietHours,
  minutesWords,
  seenIn,
  withNewAlerts,
  type TokenSeen,
  type WalletSeen,
  type WatchMemory,
} from "./rules";

const MIN = 60_000;
const START = Date.parse("2026-12-03T12:00:00.000Z");
const ALL: WatchRules = {
  noBuyers: true,
  poolDropsByHalf: true,
  tokensLeave: true,
  pctRealBelow: 60,
  quietHours: null,
};
const TOKEN = testToken(5, "DELIA");
/** Two more tokens (TEST DATA), so a token can leave without the wallet emptying. */
const OTHER = testToken(6, "OTHER");
const THIRD = testToken(7, "THIRD");
const iso = (ms: number) => new Date(ms).toISOString();

let n = 0;
const newId = () => `al_test_${++n}`;

/** One check's view of one token: on screen, the full sale (null = route, a number = what it gets), the pools, the balance. */
function token(
  at: number,
  o: {
    screen?: number | null;
    gets?: number | null;
    noRoute?: boolean;
    pools?: number | null;
    mint?: string;
    as?: typeof TOKEN;
    raw?: string;
    decimals?: number;
  } = {},
): TokenSeen {
  const t = o.as ?? (o.mint ? { ...TOKEN, mint: o.mint } : TOKEN);
  return {
    mint: t.mint,
    token: t,
    amount: { raw: o.raw ?? "13000000000000", decimals: o.decimals ?? 6 },
    screen: o.screen === null ? null : { value: o.screen ?? 1520, source: "coingecko", at: iso(at) },
    sale: o.noRoute
      ? { kind: "no_route", gets: { value: 0, source: "jupiter", at: iso(at) } }
      : o.gets === null
        ? null
        : {
            kind: "route",
            gets: { value: o.gets ?? 640, source: "lowtide", from: ["jupiter", "coingecko"], at: iso(at) },
          },
    pools: o.pools === null ? null : { usd: o.pools ?? 18_000, at },
  };
}
/** One check of the wallet. By default complete, holding exactly its rows; `held` adds mints it holds but could not show. */
const wallet = (
  at: number,
  tokens: TokenSeen[],
  pct: number | null = 80,
  o: { complete?: boolean; held?: string[] | null } = {},
): WalletSeen => ({
  at,
  complete: o.complete ?? true,
  held: o.held === null ? null : [...tokens.map((t) => t.mint), ...(o.held ?? [])],
  tokens,
  pctReal: pct === null ? null : { value: pct, source: "lowtide", from: ["coingecko", "jupiter"], at: iso(at) },
  screenUsd: 2286,
  sellUsd: pct === null ? null : Math.round(2286 * pct) / 100,
});

/** Runs checks in order, returns every alert and the last memory. */
function run(checks: WalletSeen[], rules: WatchRules = ALL, start: WatchMemory = emptyMemory()) {
  let memory = start;
  const alerts: WatchAlert[][] = [];
  for (const seen of checks) {
    const r = evaluate({ address: TEST_WALLET, rules, memory, seen, newId });
    memory = WatchMemoryRoundTrip(r.memory);
    alerts.push(r.alerts);
  }
  return { alerts, memory };
}
/** The memory is saved as JSON between checks. */
const WatchMemoryRoundTrip = (m: WatchMemory): WatchMemory => JSON.parse(JSON.stringify(m));
const at = (k: number) => START + k * 5 * MIN;

describe("no buyers / buyers back", () => {
  it("the first check only sets the starting point; a change alerts after two checks in a row", () => {
    const { alerts } = run([
      wallet(at(0), [token(at(0), { noRoute: true })]),
      wallet(at(1), [token(at(1), { noRoute: true })]),
    ]);
    expect(alerts.flat()).toEqual([]);

    const r = run([
      wallet(at(0), [token(at(0))]),
      wallet(at(1), [token(at(1), { noRoute: true })]),
      wallet(at(2), [token(at(2), { noRoute: true })]),
    ]);
    expect(r.alerts.map((a) => a.length)).toEqual([0, 0, 1]);
    const a = r.alerts[2]![0]!;
    expect(WatchAlert.parse(a)).toEqual(a);
    expect(a).toMatchObject({
      kind: "no_buyers",
      example: false,
      address: TEST_WALLET,
      token: TOKEN,
      changePct: null,
      windowMinutes: 10,
      source: "jupiter",
    });
    expect(a.from).toMatchObject({ value: 640, source: "lowtide", at: iso(at(0)) });
    expect(a.to).toEqual({ value: 0, source: "jupiter", at: iso(at(2)) });
    expect(a.text).toBe(
      "DELIA: no buyers right now. A sale of your whole bag finds no buyer; on screen it shows $1,520.",
    );
  });

  it("one odd answer is not news; buyers coming back alerts too", () => {
    const r = run([
      wallet(at(0), [token(at(0))]),
      wallet(at(1), [token(at(1), { noRoute: true })]),
      wallet(at(2), [token(at(2))]),
      wallet(at(3), [token(at(3), { noRoute: true })]),
      wallet(at(4), [token(at(4), { noRoute: true })]),
      wallet(at(5), [token(at(5), { gets: 702.5 })]),
      wallet(at(6), [token(at(6), { gets: 701 })]),
    ]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], [], [], ["no_buyers"], [], ["buyers_returned"]]);
    expect(r.alerts[6]![0]!.text).toBe(
      "DELIA: buyers are back. A sale of your whole bag gets about $701.00 right now.",
    );
    expect(r.alerts[6]![0]!.from).toEqual({ value: 0, source: "jupiter", at: iso(at(4)) });
  });

  it("a check that could not quote changes nothing", () => {
    const r = run([
      wallet(at(0), [token(at(0))]),
      wallet(at(1), [token(at(1), { noRoute: true })]),
      wallet(at(2), [token(at(2), { gets: null })]),
      wallet(at(3), [token(at(3), { noRoute: true })]),
    ]);
    expect(r.alerts.map((a) => a.length)).toEqual([0, 0, 0, 1]);
  });

  it("the same alert waits out the cool-down, then alerts if it still holds", () => {
    const checks = [
      wallet(at(0), [token(at(0))]),
      wallet(at(1), [token(at(1), { noRoute: true })]),
      wallet(at(2), [token(at(2), { noRoute: true })]),
    ];
    checks.push(wallet(at(3), [token(at(3))]), wallet(at(4), [token(at(4))])); // buyers back
    checks.push(wallet(at(5), [token(at(5), { noRoute: true })]), wallet(at(6), [token(at(6), { noRoute: true })])); // no buyers again: cooling down
    const late = at(2) + WATCH_COOL_DOWN_MINUTES * MIN;
    checks.push(wallet(late, [token(late, { noRoute: true })]));
    const r = run(checks);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([
      [],
      [],
      ["no_buyers"],
      [],
      ["buyers_returned"],
      [],
      [],
      ["no_buyers"],
    ]);
  });

  it("stays quiet when the rule is off or the bag is under $1, and starts from the new state", () => {
    const flip = (screen: number) => [
      wallet(at(0), [token(at(0), { screen })]),
      wallet(at(1), [token(at(1), { screen, noRoute: true })]),
      wallet(at(2), [token(at(2), { screen, noRoute: true })]),
    ];
    expect(run(flip(1520), { ...ALL, noBuyers: false }).alerts.flat()).toEqual([]);
    const tiny = run(flip(0.5));
    expect(tiny.alerts.flat()).toEqual([]);
    expect(tiny.memory.tokens[TOKEN.mint]!.sale).toBe("no_route");
  });

  it("a token that left is forgotten once that is confirmed", () => {
    const r = run([wallet(at(0), [token(at(0))]), wallet(at(1), [])]);
    expect(Object.keys(r.memory.tokens)).toEqual([TOKEN.mint]);
    const confirmed = run([wallet(at(0), [token(at(0))]), wallet(at(1), []), wallet(at(2), [])]);
    expect(confirmed.memory.tokens).toEqual({});
  });
});

describe("pools fall by half", () => {
  const pools = (values: number[], rules: WatchRules = ALL, screen = 1520) =>
    run(
      values.map((v, k) => wallet(at(k), [token(at(k), { pools: v, screen })])),
      rules,
    );

  it("alerts when the money in the pools falls by half from its high within the hour", () => {
    const r = pools([18_078, 17_500, 9_000, 2_136]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], ["pool_down"], []]);
    const a = r.alerts[2]![0]!;
    expect(WatchAlert.parse(a)).toEqual(a);
    expect(a).toMatchObject({
      kind: "pool_down",
      windowMinutes: 10,
      source: "coingecko",
      from: { value: 18_078, source: "coingecko", at: iso(at(0)) },
      to: { value: 9_000, source: "coingecko", at: iso(at(2)) },
    });
    expect(a.changePct).toBeCloseTo(-50.22, 2);
    expect(a.text).toBe("DELIA: the money in its pools fell 50%, from $18,078 to $9,000 in 10 minutes.");
  });

  it("measures the next drop from where the last alert left off (and the cool-down holds the same kind)", () => {
    const r = pools([18_078, 9_000, 4_000, 1_000]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], ["pool_down"], [], []]);
  });

  it("calls it almost empty when it ends under $100", () => {
    const r = pools([16_659, 12_000, 0.39]);
    const a = r.alerts[2]![0]!;
    expect(a).toMatchObject({ kind: "pool_emptied", windowMinutes: 10 });
    expect(a.text).toBe("DELIA: its pools are almost empty, from $16,659 to $0.39 in 10 minutes.");
  });

  it("a slow fall over more than an hour, pools already under $100, the rule off or a tiny bag: no alert", () => {
    const slow = run(
      Array.from({ length: 16 }, (_, k) =>
        wallet(START + k * 10 * MIN, [token(START + k * 10 * MIN, { pools: 20_000 * 0.92 ** k })]),
      ),
    );
    expect(slow.alerts.flat()).toEqual([]);
    expect(pools([90, 20]).alerts.flat()).toEqual([]);
    expect(pools([18_000, 2_000], { ...ALL, poolDropsByHalf: false }).alerts.flat()).toEqual([]);
    expect(pools([18_000, 2_000], ALL, 0.4).alerts.flat()).toEqual([]);
  });

  it("a repeated CoinGecko reading (same time) is not a new sample", () => {
    const t = token(at(0), { pools: 18_000 });
    const r = run([wallet(at(0), [t]), wallet(at(1), [t]), wallet(at(2), [token(at(2), { pools: 8_000 })])]);
    expect(r.alerts.map((a) => a.length)).toEqual([0, 0, 1]);
    expect(r.alerts[2]![0]!.windowMinutes).toBe(10);
  });
});

describe("% real under the line", () => {
  it("alerts when % real goes from at or above the line to below it, once", () => {
    const r = run([wallet(at(0), [], 72), wallet(at(1), [], 60), wallet(at(2), [], 54.6), wallet(at(3), [], 50)]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], ["pct_real_below"], []]);
    const a = r.alerts[2]![0]!;
    expect(WatchAlert.parse(a)).toEqual(a);
    expect(a).toMatchObject({
      token: null,
      source: "lowtide",
      windowMinutes: 5,
      from: { value: 60, source: "lowtide", from: ["coingecko", "jupiter"] },
      to: { value: 54.6 },
    });
    expect(a.text).toBe(
      "Your wallet is now 54% real, under your 60% line: selling everything now gets about $1,248 of the $2,286 on screen.",
    );
  });

  it("starts below the line: no alert until it has been back above", () => {
    const r = run([wallet(at(0), [], 40), wallet(at(1), [], 41), wallet(at(2), [], 65), wallet(at(3), [], 59)]);
    expect(r.alerts.map((a) => a.length)).toEqual([0, 0, 0, 1]);
  });

  it("a new line starts over; a check that cannot be judged changes nothing; off means off", () => {
    const r = run([wallet(at(0), [], 72), wallet(at(1), [], 65)], { ...ALL, pctRealBelow: 70 });
    expect(r.alerts.flat().map((a) => a.kind)).toEqual(["pct_real_below"]);
    const moved = run([wallet(at(2), [], 65)], { ...ALL, pctRealBelow: 66 }, r.memory);
    expect(moved.alerts.flat()).toEqual([]);
    expect(moved.memory.pct).toMatchObject({ line: 66, below: true });
    expect(run([wallet(at(0), [], 72), wallet(at(1), [], null), wallet(at(2), [], 50)]).alerts.flat()).toHaveLength(1);
    expect(run([wallet(at(0), [], 72), wallet(at(1), [], 50)], { ...ALL, pctRealBelow: null }).alerts.flat()).toEqual(
      [],
    );
  });
});

describe("tokens leave the wallet", () => {
  const other = (k: number, screen = 500) => token(at(k), { as: OTHER, screen });

  it("a token gone for two complete checks in a row alerts once, with the numbers of the last check that saw it", () => {
    const r = run([
      wallet(at(0), [token(at(0)), other(0)]),
      wallet(at(1), [other(1)]),
      wallet(at(2), [other(2)]),
      wallet(at(3), [other(3)]),
    ]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], ["token_left"], []]);
    const a = r.alerts[2]![0]!;
    expect(WatchAlert.parse(a)).toEqual(a);
    expect(a).toMatchObject({
      kind: "token_left",
      example: false,
      address: TEST_WALLET,
      token: TOKEN,
      changePct: null,
      windowMinutes: 10,
      source: "solana_rpc",
    });
    expect(a.from).toEqual({ value: 1520, source: "coingecko", at: iso(at(0)) });
    expect(a.to).toEqual({ value: 0, source: "solana_rpc", at: iso(at(2)) });
    expect(a.text).toBe(
      "DELIA left this wallet. The last check that saw it found 13M DELIA, about $1,520 on screen; now there is none.",
    );
    expect(Object.keys(r.memory.tokens)).toEqual([OTHER.mint]);
  });

  it("one odd answer is not news; a check that did not finish, or whose balances are unknown, changes nothing", () => {
    const r = run([
      wallet(at(0), [token(at(0)), other(0)]),
      wallet(at(1), [other(1)]),
      wallet(at(2), [token(at(2)), other(2)]), // back: it was one bad answer
      wallet(at(3), [other(3)]),
      wallet(at(4), [other(4)], 80, { complete: false }),
      wallet(at(5), [other(5)], 80, { held: null }),
      wallet(at(6), [other(6)]),
    ]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], [], [], [], [], ["token_left"]]);
    expect(r.alerts[6]![0]!.from).toEqual({ value: 1520, source: "coingecko", at: iso(at(2)) });
  });

  it("a token still held but not shown as a row (no price or name this time) has not left", () => {
    const r = run([
      wallet(at(0), [token(at(0)), other(0)]),
      wallet(at(1), [other(1)], 80, { held: [TOKEN.mint] }),
      wallet(at(2), [other(2)], 80, { held: [TOKEN.mint] }),
    ]);
    expect(r.alerts.flat()).toEqual([]);
    expect(r.memory.tokens[TOKEN.mint]).toMatchObject({ gone: 0, screenUsd: 1520 });
  });

  it("a partial decrease is not this alert", () => {
    const r = run(
      [0, 1, 2, 3].map((k) => wallet(at(k), [token(at(k), k ? { screen: 117, raw: "1000000000000" } : {}), other(k)])),
    );
    expect(r.alerts.flat()).toEqual([]);
  });

  it("a bag under $1 at its last check, or the rule off: no alert, and the token is forgotten", () => {
    const leave = (screen: number) => [
      wallet(at(0), [token(at(0), { screen }), other(0)]),
      wallet(at(1), [other(1)]),
      wallet(at(2), [other(2)]),
    ];
    const tiny = run(leave(0.6));
    expect(tiny.alerts.flat()).toEqual([]);
    expect(Object.keys(tiny.memory.tokens)).toEqual([OTHER.mint]);
    expect(run(leave(1520), { ...ALL, tokensLeave: false }).alerts.flat()).toEqual([]);
  });

  it("the same token leaving again waits out the cool-down, then alerts if it is still gone", () => {
    const checks = [wallet(at(0), [token(at(0)), other(0)]), wallet(at(1), [other(1)]), wallet(at(2), [other(2)])];
    checks.push(wallet(at(3), [token(at(3)), other(3)]), wallet(at(4), [other(4)]), wallet(at(5), [other(5)])); // back, then gone again
    const late = at(2) + WATCH_COOL_DOWN_MINUTES * MIN;
    checks.push(wallet(late, [token(late, { as: OTHER, screen: 500 })]));
    const r = run(checks);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], ["token_left"], [], [], [], ["token_left"]]);
  });

  it("native SOL counts like any token when it was a row", () => {
    const sol = { ...testToken(8, "SOL"), mint: "So11111111111111111111111111111111111111112", name: "Wrapped SOL" };
    const r = run([
      wallet(at(0), [token(at(0), { as: sol, screen: 202, raw: "2800000000", decimals: 9 }), other(0)]),
      wallet(at(1), [other(1)]),
      wallet(at(2), [other(2)]),
    ]);
    expect(r.alerts.flat().map((a) => a.text)).toEqual([
      "SOL left this wallet. The last check that saw it found 2.8 SOL, about $202.00 on screen; now there is none.",
    ]);
  });
});

describe("the wallet emptied", () => {
  const full = (k: number) => [
    token(at(k)),
    token(at(k), { as: OTHER, screen: 500 }),
    token(at(k), { as: THIRD, screen: 266 }),
  ];

  it("from at least $10 to under $1 for two complete checks: one wallet alert instead of one per token", () => {
    const dust = (k: number) => [token(at(k), { mint: testToken(9).mint, screen: 0.3 })];
    const r = run([wallet(at(0), full(0)), wallet(at(1), dust(1)), wallet(at(2), dust(2)), wallet(at(3), dust(3))]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], ["wallet_emptied"], []]);
    const a = r.alerts[2]![0]!;
    expect(WatchAlert.parse(a)).toEqual(a);
    expect(a).toMatchObject({
      kind: "wallet_emptied",
      token: null,
      changePct: null,
      windowMinutes: 10,
      source: "lowtide",
    });
    expect(a.from).toEqual({ value: 2286, source: "lowtide", from: ["solana_rpc", "coingecko"], at: iso(at(0)) });
    expect(a.to).toEqual({ value: 0.3, source: "lowtide", from: ["solana_rpc", "coingecko"], at: iso(at(2)) });
    expect(a.text).toBe(
      "This wallet is now empty: it holds under $1 on screen. The check before it emptied found about $2,286 across 3 tokens.",
    );
    // The tokens that left are forgotten with it; nothing alerts again.
    expect(Object.keys(r.memory.tokens)).toEqual([testToken(9).mint]);
    expect(r.memory.wallet).toMatchObject({ empty: true, under: 0 });
  });

  it("under $10 before, an empty start, or the rule off: no wallet alert (token alerts still come)", () => {
    const five = run([wallet(at(0), [token(at(0), { screen: 5 })]), wallet(at(1), []), wallet(at(2), [])]);
    expect(five.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], ["token_left"]]);
    expect(run([wallet(at(0), []), wallet(at(1), []), wallet(at(2), [])]).alerts.flat()).toEqual([]);
    expect(
      run([wallet(at(0), full(0)), wallet(at(1), []), wallet(at(2), [])], { ...ALL, tokensLeave: false }).alerts.flat(),
    ).toEqual([]);
  });

  it("a price outage never reads as empty: a token worth $1 or more that is held without a price leaves it unjudged", () => {
    const unpriced = (k: number) => [token(at(k), { screen: null })];
    const r = run([wallet(at(0), full(0)), wallet(at(1), unpriced(1)), wallet(at(2), unpriced(2))]);
    expect(r.alerts.map((a) => a.map((x) => x.token?.symbol))).toEqual([[], [], ["OTHER", "THIRD"]]);
    expect(r.memory.wallet).toMatchObject({ empty: false, under: 0, before: { usd: 2286 } });
  });

  it("an incomplete check changes nothing; coming back above $1 starts over; the cool-down holds the next one", () => {
    const r = run([
      wallet(at(0), full(0)),
      wallet(at(1), []),
      wallet(at(2), [], 80, { complete: false }),
      wallet(at(3), []),
      wallet(at(4), full(4)), // refilled
      wallet(at(5), []),
      wallet(at(6), []), // emptied again within 6 hours: held back
    ]);
    expect(r.alerts.map((a) => a.map((x) => x.kind))).toEqual([[], [], [], ["wallet_emptied"], [], [], []]);
    const late = at(3) + WATCH_COOL_DOWN_MINUTES * MIN;
    const after = run([wallet(late, [])], ALL, r.memory);
    expect(after.alerts.flat().map((a) => a.kind)).toEqual(["wallet_emptied"]);
  });
});

describe("watches saved before the tokens-leave rule", () => {
  it("read as on, and their memory reads too (no wallet state, tokens without a last sighting)", () => {
    const old = {
      v: 1,
      watchId: "oldwatch-000000000000000001",
      address: TEST_WALLET,
      rules: { noBuyers: true, poolDropsByHalf: false, pctRealBelow: null, quietHours: null },
      enabled: true,
      push: {
        endpoint: "https://fcm.googleapis.com/fcm/send/old",
        keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) },
      },
      createdAt: iso(START),
      lastCheckedAt: iso(START),
      alerts: [],
      memory: {
        tokens: {
          [TOKEN.mint]: {
            sale: "route",
            pending: null,
            lastRoute: null,
            lastNoRoute: null,
            pools: [],
            screenUsd: 1520,
          },
        },
        pct: null,
        sent: {},
      },
    };
    const w = StoredWatch.parse(JSON.parse(JSON.stringify(old)));
    expect(w.rules.tokensLeave).toBe(true);
    expect(w.memory.wallet).toBeNull();
    expect(w.memory.tokens[TOKEN.mint]).toMatchObject({ last: null, gone: 0, screenUsd: 1520 });
    // A token with no last sighting cannot say what left: it is forgotten quietly. The next one seen alerts as usual.
    const r = run(
      [
        wallet(at(1), [token(at(1), { as: OTHER, screen: 500 })]),
        wallet(at(2), [token(at(2), { as: OTHER, screen: 500 })]),
      ],
      w.rules,
      w.memory,
    );
    expect(r.alerts.flat()).toEqual([]);
    expect(Object.keys(r.memory.tokens)).toEqual([OTHER.mint]);
    expect(WatchMemorySchema.parse(r.memory)).toEqual(r.memory);
  });
});

describe("what a report says to the rules", () => {
  it("reads tokens, the full sale and pool totals; judges % real only on a complete, well-quoted report", () => {
    const report = testReport([testHolding(1, 100, 99), testHolding(2, 50, null)]);
    const pools = new Map([[testToken(1).mint, { usd: 5_000, at: START }]]);
    const seen = seenIn(report, pools, START);
    expect(
      seen.tokens.map((t) => [t.token.symbol, t.sale?.kind, t.sale?.gets.value, t.screen?.value, t.pools?.usd ?? null]),
    ).toEqual([
      ["TST1", "route", 99, 100, 5_000],
      ["TST2", "no_route", 0, 50, null],
    ]);
    expect(seen.pctReal?.value).toBeCloseTo(66, 0);
    expect(seen.complete).toBe(true);
    expect(seen.tokens[0]!.amount).toEqual({
      raw: report.holdings[0]!.amount.raw,
      decimals: report.holdings[0]!.amount.decimals,
    });
    const partial = { ...report, progress: { ...report.progress, complete: false } };
    expect(seenIn(partial, pools, START).pctReal).toBeNull();
    expect(seenIn(partial, pools, START).complete).toBe(false);
    // The balances read: every mint held (rows it could not show too, plus its own rows); unknown without them.
    expect(seen.held).toBeNull();
    expect(seenIn(report, pools, START, new Set([testToken(3).mint])).held!.sort()).toEqual(
      [testToken(1).mint, testToken(2).mint, testToken(3).mint].sort(),
    );
  });
});

describe("quiet hours (UTC)", () => {
  const t = (hhmm: string) => Date.parse(`2026-12-03T${hhmm}:00.000Z`);
  it("from inclusive, to exclusive, across midnight; from = to is none", () => {
    const night = { from: "22:00", to: "07:00", timeZone: "UTC" } as const;
    expect(["22:00", "23:59", "00:00", "06:59"].map((h) => inQuietHours(night, t(h)))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(["07:00", "12:00", "21:59"].map((h) => inQuietHours(night, t(h)))).toEqual([false, false, false]);
    const lunch = { from: "12:00", to: "13:30", timeZone: "UTC" } as const;
    expect(["11:59", "12:00", "13:29", "13:30"].map((h) => inQuietHours(lunch, t(h)))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(inQuietHours({ from: "08:00", to: "08:00", timeZone: "UTC" }, t("08:00"))).toBe(false);
    expect(inQuietHours(null, t("03:00"))).toBe(false);
  });
});

describe("alert lists and words", () => {
  it("keeps the newest 20, newest first", () => {
    const mk = (k: number) => ({ id: `al_k${k}` }) as WatchAlert;
    const list = withNewAlerts(
      Array.from({ length: 19 }, (_, k) => mk(18 - k)),
      [mk(19), mk(20)],
    );
    expect(list.map((a) => a.id).slice(0, 3)).toEqual(["al_k20", "al_k19", "al_k18"]);
    expect(list).toHaveLength(20);
  });

  it("says minutes and hours plainly", () => {
    expect([1, 50, 60, 120, 3000].map(minutesWords)).toEqual([
      "1 minute",
      "50 minutes",
      "one hour",
      "2 hours",
      "2 days",
    ]);
  });

  it("alert texts carry no advice words, never say safe, and never guess why tokens left", () => {
    const r = run([
      wallet(at(0), [token(at(0), { pools: 18_000 }), token(at(0), { as: OTHER, screen: 500 })], 72),
      wallet(at(1), [token(at(1), { noRoute: true, pools: 5_000 })], 50),
      wallet(at(2), [token(at(2), { noRoute: true, pools: 50 })], 50),
      wallet(at(3), []),
      wallet(at(4), []),
    ]);
    const kinds = r.alerts.flat().map((a) => a.kind);
    expect(kinds).toEqual(
      expect.arrayContaining(["no_buyers", "pool_emptied", "pct_real_below", "token_left", "wallet_emptied"]),
    );
    for (const s of r.alerts.flat().map((a) => a.text)) {
      expect(s).not.toMatch(/\bsafe|\bbuy now\b|\byou should\b|\bshould\b|\brecommend|\bguarantee|\bsell now\b/i);
      expect(s).not.toMatch(/hack|drain|stolen|scam|wasn.t you|suspicious/i);
    }
  });
});
