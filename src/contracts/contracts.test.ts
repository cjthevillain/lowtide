import { describe, expect, it } from "vitest";
import {
  API_ERROR_STATUS,
  ATTRIBUTION,
  CROSS_CHECK_LINE_PCT,
  CROSS_CHECK_MIN_BAG_USD,
  CROSS_CHECK_PROBE_USD,
  CROSS_CHECK_RULE_PARTS,
  ApiErrorBody,
  EXAMPLE_ADDRESS,
  EXIT_DOOR_LABEL,
  GAP_LABEL,
  Health,
  PRICE_LAG_NOTE,
  PctReal,
  RawAmount,
  RoundTripCheck,
  STATUS_LABEL,
  SCREEN_ABOVE_SMALL_SALE_LABEL,
  STATUS_MEANING,
  SharePayload,
  SolanaAddress,
  SourceHealth,
  TokenDetail,
  TokenInfo,
  UNKNOWN_NOTE,
  Usd,
  WalletAddress,
  WalletReport,
  WatchAlert,
  findBlankLabels,
  findNonFinite,
  pctRealOf,
  sharePctOf,
  worstSource,
  type ApiError,
  Holding,
  type RoundTripCheck as RoundTripCheckT,
  type TokenDetail as TokenDetailT,
  type WalletReport as WalletReportT,
} from "./index";
import { SNAP, T0, T1, TEST_WALLET, testHolding, testReport, testToken } from "./test-factory";

type CleanupKnown = Extract<WalletReportT["cleanup"], { emptyAccounts: number }>;

const clone = <T>(x: T): T => structuredClone(x);
const issues = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => i.message);

describe("primitives", () => {
  it("accepts Solana addresses and rejects everything else", () => {
    expect(SolanaAddress.safeParse("So11111111111111111111111111111111111111112").success).toBe(true);
    expect(SolanaAddress.safeParse(TEST_WALLET).success).toBe(true);
    for (const bad of [
      "",
      "abc",
      "0OIl" + "x".repeat(40),
      EXAMPLE_ADDRESS,
      "So1111111111111111111111111111111111111111",
    ]) {
      expect(SolanaAddress.safeParse(bad).success, bad).toBe(false);
    }
    expect(WalletAddress.safeParse(EXAMPLE_ADDRESS).success).toBe(true);
  });

  it("keeps raw amounts as BigInt-safe strings within u64", () => {
    expect(RawAmount.safeParse("18446744073709551615").success).toBe(true);
    expect(RawAmount.safeParse("18446744073709551616").success).toBe(false);
    expect(RawAmount.safeParse("01").success).toBe(false);
    expect(RawAmount.safeParse("1.5").success).toBe(false);
    expect(RawAmount.safeParse(5).success).toBe(false);
  });

  it("unknown is { value: null, reason }, never 0, and every known number has a source and a time", () => {
    expect(Usd.safeParse({ value: null, reason: "timeout", source: "jupiter", at: T1 }).success).toBe(true);
    expect(Usd.safeParse({ value: 0, reason: "timeout" }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5 }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5, source: "coingecko" }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5, source: "coingecko", at: "2026-12-02 14:01" }).success).toBe(false);
    expect(Usd.safeParse({ value: 12.5, source: "coingecko", at: "2026-12-02T14:01:00+01:00" }).success).toBe(false);
    // A derived number lists its inputs.
    expect(Usd.safeParse({ value: 1, source: "lowtide", at: T1 }).success).toBe(false);
    expect(Usd.safeParse({ value: 1, source: "lowtide", from: ["coingecko"], at: T1 }).success).toBe(true);
  });

  it("rejects NaN and infinity in numbers", () => {
    expect(Usd.safeParse({ value: Number.NaN, source: "coingecko", at: T0 }).success).toBe(false);
    expect(Usd.safeParse({ value: Infinity, source: "coingecko", at: T0 }).success).toBe(false);
    expect(findNonFinite({ a: [1, { b: Number.NaN }] })).toEqual([{ path: ["a", 1, "b"], message: "number is NaN" }]);
  });

  it("% real over 100 is capped at 100 with the price-lag flag", () => {
    const p = pctRealOf(105, 100, T1);
    expect(p).toMatchObject({ value: 100, priceLag: true });
    expect(p.value !== null && p.raw).toBeCloseTo(105);
    expect(PctReal.safeParse(p).success).toBe(true);
    expect(PctReal.safeParse({ ...p, priceLag: false }).success).toBe(false);
    expect(PctReal.safeParse({ ...p, value: 105 }).success).toBe(false);
    expect(pctRealOf(72, 100, T1)).toMatchObject({ value: 72, raw: 72, priceLag: false });
    expect(pctRealOf(5, 0, T1)).toMatchObject({ value: null, reason: "not_applicable" });
  });
});

describe("WalletReport", () => {
  it("parses a consistent report", () => {
    const r = WalletReport.safeParse(testReport());
    expect(issues(r)).toEqual([]);
  });

  it("rows must sum to the totals", () => {
    const r = testReport();
    r.totals.onScreenUsd = { value: 171, source: "lowtide", from: ["coingecko"], at: T1 };
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/rows sum to the on-screen total/);
    const s = testReport();
    s.totals.ifSoldNowUsd = { value: 1, source: "lowtide", from: ["jupiter"], at: T1 };
    expect(issues(WalletReport.safeParse(s)).join("\n")).toMatch(/rows sum to the if-sold-now total/);
  });

  it("the breakdown must sum to the gap", () => {
    const r = testReport();
    r.totals.gap.priceSlipsUsd = { value: 1, source: "lowtide", from: ["jupiter"], at: T1 };
    const msgs = issues(WalletReport.safeParse(r)).join("\n");
    expect(msgs).toMatch(/breakdown sums to the gap/);
    expect(msgs).toMatch(/price-slips part/);
  });

  it("the gap splits into price slips (routed rows) and no buyers (no-route rows)", () => {
    const r = WalletReport.parse(testReport());
    // Rows: 100 -> 99 (sells in full), 50 -> 30 (price slips), 20 -> no route.
    expect(r.totals.gap.totalUsd.value).toBeCloseTo(41);
    expect(r.totals.gap.priceSlipsUsd.value).toBeCloseTo(21);
    expect(r.totals.gap.noBuyersUsd.value).toBeCloseTo(20);
    expect(r.totals.pctReal.value).toBeCloseTo((129 / 170) * 100);
    expect(r.holdings.map((h) => h.status)).toEqual(["sells_in_full", "price_slips", "no_buyers"]);
  });

  it("rows of one report share one snapshot id", () => {
    const r = testReport();
    r.holdings[1]!.snapshotId = "snap_other_0001";
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/shares the report snapshot id/);
  });

  it("no blank labels", () => {
    const r = testReport();
    r.holdings[0]!.token.symbol = "   ";
    expect(WalletReport.safeParse(r).success).toBe(false);
    expect(findBlankLabels({ rows: [{ name: " " }] })).toEqual([{ path: ["rows", 0, "name"], message: "blank label" }]);
  });

  it("errors stay separate from no buyers", () => {
    const base = testReport();
    const h = clone(base.holdings[1]!);
    h.quote = { kind: "error", source: "jupiter", at: T1, error: "rate_limited", message: null };
    h.feesInQuote = null;
    // A failed quote is NOT no buyers and NOT a 0.
    const asNoBuyers: Holding = { ...h, status: "no_buyers", sellNowUsd: { value: 0, source: "jupiter", at: T1 } };
    const msgs = issues(WalletReport.safeParse(testReport([base.holdings[0]!, asNoBuyers]))).join("\n");
    expect(msgs).toMatch(/never a status like No buyers/);
    expect(msgs).toMatch(/unknown sell value, not 0/);
    // The right way: unavailable, unknown value, out of the totals.
    const right: Holding = {
      ...h,
      status: "unavailable",
      sellNowUsd: { value: null, reason: "rate_limited", source: "jupiter", at: T1 },
      lostUsd: { value: null, reason: "rate_limited" },
      pctReal: { value: null, reason: "rate_limited" },
      exitDoor: { kind: "unknown", reason: "rate_limited" },
      inTotals: false,
      notInTotalsReason: "quote_failed",
    };
    expect(issues(WalletReport.safeParse(testReport([base.holdings[0]!, right])))).toEqual([]);
  });

  it("no route is a measured 0 from Jupiter", () => {
    const r = testReport();
    r.holdings[2]!.sellNowUsd = { value: null, reason: "source_error" };
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/no route means the sale pays 0/);
  });

  it("status words follow the 95% line", () => {
    const r = testReport();
    r.holdings[1]!.status = "sells_in_full"; // 60% real
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/Sells in full needs 95% or more/);
  });

  it("the example basket uses the placeholder address and the example label, and only it", () => {
    const r = testReport();
    r.address = EXAMPLE_ADDRESS;
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(
      /example placeholder address and the example label go together/,
    );
    const s = testReport();
    s.holdings[0]!.amount.source = "example";
    expect(issues(WalletReport.safeParse(s)).join("\n")).toMatch(/example amounts appear only in the example basket/);
    const ok = testReport();
    ok.address = EXAMPLE_ADDRESS;
    ok.example = { label: "Example basket, real quotes recorded 2 Dec 2026 14:01 UTC", recordedAt: T1 };
    ok.holdings.forEach((h) => (h.amount.source = "example"));
    expect(issues(WalletReport.safeParse(ok))).toEqual([]);
    // The live basket's label says "example" without starting with it.
    ok.example = { label: "Real tokens, live quotes, example amounts.", recordedAt: null };
    expect(issues(WalletReport.safeParse(ok))).toEqual([]);
    ok.example = { label: "Basket", recordedAt: T1 };
    expect(WalletReport.safeParse(ok).success).toBe(false);
  });

  it("counts match the rows and each token appears once", () => {
    const r = testReport();
    r.totals.counts.byStatus.dead = 1;
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/status count matches the rows/);
    const d = testReport([testHolding(1, 10, 9), testHolding(1, 10, 9)]);
    expect(issues(WalletReport.safeParse(d)).join("\n")).toMatch(/each token appears once/);
  });

  it("clean-up lists accounts that add up to the reclaimable rent, each once", () => {
    const r = testReport();
    const acct = (n: number, lamports: string) => ({
      account: testToken(n).mint,
      mint: testToken(n + 1).mint,
      symbol: null,
      tokenProgram: "spl_token" as const,
      lamports,
    });
    const cleanup: CleanupKnown = {
      emptyAccounts: 2,
      frozenSkipped: 0,
      reclaimableLamports: "4078560",
      source: "solana_rpc" as const,
      at: T0,
      accounts: [acct(20, "2039280"), acct(22, "2039280")],
      closableAccounts: 2,
      closableLamports: "4078560",
      closableUsd: { value: null, reason: "no_price" as const },
    };
    r.cleanup = cleanup;
    expect(issues(WalletReport.safeParse(r))).toEqual([]);
    cleanup.accounts![1]!.lamports = "1";
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/add up to the reclaimable rent/);
    cleanup.accounts = [acct(20, "2039280"), acct(20, "2039280")];
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/listed once/);
    cleanup.accounts = [acct(20, "2039280")]; // fewer listed than there are: no sum to check
    expect(issues(WalletReport.safeParse(r))).toEqual([]);
    // Withheld transfer fees are a Token-2022 thing only.
    cleanup.accounts = [{ ...acct(20, "2039280"), tokenProgram: "token_2022", hasWithheldFees: true }];
    expect(issues(WalletReport.safeParse(r))).toEqual([]);
    cleanup.accounts = [{ ...acct(20, "2039280"), hasWithheldFees: true }];
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/only Token-2022 accounts withhold/);
  });

  it("closable accounts are the ones a plain close can close: every listed account without withheld fees", () => {
    const r = testReport();
    const acct = (n: number, lamports: string, held: boolean) => ({
      account: testToken(n).mint,
      mint: testToken(n + 1).mint,
      symbol: null,
      tokenProgram: "token_2022" as const,
      lamports,
      hasWithheldFees: held,
    });
    const cleanup = {
      emptyAccounts: 2,
      frozenSkipped: 0,
      reclaimableLamports: "4113520",
      source: "solana_rpc" as const,
      at: T0,
      accounts: [acct(20, "2074240", true), acct(22, "2039280", false)],
      closableAccounts: 1,
      closableLamports: "2039280",
      closableUsd: {
        value: 0.47,
        source: "lowtide" as const,
        from: ["solana_rpc" as const, "coingecko" as const],
        at: T0,
      },
    };
    r.cleanup = cleanup;
    expect(issues(WalletReport.safeParse(r))).toEqual([]);
    cleanup.closableLamports = "4113520";
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/listed ones without withheld fees/);
    cleanup.closableAccounts = 3;
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/some of the empty accounts/);
  });

  it("a row's loss is on screen minus sell now, unknown when either is", () => {
    const r = testReport([testHolding(1, 10, 9)]);
    expect(issues(WalletReport.safeParse(r))).toEqual([]);
    r.holdings[0]!.lostUsd = { value: 0.5, source: "lowtide", from: ["jupiter"], at: T1 };
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/lostUsd is onScreenUsd minus sellNowUsd/);
  });

  it("the running figures come exactly with a partial report", () => {
    const r = testReport();
    r.partialTotals = {
      onScreenUsd: { value: null, reason: "pending" },
      ifSoldNowUsd: { value: null, reason: "pending" },
      pctReal: { value: null, reason: "pending" },
    };
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/exactly while the report is partial/);
  });

  it("every quote falls inside the quote window", () => {
    const r = testReport();
    r.quotedTo = T0;
    r.quotedFrom = T0;
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/outside the quote window/);
  });
});

describe("lookalikes", () => {
  const asLookalike = (ref: Holding["lookalikeOf"]) => {
    const r = testReport();
    r.holdings[1]!.status = "lookalike";
    r.holdings[1]!.lookalikeOf = ref;
    r.totals.counts.byStatus.price_slips -= 1;
    r.totals.counts.byStatus.lookalike += 1;
    return r;
  };
  it("may copy a coin with no Solana mint, named by its CoinGecko id", () => {
    expect(
      issues(
        WalletReport.safeParse(asLookalike({ mint: null, symbol: "BTC", name: "Bitcoin", coingeckoId: "bitcoin" })),
      ),
    ).toEqual([]);
    expect(
      issues(WalletReport.safeParse(asLookalike({ mint: null, symbol: "BTC", name: "Bitcoin" }))).join("\n"),
    ).toMatch(/names the coin/);
    expect(
      issues(WalletReport.safeParse(asLookalike({ mint: testToken(9).mint, symbol: "JUP", name: "Jupiter" }))),
    ).toEqual([]);
  });
  it("a token is never a lookalike of itself", () => {
    const r = asLookalike({ mint: null, symbol: "X", name: "X", coingeckoId: "x" });
    r.holdings[1]!.lookalikeOf = { mint: r.holdings[1]!.token.mint, symbol: "X", name: "X", coingeckoId: "x" };
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/never a lookalike of itself/);
  });
});

describe("cross-check v2: on screen is always the CoinGecko price, the probe only flags", () => {
  const at = T1;
  const withCheck = (cc: Holding["crossCheck"], flag: boolean) => {
    const r = testReport();
    const h = r.holdings[1]!; // price $1 on CoinGecko
    h.crossCheck = cc;
    h.screenAboveSmallSale = flag;
    return r;
  };

  it("a screen price more than 10% above the probe is flagged, and the flag is set exactly then", () => {
    const cc = {
      kind: "screen_above",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 0.5,
      diffPct: -50,
      at,
      probeUsd: 1,
      abovePct: 100,
    } as const;
    expect(issues(WalletReport.safeParse(withCheck(cc, true)))).toEqual([]);
    expect(issues(WalletReport.safeParse(withCheck(cc, false))).join("\n")).toMatch(/flag is set exactly/);
    const agree = {
      kind: "agree",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 0.95,
      diffPct: -5,
      at,
      probeUsd: 1,
    } as const;
    expect(issues(WalletReport.safeParse(withCheck(agree, false)))).toEqual([]);
    expect(issues(WalletReport.safeParse(withCheck(agree, true))).join("\n")).toMatch(/flag is set exactly/);
  });

  it("the kind must follow the two prices (10% above the lower one), with abovePct", () => {
    const wrongKind = { kind: "agree", coingeckoUnitUsd: 1, smallQuoteUnitUsd: 0.5, diffPct: -50, at } as const;
    expect(issues(WalletReport.safeParse(withCheck(wrongKind, false))).join("\n")).toMatch(/make this "screen_above"/);
    const wrongPct = {
      kind: "screen_above",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 0.5,
      diffPct: -50,
      at,
      probeUsd: 1,
      abovePct: 50,
    } as const;
    expect(issues(WalletReport.safeParse(withCheck(wrongPct, true))).join("\n")).toMatch(/abovePct/);
    const nothing = {
      kind: "screen_above",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 0,
      diffPct: -100,
      at,
      probeUsd: 1,
      abovePct: null,
    } as const;
    expect(issues(WalletReport.safeParse(withCheck(nothing, true)))).toEqual([]);
    const behind = {
      kind: "quote_above",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 1.2,
      diffPct: 20,
      at,
      probeUsd: 1,
      abovePct: 20,
    } as const;
    expect(issues(WalletReport.safeParse(withCheck(behind, false)))).toEqual([]);
  });

  it("a bag worth under $1 on screen is never flagged (its whole sale is the probe)", () => {
    const cc = {
      kind: "screen_above",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 0.5,
      diffPct: -50,
      at,
      probeUsd: 0.5,
      abovePct: 100,
    } as const;
    const tiny = { ...testHolding(2, 0.5, 0.25), crossCheck: cc, screenAboveSmallSale: true };
    expect(issues(Holding.safeParse(tiny)).join("\n")).toMatch(/never flagged/);
    const notChecked = {
      ...testHolding(2, 0.5, 0.25),
      crossCheck: { kind: "not_checked", reason: "not_applicable" } as const,
    };
    expect(issues(Holding.safeParse(notChecked))).toEqual([]);
  });

  it("the cross-check compares the row’s own CoinGecko price", () => {
    const other = { kind: "agree", coingeckoUnitUsd: 2, smallQuoteUnitUsd: 2, diffPct: 0, at, probeUsd: 1 } as const;
    expect(issues(WalletReport.safeParse(withCheck(other, false))).join("\n")).toMatch(/own CoinGecko price/);
  });

  it('"disagree" (show the lower price) and a screen price from anywhere but CoinGecko are rejected', () => {
    const v1 = {
      kind: "disagree",
      coingeckoUnitUsd: 1,
      smallQuoteUnitUsd: 0.5,
      diffPct: -50,
      at,
      shown: "lower",
    } as const;
    expect(issues(WalletReport.safeParse(withCheck(v1, false))).join("\n")).toMatch(/no longer used/);
    const r = testReport();
    r.holdings[1]!.priceUsd = { value: 1, source: "jupiter", at };
    expect(issues(WalletReport.safeParse(r)).join("\n")).toMatch(/always the CoinGecko price/);
  });
});

function testDetail(): TokenDetailT {
  const report = testReport();
  const holding = report.holdings[1]!;
  const point = (pct: number, sizeUsd: number, received: number) => ({
    sizeRaw: String(sizeUsd * 1e6),
    sizeUsd,
    pctOfBag: pct,
    outcome: "quoted" as const,
    receivedUsd: received,
    pctReceived: (received / sizeUsd) * 100,
    at: T1,
  });
  return {
    kind: "token_detail",
    schemaVersion: 1,
    snapshotId: SNAP,
    snapshotAt: T1,
    address: TEST_WALLET,
    example: null,
    token: holding.token,
    holding,
    price: { usd: holding.priceUsd, change24hPct: holding.change24hPct },
    curve: {
      snapshotId: SNAP,
      source: "jupiter",
      line: 95,
      points: [point(10, 5, 4.9), point(50, 25, 20), point(100, 50, 30)],
      at: T1,
    },
    tiles: [
      {
        id: "pool_size",
        label: "Money to sell into",
        value: { value: 36500, source: "coingecko", at: T0 },
        unit: "usd",
      },
    ],
    reasons: [],
    freshness: report.freshness,
    sourceHealth: [],
    attribution: ATTRIBUTION,
  };
}

describe("TokenDetail", () => {
  it("only the Pool size tile can say its pool did not trade", () => {
    const d = testDetail();
    d.tiles = [
      {
        id: "pool_size",
        label: "Money to sell into",
        value: { value: 22.93, source: "coingecko", at: T0 },
        unit: "usd",
        idle: true,
      },
    ];
    expect(issues(TokenDetail.safeParse(d))).toEqual([]);
    d.tiles = [
      {
        id: "volume_24h",
        label: "24h volume",
        value: { value: 0, source: "coingecko", at: T0 },
        unit: "usd",
        idle: true,
      },
    ];
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/only the pool size tile/);
  });

  it("parses, and the curve goes up in size", () => {
    expect(issues(TokenDetail.safeParse(testDetail()))).toEqual([]);
    const d = testDetail();
    if ("points" in d.curve) d.curve.points.reverse();
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/curve sizes go up/);
  });

  it("only a quoted point has a minimum out and a route, and the minimum is not above the quote", () => {
    const step = {
      venue: "Whirlpool",
      pool: testToken(30).mint,
      inMint: testToken(2).mint,
      outMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      inSymbol: "TST2",
      outSymbol: "USDC",
      inAmountRaw: "5000000",
      outAmountRaw: "4900000",
      percent: 100,
    };
    const min = (usd: number) => ({
      raw: String(Math.round(usd * 1e6)),
      mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      decimals: 6,
      usd,
      slippageBps: 50,
    });
    const d = testDetail();
    if (!("points" in d.curve)) throw new Error("no curve");
    d.curve.points[0] = { ...d.curve.points[0]!, minReceived: min(4.87), route: [step] };
    expect(issues(TokenDetail.safeParse(d))).toEqual([]);
    d.curve.points[0] = { ...d.curve.points[0]!, minReceived: min(5.5) };
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/minimum out is not more than the quote/);
    d.curve.points[0] = {
      ...d.curve.points[0]!,
      outcome: "error",
      receivedUsd: null,
      pctReceived: null,
      minReceived: min(1),
      route: [step],
    };
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/only a quoted point/);
  });

  it("a quoted point may carry the fees inside its quote; other points never do", () => {
    const d = testDetail();
    if (!("points" in d.curve)) throw new Error("no curve");
    const p = d.curve.points[0]!;
    const fees = {
      poolFeeUsd: 0.02,
      poolFeeLegs: { withFee: 1, total: 2 },
      transferFeeUsd: 1.21,
      transferFeeCapRaw: "5000000",
    };
    d.curve.points[0] = { ...p, ...fees };
    expect(issues(TokenDetail.safeParse(d))).toEqual([]);
    d.curve.points[0] = { ...p, poolFeeUsd: null, poolFeeLegs: null, transferFeeUsd: null, transferFeeCapRaw: null };
    expect(issues(TokenDetail.safeParse(d))).toEqual([]);
    d.curve.points[0] = { ...p, poolFeeUsd: 0.02, poolFeeLegs: { withFee: 0, total: 2 } };
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/at least one leg that lists one/);
    d.curve.points[0] = { ...p, poolFeeLegs: { withFee: 3, total: 2 } };
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/no more legs with a fee than legs/);
    d.curve.points[0] = { ...p, outcome: "no_route", receivedUsd: 0, pctReceived: 0, transferFeeUsd: 0 };
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/only a quoted point carries the fees/);
  });

  it("a failed curve point is a gap, not a zero", () => {
    const d = testDetail();
    if ("points" in d.curve)
      d.curve.points[1] = { ...d.curve.points[1]!, outcome: "error", receivedUsd: 0, pctReceived: 0 };
    expect(TokenDetail.safeParse(d).success).toBe(false);
  });

  it("the row and the curve share the snapshot", () => {
    const d = testDetail();
    if ("points" in d.curve) d.curve.snapshotId = "snap_other_0001";
    expect(issues(TokenDetail.safeParse(d)).join("\n")).toMatch(/curve shares the snapshot id/);
  });
});

function testRoundTrip(): RoundTripCheckT {
  const token = testToken(9);
  const row = (put: number, back: number | null) => ({
    putInUsd: put,
    buy: { kind: "not_quoted" as const, reason: "not_implemented" as const },
    sell: { kind: "not_quoted" as const, reason: "not_implemented" as const },
    backOutUsd:
      back === null
        ? { value: null, reason: "not_implemented" as const }
        : { value: back, source: "jupiter" as const, at: T1 },
    comesBackPct:
      back === null
        ? { value: null, reason: "not_implemented" as const }
        : { value: (back / put) * 100, source: "lowtide" as const, from: ["jupiter" as const], at: T1 },
    lossUsd:
      back === null
        ? { value: null, reason: "not_implemented" as const }
        : { value: put - back, source: "lowtide" as const, from: ["jupiter" as const], at: T1 },
  });
  return {
    kind: "round_trip_check",
    schemaVersion: 1,
    snapshotId: SNAP,
    snapshotAt: T1,
    token,
    assumption: "if the price stays the same",
    selectedUsd: 500,
    rows: [row(50, 48), row(100, 96), row(500, 460), row(1000, null)],
    reasons: [],
    sourceHealth: [],
    attribution: ATTRIBUTION,
  };
}

describe("RoundTripCheck", () => {
  it("parses and keeps the assumption wording", () => {
    expect(issues(RoundTripCheck.safeParse(testRoundTrip()))).toEqual([]);
    expect(RoundTripCheck.safeParse({ ...testRoundTrip(), assumption: "guaranteed" }).success).toBe(false);
  });
  it("comes back % matches back out / put in, and the selected amount is a row", () => {
    const c = testRoundTrip();
    c.rows[0]!.comesBackPct = { value: 99, source: "lowtide", from: ["jupiter"], at: T1 };
    c.selectedUsd = 250;
    const msgs = issues(RoundTripCheck.safeParse(c)).join("\n");
    expect(msgs).toMatch(/comes back % is back out/);
    expect(msgs).toMatch(/selected amount is one of the rows/);
  });
  it("Dead or No buyers only when the selected amount found no route", () => {
    const c = testRoundTrip();
    expect(issues(RoundTripCheck.safeParse({ ...c, noRouteStatus: "dead" })).join("\n")).toMatch(
      /only when the selected amount found no route/,
    );
    const row = c.rows[2]!;
    row.buy = {
      kind: "no_route",
      source: "jupiter",
      at: T1,
      inMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      inAmountRaw: "500000000",
    };
    row.backOutUsd = { value: null, reason: "not_applicable" };
    row.comesBackPct = { value: null, reason: "not_applicable" };
    row.lossUsd = { value: null, reason: "not_applicable" };
    expect(issues(RoundTripCheck.safeParse({ ...c, noRouteStatus: "no_buyers" }))).toEqual([]);
    expect(RoundTripCheck.safeParse({ ...c, noRouteStatus: "gone" }).success).toBe(false);
  });
});

describe("TokenInfo", () => {
  const fresh = (source: "coingecko" | "solana_rpc") =>
    ({ source, fetchedAt: T1, targetTtlSec: 60, state: "live" }) as const;
  const cg = (value: number) => ({ value, source: "coingecko", at: T1 }) as const;
  const poolAt = (n: number, reserve: number) => ({
    address: testToken(50 + n).mint,
    name: `TST / SOL ${n}`,
    dex: "orca",
    reserveUsd: cg(reserve),
    volume24hUsd: cg(10),
    createdAt: T0,
    feePct: null,
  });
  const info = () => ({
    kind: "token_info",
    schemaVersion: 1,
    at: T1,
    token: testToken(1),
    price: { usd: cg(0.5), change24hPct: cg(-2) },
    pools: {
      count: cg(5),
      countCapped: false,
      totalReserveUsd: cg(1000),
      volume24hUsd: cg(40),
      top: [poolAt(1, 600), poolAt(2, 300), poolAt(3, 50)],
    },
    lookalikeOf: null,
    transferFeeBps: { value: 0, source: "solana_rpc", at: T1 },
    reasons: [],
    freshness: { coingecko: fresh("coingecko"), solana_rpc: fresh("solana_rpc") },
    sourceHealth: [],
    attribution: ATTRIBUTION,
  });
  it("parses, with at most three pools, largest first, each once", () => {
    expect(TokenInfo.safeParse(info()).success).toBe(true);
    const i = info();
    i.pools.top.reverse();
    expect(issues(TokenInfo.safeParse(i)).join("\n")).toMatch(/largest reserve down/);
    const four = info();
    four.pools.top.push(poolAt(4, 10));
    expect(TokenInfo.safeParse(four).success).toBe(false);
    const twice = info();
    twice.pools.top[1] = { ...twice.pools.top[0]!, reserveUsd: cg(600) };
    expect(issues(TokenInfo.safeParse(twice)).join("\n")).toMatch(/each pool once/);
    expect(issues(TokenInfo.safeParse({ ...info(), pools: { ...info().pools, count: cg(2) } })).join("\n")).toMatch(
      /among the pools counted/,
    );
    expect(issues(TokenInfo.safeParse({ ...info(), pools: { ...info().pools, count: cg(20) } })).join("\n")).toMatch(
      /countCapped/,
    );
    expect(
      TokenInfo.safeParse({ ...info(), pools: { ...info().pools, count: cg(20), countCapped: true } }).success,
    ).toBe(true);
  });
  it("an unknown price is not available, never 0; the price is CoinGecko’s; never a lookalike of itself", () => {
    expect(
      TokenInfo.safeParse({
        ...info(),
        price: {
          usd: { value: null, reason: "not_listed", source: "coingecko" },
          change24hPct: { value: null, reason: "not_listed" },
        },
      }).success,
    ).toBe(true);
    expect(
      issues(
        TokenInfo.safeParse({ ...info(), price: { ...info().price, usd: { value: 0.5, source: "jupiter", at: T1 } } }),
      ).join("\n"),
    ).toMatch(/CoinGecko’s/);
    const self = { mint: testToken(1).mint, symbol: "TST1", name: "Test", coingeckoId: "tst" };
    expect(issues(TokenInfo.safeParse({ ...info(), lookalikeOf: self })).join("\n")).toMatch(/lookalike of itself/);
  });
  it("the verdict's count matches its lines: one line for each check that stands out (test data)", () => {
    const ids = ["pool_age", "price_24h", "top10", "creator", "lookalike", "transfer_tax", "authorities"] as const;
    const checks = ids.map((id) => ({
      id,
      label: id,
      value: id === "authorities" ? "Can make more, can freeze" : "calm",
      standsOut: id === "authorities",
      source: id === "authorities" ? "solana_rpc" : "coingecko",
    }));
    const rpcLine = (code: string, text: string) => ({ code, tone: "warn", text, source: "solana_rpc", at: T1 });
    const one = {
      ...info(),
      reasons: [rpcLine("mint_freeze_authority", "Someone can still mint more and freeze accounts.")],
      verdict: { checks, standsOut: 1 },
    };
    expect(TokenInfo.safeParse(one).success).toBe(true);
    const two = {
      ...one,
      reasons: [rpcLine("mint_authority", "Someone can still mint more."), rpcLine("freeze_authority", "Freeze.")],
    };
    expect(issues(TokenInfo.safeParse(two)).join("\n")).toMatch(/exactly one line/);
  });
});

describe("SharePayload", () => {
  const share = {
    kind: "share",
    schemaVersion: 1,
    pctReal: 72,
    priceLag: false,
    tokenCount: 11,
    snapshotAt: T1,
    example: false,
    attribution: ATTRIBUTION,
  };
  it("carries a percentage only: amounts or an address are rejected", () => {
    expect(SharePayload.safeParse(share).success).toBe(true);
    expect(SharePayload.safeParse({ ...share, onScreenUsd: 12014.85 }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, address: TEST_WALLET }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, pctReal: 72.4 }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, pctReal: 104 }).success).toBe(false);
  });

  it("carries the biggest leak as percentages and one plain symbol: an amount, a link or a bad signature fails", () => {
    const leak = { symbol: "TED", gapSharePct: 90, status: "dead", tokenPctReal: 0, sig: "3f9a1c07e2b4d685" };
    expect(SharePayload.safeParse({ ...share, leak }).success).toBe(true);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, symbol: null } }).success).toBe(true);
    expect(SharePayload.safeParse({ ...share, leak: null }).success).toBe(true);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, lossUsd: 401.74 } }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, symbol: "x.co/a?b" } }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, symbol: "咪豆" } }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, symbol: "THIRTEENCHARS" } }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, gapSharePct: 39 } }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, status: "lookalike" } }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, sig: "3F9A1C07E2B4D685" } }).success).toBe(false);
    expect(SharePayload.safeParse({ ...share, leak: { ...leak, sig: "3f9a1c07" } }).success).toBe(false);
  });

  it("the report’s own share payload is its % real rounded down, and only on a complete report", () => {
    const r = testReport(); // 129 of 170 on screen: 75.9%
    const own = { ...share, pctReal: 75, tokenCount: 3, snapshotAt: r.snapshotAt };
    expect(WalletReport.safeParse({ ...r, share: own }).success).toBe(true);
    expect(WalletReport.safeParse({ ...r, share: null }).success).toBe(false);
    expect(issues(WalletReport.safeParse({ ...r, share: { ...own, pctReal: 76 } })).join("\n")).toMatch(/rounded down/);
    expect(issues(WalletReport.safeParse({ ...r, share: { ...own, tokenCount: 4 } })).join("\n")).toMatch(
      /counts the report’s tokens/,
    );
    expect(issues(WalletReport.safeParse({ ...r, share: { ...own, example: true } })).join("\n")).toMatch(
      /example basket/,
    );
    const leak = { symbol: "OTHER", gapSharePct: 90, status: "dead", tokenPctReal: 0, sig: "3f9a1c07e2b4d685" };
    expect(issues(WalletReport.safeParse({ ...r, share: { ...own, leak } })).join("\n")).toMatch(
      /names one of the report’s tokens/,
    );
    const partial = { ...r, progress: { ...r.progress, complete: false, pollAfterMs: 1000 } };
    expect(issues(WalletReport.safeParse({ ...partial, share: own })).join("\n")).toMatch(/complete report/);
    // Older reports without the field still parse (additive).
    expect(WalletReport.safeParse(r).success).toBe(true);
  });
  it("rounds down, and the price-lag flag shows as 100", () => {
    expect(sharePctOf(72.99, false)).toBe(72);
    expect(sharePctOf(0.4, false)).toBe(0);
    expect(sharePctOf(100, true)).toBe(100);
    expect(sharePctOf(99.9999999999, false)).toBe(100);
  });
});

describe("SourceHealth, WatchAlert, API errors and health", () => {
  it("a source that is not ok explains why; the banner picks the worst", () => {
    const ok = {
      source: "coingecko",
      status: "ok",
      checkedAt: T1,
      lastOkAt: T1,
      message: null,
      rateLimited: false,
      showingCachedFrom: null,
    } as const;
    const slow = {
      ...ok,
      source: "jupiter",
      status: "slow",
      message: "Sell quotes are slow right now.",
      showingCachedFrom: T0,
    } as const;
    expect(SourceHealth.safeParse(ok).success).toBe(true);
    expect(SourceHealth.safeParse({ ...slow, message: null }).success).toBe(false);
    expect(worstSource([ok, slow])?.source).toBe("jupiter");
    expect(worstSource([ok])).toBeNull();
  });

  it("watch alerts carry an example flag and a token unless wallet-wide", () => {
    const alert = {
      id: "alert_0001",
      kind: "pool_down",
      example: true,
      address: null,
      token: testToken(4),
      from: { value: 18078, source: "coingecko", at: T0 },
      to: { value: 2136, source: "coingecko", at: T1 },
      changePct: -88.2,
      windowMinutes: 360,
      at: T1,
      text: "$18,078 to $2,136 in six hours",
      source: "coingecko",
    };
    expect(WatchAlert.safeParse(alert).success).toBe(true);
    expect(WatchAlert.safeParse({ ...alert, token: null }).success).toBe(false);
  });

  it("API errors are a closed union with a status for each code", () => {
    const e: ApiError = {
      code: "not_implemented",
      message: "Wallet reports are not built yet.",
      route: "/api/wallet/$address",
    };
    expect(ApiErrorBody.safeParse({ error: e }).success).toBe(true);
    expect(ApiErrorBody.safeParse({ error: { code: "no_buyers", message: "x" } }).success).toBe(false);
    expect(Object.keys(API_ERROR_STATUS).sort()).toEqual(
      [
        "internal",
        "invalid_address",
        "invalid_request",
        "method_not_allowed",
        "not_a_wallet",
        "not_found",
        "not_implemented",
        "rate_limited",
        "service_unavailable",
        "too_many_accounts",
        "upstream_unavailable",
      ].sort(),
    );
    const many: ApiError = {
      code: "too_many_accounts",
      message: "We could not read the balances just now.",
      limit: 500,
      found: 590,
    };
    expect(ApiErrorBody.safeParse({ error: many }).success).toBe(true);
    expect(API_ERROR_STATUS.too_many_accounts).toBe(422);
    expect(ApiErrorBody.safeParse({ error: { ...many, found: 0 } }).success).toBe(false);
    const mint: ApiError = { code: "not_a_wallet", message: "That address is a token, not a wallet.", isMint: true };
    expect(ApiErrorBody.safeParse({ error: mint }).success).toBe(true);
    expect(API_ERROR_STATUS.not_a_wallet).toBe(422);
    expect(ApiErrorBody.safeParse({ error: { code: "not_a_wallet", message: "x" } }).success).toBe(false);
    // A CoinGecko outage caused by the server's key says which: missing or rejected (never "ok", never the key).
    const down: ApiError = {
      code: "upstream_unavailable",
      message: "No API key is set, so prices can’t load.",
      source: "coingecko",
      retryAfterSec: null,
      keyStatus: "missing",
    };
    expect(ApiErrorBody.safeParse({ error: down }).success).toBe(true);
    expect(ApiErrorBody.safeParse({ error: { ...down, keyStatus: "rejected" } }).success).toBe(true);
    expect(ApiErrorBody.safeParse({ error: { ...down, keyStatus: "ok" } }).success).toBe(false);
    for (const coingeckoPlan of ["pro", "demo", "none"]) {
      expect(
        Health.safeParse({
          ok: true,
          name: "lowtide",
          version: "0.1.0",
          commit: null,
          uptimeSec: 3,
          coingeckoPlan,
          sources: [],
        }).success,
      ).toBe(true);
    }
    expect(
      Health.safeParse({
        ok: true,
        name: "lowtide",
        version: "0.1.0",
        commit: null,
        uptimeSec: 3,
        coingeckoPlan: "analyst",
        sources: [],
      }).success,
    ).toBe(false);
  });

  it("a method an API route does not answer is a 405 method_not_allowed that lists the methods it does answer", () => {
    const e: ApiError = {
      code: "method_not_allowed",
      message: "This API route does not answer DELETE.",
      allow: ["GET", "HEAD"],
    };
    expect(ApiErrorBody.safeParse({ error: e }).success).toBe(true);
    expect(API_ERROR_STATUS.method_not_allowed).toBe(405);
    expect(ApiErrorBody.safeParse({ error: { ...e, allow: [] } }).success).toBe(false);
    expect(ApiErrorBody.safeParse({ error: { ...e, allow: ["get"] } }).success).toBe(false);
    expect(ApiErrorBody.safeParse({ error: { ...e, allow: ["TRACE"] } }).success).toBe(false);
  });
});

describe("UI words", () => {
  const x = CROSS_CHECK_RULE_PARTS;
  const parts = [x.lead, x.screenAbove.head, x.screenAbove.body, x.quoteAbove.head, x.quoteAbove.body, x.note];
  const all = [
    ...[STATUS_LABEL, STATUS_MEANING, EXIT_DOOR_LABEL, GAP_LABEL, UNKNOWN_NOTE].flatMap((m) => Object.values(m)),
    ...parts,
    SCREEN_ABOVE_SMALL_SALE_LABEL,
    PRICE_LAG_NOTE,
  ];
  it("the cross-check rule in parts carries the rule’s own numbers", () => {
    expect(x.lead).toContain(`$${CROSS_CHECK_PROBE_USD}`);
    for (const head of [x.screenAbove.head, x.quoteAbove.head]) expect(head).toContain(`${CROSS_CHECK_LINE_PCT}%`);
    expect(x.note).toContain(`$${CROSS_CHECK_MIN_BAG_USD}`);
    for (const s of [x.screenAbove.body, x.note]) expect(s).toContain("Price slips as you sell");
  });
  it("are never blank", () => {
    for (const s of all) expect(s.trim().length).toBeGreaterThan(0);
  });
  it("use no advice words and never say safe", () => {
    for (const s of all) expect(s).not.toMatch(/\bsafe|\bbuy now\b|\byou should\b|\bguarantee/i);
  });
});

describe("pool fields: the biggest pool on a row", () => {
  it("a row may carry its biggest pool’s reserve (CoinGecko); a Dead row’s biggest pool holds under the Dead line", () => {
    const noBuyers = testHolding(3, 20, null);
    noBuyers.biggestPoolReserveUsd = { value: 12.4, source: "coingecko", at: T0 };
    expect(WalletReport.safeParse(testReport([testHolding(1, 100, 99), noBuyers])).success).toBe(true);
    const unknown = testHolding(3, 20, null);
    unknown.biggestPoolReserveUsd = { value: null, reason: "not_listed", source: "coingecko" };
    expect(WalletReport.safeParse(testReport([testHolding(1, 100, 99), unknown])).success).toBe(true);
    const dead = testHolding(3, 20, null, "dead");
    dead.biggestPoolReserveUsd = { value: 5_000, source: "coingecko", at: T0 };
    expect(WalletReport.safeParse(testReport([testHolding(1, 100, 99), dead])).success).toBe(false);
    const wrongSource = testHolding(3, 20, null);
    wrongSource.biggestPoolReserveUsd = { value: 12.4, source: "jupiter", at: T0 } as never;
    expect(WalletReport.safeParse(testReport([testHolding(1, 100, 99), wrongSource])).success).toBe(false);
  });

  it("an idle biggest pool carries its 24h volume (CoinGecko), under the Dead line", () => {
    const idle = testHolding(3, 20, null);
    idle.biggestPoolReserveUsd = { value: 600_000, source: "coingecko", at: T0 };
    idle.liquidityUsd = { value: 22.93, source: "coingecko", at: T0 };
    idle.biggestPoolIdle = true;
    idle.biggestPoolVolume24hUsd = { value: 0.42, source: "coingecko", at: T0 };
    expect(WalletReport.safeParse(testReport([testHolding(1, 100, 99), idle])).success).toBe(true);
    const busy = structuredClone(idle);
    busy.biggestPoolVolume24hUsd = { value: 250, source: "coingecko", at: T0 };
    expect(WalletReport.safeParse(testReport([testHolding(1, 100, 99), busy])).success).toBe(false);
    const wrongSource = structuredClone(idle);
    wrongSource.biggestPoolVolume24hUsd = { value: 0.42, source: "jupiter", at: T0 } as never;
    expect(WalletReport.safeParse(testReport([testHolding(1, 100, 99), wrongSource])).success).toBe(false);
  });
});
