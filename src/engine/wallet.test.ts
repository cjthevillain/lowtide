/**
 * A whole wallet report from fake sources. TEST DATA: every number below is a synthetic input chosen to exercise the
 * rules (a token whose CoinGecko price sits above what a $1 sale gets, one whose screen price is behind, empty
 * accounts to close). It is not market data. Real-data checks live in golden.test.ts.
 */
import { describe, expect, it, vi } from "vitest";
import { WalletReport, type Holding } from "@/contracts";
import { TEST_WALLET, testMint } from "@/contracts/test-factory";
import { createBudget } from "./context";
import { createEngine } from "./engine";
import { USDC_MINT, WSOL_MINT } from "@/contracts/constants";
import { SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from "./sources/rpc";
import { hasWithheldFees } from "./balances";
import { FRESHNESS_TTL_SEC, PRICE_CACHE_SEC, QUOTE_CACHE_SEC, REPORT_TTL_MS } from "@/contracts/rules";
import { freshnessAt } from "@/components/app/data/report";

const HIGH = testMint(41); // CoinGecko $2, a $1 sale gets $0.70 worth per $1 at that price: flagged
const BEHIND = testMint(42); // CoinGecko $1, a $1 sale gets $1.20: the screen price is behind
const EMPTY_SPL = testMint(43);
const EMPTY_T22 = testMint(44);
const FROZEN_EMPTY = testMint(45);
const TINY = testMint(46); // CoinGecko $1, 0.5 tokens ($0.50 on screen), the whole sale gets $0.20: no flag (under $1)
const IDLE_TOP = testMint(47); // no route; its one named top pool holds $10 and traded nothing, but its pool list has $5,000
const DRY = testMint(48); // no route; no pool with money anywhere: Dead

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const account = (
  n: number,
  mint: string,
  amount: string,
  lamports: number,
  state = "initialized",
  program = SPL_TOKEN_PROGRAM,
  extensions?: unknown[],
) => ({
  pubkey: testMint(n),
  account: {
    lamports,
    owner: program,
    data: {
      program: "spl-token",
      parsed: {
        type: "account",
        info: { mint, state, tokenAmount: { amount, decimals: 6 }, ...(extensions ? { extensions } : {}) },
      },
    },
  },
});
const mintAccount = {
  owner: SPL_TOKEN_PROGRAM,
  lamports: 1_461_600,
  data: {
    program: "spl-token",
    parsed: {
      type: "mint",
      info: { decimals: 6, supply: "1000000000000000", mintAuthority: null, freezeAuthority: null },
    },
  },
};

/** Sell quotes by input mint and raw amount: [out USDC raw]. */
const QUOTES: Record<string, Record<string, string>> = {
  [HIGH]: { "1000000000": "1000000000", "500000": "700000" }, // 1,000 tokens ($2,000 on screen) -> $1,000; $1 probe -> $0.70
  [BEHIND]: { "100000000": "115000000", "1000000": "1200000" }, // 100 tokens ($100) -> $115; $1 probe -> $1.20
  [TINY]: { "500000": "200000" }, // 0.5 tokens ($0.50) -> $0.20 (the whole sale is the probe)
};

const pool = (n: number, reserve: string, volume: string) => ({
  id: `solana_${testMint(n)}`,
  type: "pool",
  attributes: {
    address: testMint(n),
    name: `Pool ${n}`,
    reserve_in_usd: reserve,
    volume_usd: { h24: volume },
    pool_created_at: null,
    pool_fee_percentage: null,
  },
});

function fakeFetch(
  opts: {
    rpcDown?: boolean;
    calls?: string[];
    quotesDown?: { now: boolean };
    /** Jupiter turns away (429) every sell quote of this mint while it is set. */
    quotesLimited?: { mint: string | null };
  } = {},
): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    opts.calls?.push(url);
    if (url.startsWith("https://rpc.test") && opts.rpcDown) return json({ error: "down" }, 503);
    if (url.startsWith("https://rpc.test")) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      const ctx = { context: { slot: 1 } };
      if (method === "getBalance") return json({ result: { ...ctx, value: 0 } });
      if (method === "getTokenAccountsByOwner") {
        const spl = (params[1] as { programId: string }).programId === SPL_TOKEN_PROGRAM;
        const value = spl
          ? [
              account(101, HIGH, "1000000000", 2_039_280),
              account(102, BEHIND, "100000000", 2_039_280),
              account(106, TINY, "500000", 2_039_280),
              account(107, IDLE_TOP, "100000000", 2_039_280),
              account(108, DRY, "100000000", 2_039_280),
              account(103, EMPTY_SPL, "0", 2_039_280),
              account(104, FROZEN_EMPTY, "0", 2_039_280, "frozen"),
            ]
          : [
              account(105, EMPTY_T22, "0", 2_074_080, "initialized", TOKEN_2022_PROGRAM, [
                { extension: "transferFeeAmount", state: { withheldAmount: 25 } },
              ]),
            ];
        return json({ result: { ...ctx, value } });
      }
      // The wallet's own account, read to tell a wallet from a token mint: an address with no account is a wallet.
      if (method === "getMultipleAccounts" && (params[1] as { encoding?: string }).encoding === "base64")
        return json({ result: { ...ctx, value: (params[0] as string[]).map(() => null) } });
      if (method === "getMultipleAccounts")
        return json({ result: { ...ctx, value: (params[0] as string[]).map(() => mintAccount) } });
      if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
      if (method === "getLatestBlockhash") return json({ result: { ...ctx, value: { blockhash: testMint(50) } } });
      if (method === "getRecentPrioritizationFees") return json({ result: [{ slot: 1, prioritizationFee: 1000 }] });
      if (method === "getFeeForMessage") return json({ result: { ...ctx, value: 5000 } });
    }
    if (url.includes("/simple/networks/solana/token_price/")) {
      // Any other mint asked for (the example basket's) is priced at $1.
      const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
      const known: Record<string, string> = { [HIGH]: "2", [USDC_MINT]: "1", [WSOL_MINT]: "150" };
      const prices = Object.fromEntries(asked.map((m) => [m, known[m] ?? "1"]));
      return json({ data: { attributes: { token_prices: prices, h24_price_change_percentage: {} } } });
    }
    if (url.includes("/tokens/multi/")) {
      const row = (mint: string, symbol: string, reserve = "50000", top: number[] = []) => ({
        id: `solana_${mint}`,
        attributes: {
          address: mint,
          name: `Test ${symbol}`,
          symbol,
          price_usd: "1",
          total_reserve_in_usd: reserve,
          volume_usd: { h24: "1000" },
        },
        relationships: { top_pools: { data: top.map((n) => ({ id: `solana_${testMint(n)}` })) } },
      });
      // HIGH: $2,000 on screen but only $1,500 in all its pools.
      const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
      const named = [
        row(HIGH, "HIGH", "1500"),
        row(BEHIND, "BEHIND"),
        row(TINY, "TINY"),
        row(IDLE_TOP, "IDLE", "5010", [70]),
        row(DRY, "DRY", "10", [71]),
      ];
      const others = asked
        .filter((m) => !named.some((n) => n.attributes.address === m))
        .map((m, i) => row(m, `EX${i}`));
      return json({
        data: [...named.filter((n) => asked.includes(n.attributes.address)), ...others],
        included: [pool(70, "10", "0"), pool(71, "10", "0")],
      });
    }
    if (url.includes(`/tokens/${IDLE_TOP}/pools`)) return json({ data: [pool(70, "10", "0"), pool(72, "5000", "0")] });
    if (url.includes(`/tokens/${DRY}/pools`)) return json({ data: [pool(71, "10", "0")] });
    if (url.includes("/coins/list") || url.includes("/coins/markets")) return json([]);
    if (url.includes("/pools/multi/")) return json({ data: [] });
    if (
      url.startsWith("https://jup.test/swap/v1/quote") &&
      opts.quotesLimited?.mint &&
      url.includes(`inputMint=${opts.quotesLimited.mint}&`)
    )
      return new Response("{}", { status: 429, headers: { "retry-after": "0" } });
    if (url.startsWith("https://jup.test/swap/v1/quote") && opts.quotesDown?.now)
      return json({ error: "quotes are down in this test" }, 400);
    if (url.startsWith("https://jup.test/swap/v1/quote")) {
      const q = new URL(url).searchParams;
      const inMint = q.get("inputMint")!;
      const amount = q.get("amount")!;
      const out = QUOTES[inMint]?.[amount];
      if (!out) return json({ error: "not in this test", errorCode: "NO_ROUTES_FOUND" }, 400);
      const leg = {
        ammKey: testMint(60),
        label: "Test pool",
        inputMint: inMint,
        outputMint: USDC_MINT,
        inAmount: amount,
        outAmount: out,
      };
      return json({
        inputMint: inMint,
        inAmount: amount,
        outputMint: USDC_MINT,
        outAmount: out,
        otherAmountThreshold: out,
        priceImpactPct: "0",
        slippageBps: 50,
        routePlan: [{ swapInfo: leg, percent: 100 }],
      });
    }
    return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
  };
}

const testEngine = (opts: Parameters<typeof fakeFetch>[0] = {}) =>
  createEngine({
    fetch: fakeFetch(opts),
    config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
  });

async function report(): Promise<WalletReport> {
  const r = await testEngine().wallet(TEST_WALLET, { waitMs: 10_000 });
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const row = (r: WalletReport, mint: string) => r.holdings.find((h) => h.token.mint === mint) as Holding;

describe("a wallet report from fake sources (test data)", () => {
  it('keeps "On screen" at the CoinGecko price and flags a screen price above what a $1 sale gets', async () => {
    const r = await report();
    expect(WalletReport.safeParse(r).success).toBe(true);
    const h = row(r, HIGH);
    expect(h.priceUsd).toMatchObject({ value: 2, source: "coingecko" });
    expect(h.onScreenUsd.value).toBe(2000);
    expect(h.sellNowUsd.value).toBe(1000);
    expect(h.status).toBe("price_slips");
    expect(h.crossCheck).toMatchObject({
      kind: "screen_above",
      coingeckoUnitUsd: 2,
      smallQuoteUnitUsd: 1.4,
      probeUsd: 1,
    });
    if (h.crossCheck.kind === "screen_above") expect(h.crossCheck.abovePct).toBeCloseTo((2 / 1.4 - 1) * 100, 9);
    expect(h.screenAboveSmallSale).toBe(true);
    expect(h.reasons.map((x) => x.text)).toContain(
      "The screen price is 43% higher than what even a $1 sale gets right now.",
    );
    // The difference stays inside "Price slips as you sell": the breakdown keeps its two parts.
    // HIGH 1,000 + BEHIND -15 (the sale beat the screen) + TINY 0.30.
    expect(r.totals.gap.priceSlipsUsd.value).toBeCloseTo(1000 - 15 + 0.3, 9);
    // IDLE and DRY have no route: $100 each on screen.
    expect(r.totals.gap.noBuyersUsd.value).toBe(200);
  });

  it("a $1 sale above the screen price: the screen price is behind, % real is capped with the price-lag flag", async () => {
    const r = await report();
    const h = row(r, BEHIND);
    expect(h.onScreenUsd.value).toBe(100);
    expect(h.crossCheck.kind).toBe("quote_above");
    expect(h.screenAboveSmallSale).toBe(false);
    expect(h.pctReal).toMatchObject({ value: 100, priceLag: true });
    expect(h.status).toBe("sells_in_full");
    // One line about the lag, not two.
    expect(h.reasons.filter((x) => x.code === "price_lag" || x.code === "screen_behind")).toHaveLength(1);
  });

  it("lists every empty account with its own rent, biggest first; frozen ones are left alone; withheld fees are flagged", async () => {
    const r = await report();
    const c = r.cleanup;
    if (!("emptyAccounts" in c)) throw new Error("no cleanup");
    expect(c).toMatchObject({ emptyAccounts: 2, frozenSkipped: 1, reclaimableLamports: String(2_074_080 + 2_039_280) });
    expect(c.accounts).toEqual([
      {
        account: testMint(105),
        mint: EMPTY_T22,
        symbol: null,
        tokenProgram: "token_2022",
        lamports: "2074080",
        hasWithheldFees: true,
      },
      {
        account: testMint(103),
        mint: EMPTY_SPL,
        symbol: null,
        tokenProgram: "spl_token",
        lamports: "2039280",
        hasWithheldFees: false,
      },
    ]);
    // The rent back in USD at SOL's CoinGecko price (TEST DATA: $150).
    expect(c.reclaimableUsd?.value).toBeCloseTo(((2_074_080 + 2_039_280) / 1e9) * 150, 9);
    expect(c.reclaimableUsd).toMatchObject({ source: "lowtide", from: ["solana_rpc", "coingecko"] });
    // A plain close takes the SPL account only: the Token-2022 one still holds withheld fees.
    expect(c).toMatchObject({ closableAccounts: 1, closableLamports: "2039280" });
    expect(c.closableUsd.value).toBeCloseTo((2_039_280 / 1e9) * 150, 9);
  });

  it("builds the share payload on the server: % real only, no amounts, no address", async () => {
    const r = await report();
    // (1,000 + 115 + 0.20 + 0 + 0) / (2,000 + 100 + 0.50 + 100 + 100) = 48.5%
    expect(r.share).toEqual({
      kind: "share",
      schemaVersion: 1,
      pctReal: 48,
      priceLag: false,
      tokenCount: r.holdings.length,
      snapshotAt: r.snapshotAt,
      example: false,
      attribution: r.attribution,
      leak: null,
    });
    expect(JSON.stringify(r.share)).not.toContain(TEST_WALLET);
  });

  it("the network fee is given for every sale and for one sale", async () => {
    const f = (await report()).totals.fees;
    // 5,000 lamports base + 1,000 micro-lamports per CU x 300,000 CU = 5,300 per sale; three rows have a route.
    expect(f.networkFeePerSaleLamports?.value).toBe(5300);
    expect(f.networkFeeLamports.value).toBe(15_900);
  });

  it('a bag worth under $1 is never flagged: its gap counts in "Price slips as you sell"', async () => {
    const r = await report();
    const h = row(r, TINY);
    expect(h.onScreenUsd.value).toBe(0.5);
    expect(h.sellNowUsd.value).toBeCloseTo(0.2, 9);
    expect(h.crossCheck).toEqual({ kind: "not_checked", reason: "not_applicable" });
    expect(h.screenAboveSmallSale).toBe(false);
    expect(h.status).toBe("price_slips");
    expect(h.reasons.map((x) => x.code)).not.toContain("screen_above_sale");
  });

  it("says so when the screen value is bigger than all the money in the token’s pools, and keeps it on screen", async () => {
    const r = await report();
    const h = row(r, HIGH);
    expect(h.onScreenUsd.value).toBe(2000);
    expect(h.inTotals).toBe(true);
    expect(h.reasons.find((x) => x.code === "screen_above_pools")).toMatchObject({
      tone: "warn",
      text: "Your screen value is more than all this token’s pools have to sell into ($1,500).",
      source: "coingecko",
    });
    expect(row(r, BEHIND).reasons.map((x) => x.code)).not.toContain("screen_above_pools");
  });

  it("the Dead rule looks at the token’s pool list when its one named top pool is empty", async () => {
    const r = await report();
    // IDLE: the named top pool holds $10 and traded nothing, but another listed pool holds $5,000: No buyers.
    expect(row(r, IDLE_TOP).status).toBe("no_buyers");
    expect(row(r, IDLE_TOP).reasons.map((x) => x.text)).toContain("Its biggest pool still has $5,000 to sell into.");
    // DRY: no listed pool holds money: Dead.
    expect(row(r, DRY).status).toBe("dead");
  });

  it("says when the last quote landed (progress.lastQuoteAt), inside the quote window", async () => {
    const r = await report();
    expect(r.progress.lastQuoteAt).not.toBeNull();
    expect(r.progress.lastQuoteAt! >= r.quotedFrom! && r.progress.lastQuoteAt! <= r.quotedTo!).toBe(true);
    const answered = r.holdings.flatMap((h) =>
      h.quote.kind === "quoted" || h.quote.kind === "no_route" ? [h.quote.at] : [],
    );
    expect(answered.every((t) => t <= r.progress.lastQuoteAt!)).toBe(true);
  });
});

describe("the token page reads ?snapshot=", () => {
  it("is served from the report’s own snapshot while it is kept, without reading the wallet again", async () => {
    const calls: string[] = [];
    const engine = testEngine({ calls });
    const w = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!w.ok) throw new Error(w.error.message);
    const reads = () => calls.filter((u) => u.startsWith("https://rpc.test")).length;
    const before = reads();
    const t = await engine.token(BEHIND, TEST_WALLET, { snapshotId: w.value.snapshotId });
    if (!t.ok) throw new Error(t.error.message);
    expect(t.value.snapshotId).toBe(w.value.snapshotId);
    expect(t.value.holding.priceUsd).toEqual(row(w.value, BEHIND).priceUsd);
    expect(reads()).toBe(before);
    expect(
      engine.startsWork({ kind: "token", address: TEST_WALLET, mint: BEHIND, snapshotId: w.value.snapshotId }),
    ).toBe(false);
  });
});

describe("a row that breaks the contract", () => {
  it("is Not available and out of the totals, and the rest of the wallet is still served", async () => {
    const engine = testEngine();
    const first = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!first.ok) throw new Error(first.error.message);
    // Break one rule on one row: a token can never be a lookalike of itself.
    const s = engine.snapshotFor(TEST_WALLET, first.value.snapshotId);
    const r = s.rowFor(BEHIND)!;
    r.lookalike = { id: "test-coin", symbol: "TEST", name: "Test", mint: BEHIND, rank: 1, matchedOn: "symbol" };
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const again = await engine.wallet(TEST_WALLET, { snapshotId: first.value.snapshotId, waitMs: 0 });
    expect(logged).toHaveBeenCalledOnce();
    logged.mockRestore();
    if (!again.ok) throw new Error(again.error.message);
    const bad = row(again.value, BEHIND);
    expect(bad).toMatchObject({ status: "unavailable", inTotals: false, sellNowUsd: { value: null } });
    const before = row(first.value, BEHIND);
    expect(again.value.totals.onScreenUsd.value).toBeCloseTo(
      first.value.totals.onScreenUsd.value! - before.onScreenUsd.value!,
      9,
    );
    expect(again.value.holdings).toHaveLength(first.value.holdings.length);
    expect(WalletReport.safeParse(again.value).success).toBe(true);
  });
});

describe("the token page's curve", () => {
  it("is not kept when most of its quotes failed, so the next visit asks again", async () => {
    const quotesDown = { now: false };
    const engine = testEngine({ quotesDown });
    const w = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!w.ok) throw new Error(w.error.message);
    const visit = async () => {
      const t = await engine.token(BEHIND, TEST_WALLET, { snapshotId: w.value.snapshotId });
      if (!t.ok) throw new Error(t.error.message);
      if (!("points" in t.value.curve)) throw new Error("no curve");
      return t.value.curve.points.filter((p) => p.outcome === "error").length;
    };
    const asksAgain = () =>
      engine.startsWork({ kind: "token", address: TEST_WALLET, mint: BEHIND, snapshotId: w.value.snapshotId });
    quotesDown.now = true;
    expect(await visit()).toBeGreaterThan(3);
    expect(asksAgain()).toBe(true);
    quotesDown.now = false;
    expect(await visit()).toBe(0);
    expect(asksAgain()).toBe(false);
  });
});

describe("the watcher's report (Engine.watchView)", () => {
  it("runs its own snapshot through the watch budget: full sales only, every row done, pool totals; never served to visitors", async () => {
    const calls: string[] = [];
    const engine = testEngine({ calls });
    const budget = createBudget("watch", 15, engine.ctx.clock, { publicRpc: false });
    const own = await engine.watchView(TEST_WALLET, budget);
    if (!own.ok) throw new Error(own.error.message);
    expect(own.value.reused).toBe(false);
    expect(own.value.report.progress.complete).toBe(true);
    expect(WalletReport.safeParse(own.value.report).success).toBe(true);
    // No probe sales: the watcher needs no cross-check.
    expect(own.value.report.holdings.every((h) => h.crossCheck.kind === "not_checked")).toBe(true);
    expect(calls.filter((u) => u.includes("/quote?")).length).toBe(
      own.value.report.holdings.filter((h) => h.quote.kind === "quoted" || h.quote.kind === "no_route").length,
    );
    expect(own.value.reserves.get(HIGH)).toEqual({ usd: 1500, at: expect.any(Number) });
    // Every mint the balances showed (what the watcher judges tokens leaving by); empty accounts are not holdings.
    expect([...own.value.held].sort()).toEqual([HIGH, BEHIND, TINY, IDLE_TOP, DRY].sort());
    expect(own.value.held.has(EMPTY_SPL) || own.value.held.has(FROZEN_EMPTY) || own.value.held.has(EMPTY_T22)).toBe(
      false,
    );
    // A visitor still gets a snapshot of their own (with the probes).
    expect(engine.startsWork({ kind: "wallet", address: TEST_WALLET })).toBe(true);
  });

  it("reuses a visitor's fresh snapshot without a single new call", async () => {
    const calls: string[] = [];
    const engine = testEngine({ calls });
    const visitor = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!visitor.ok) throw new Error(visitor.error.message);
    const before = calls.length;
    const view = await engine.watchView(TEST_WALLET, createBudget("watch", 15, engine.ctx.clock, { publicRpc: false }));
    if (!view.ok) throw new Error(view.error.message);
    expect(view.value).toMatchObject({ reused: true, report: { snapshotId: visitor.value.snapshotId } });
    expect(calls.length).toBe(before);
  });
});

describe("the example basket without the RPC", () => {
  it("still answers (its amounts are fixed); only the network fee is Not available", async () => {
    const engine = testEngine({ rpcDown: true });
    // Prices and quotes for the basket's mints come from the same fakes: give every basket mint a price and a route.
    const r = await engine.wallet("example-basket", { waitMs: 10_000 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(WalletReport.safeParse(r.value).success).toBe(true);
    const f = r.value.totals.fees;
    expect(f.networkFeeLamports.value).toBeNull();
    expect(f.networkFeePerSaleUsd?.value ?? null).toBeNull();
    expect(r.value.holdings).toHaveLength(6);
    for (const h of r.value.holdings) {
      expect(h.amount.source).toBe("example");
      // The fixed facts: read on chain at EXAMPLE_FACTS_CHECKED_AT, no transfer-fee extension on any basket mint.
      expect(h.transferFeeBps).toMatchObject({ value: 0, source: "solana_rpc" });
      expect(h.inTotals).toBe(true);
    }
    expect(r.value.totals.onScreenUsd.value).not.toBeNull();
    expect(r.value.totals.fees.transferFeesUsd.value).not.toBeNull();
  });
});

describe("withheld transfer fees on an empty Token-2022 account", () => {
  it("reads the transferFeeAmount extension; one it cannot read counts as holding fees", () => {
    expect(hasWithheldFees(undefined)).toBe(false);
    expect(hasWithheldFees([{ extension: "immutableOwner" }])).toBe(false);
    expect(hasWithheldFees([{ extension: "transferFeeAmount", state: { withheldAmount: 0 } }])).toBe(false);
    expect(
      hasWithheldFees([{ extension: "transferFeeAmount", state: { withheldAmount: "18446744073709551615" } }]),
    ).toBe(true);
    expect(hasWithheldFees([{ extension: "transferFeeAmount", state: {} }])).toBe(true);
  });
});

describe("CoinGecko freshness on a page that has just loaded (test data)", () => {
  // A clock that only moves when the test moves it, so the price's age is exact.
  const T0 = Date.parse("2026-12-07T12:00:00.000Z");
  const clockedEngine = (calls: string[]) => {
    let t = T0;
    const engine = createEngine({
      fetch: fakeFetch({ calls }),
      now: () => t,
      config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
    });
    return { engine, at: (sec: number) => void (t = T0 + sec * 1000) };
  };
  const priceCalls = (calls: string[]) =>
    calls.filter((u) => u.includes("/simple/networks/solana/token_price/")).length;

  it("a token page opened 55 s after the last price read reads the price again, and stays Live", async () => {
    const calls: string[] = [];
    const { engine, at } = clockedEngine(calls);
    const first = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!first.ok) throw new Error(first.error.message);
    expect(priceCalls(calls)).toBe(1);

    // A fresh load of the token page, after the wallet's snapshot has expired: a new snapshot and a new price read.
    // Reused for the whole 60 s, that price would be 55 s old here and Recent a few seconds later.
    at(55);
    const t = await engine.token(BEHIND, TEST_WALLET);
    if (!t.ok) throw new Error(t.error.message);
    expect(priceCalls(calls)).toBe(2);
    const cg = t.value.freshness.coingecko;
    expect(cg).toMatchObject({ fetchedAt: new Date(T0 + 55_000).toISOString(), targetTtlSec: 60, state: "live" });
    // Until the snapshot is old enough to refresh, the price is inside its 60 s target with no grace needed.
    expect(freshnessAt(cg, T0 + 55_000 + REPORT_TTL_MS)).toBe("live");
  });

  it("within half the target a price is reused (no new call), and a page then still reads Live until Refresh", async () => {
    const calls: string[] = [];
    const { engine, at } = clockedEngine(calls);
    await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
    at(PRICE_CACHE_SEC - 0.001);
    const t = await engine.token(BEHIND, TEST_WALLET);
    if (!t.ok) throw new Error(t.error.message);
    expect(priceCalls(calls)).toBe(1);
    const cg = t.value.freshness.coingecko;
    expect(cg.fetchedAt).toBe(new Date(T0).toISOString());
    // The oldest it can be when Refresh is offered: just under the 60 s target.
    expect(freshnessAt(cg, T0 + (PRICE_CACHE_SEC - 0.001) * 1000 + REPORT_TTL_MS)).toBe("live");
    // Honest after that: a page left open past its target turns Recent.
    expect(freshnessAt(cg, T0 + 61_000)).toBe("recent");
  });
});

describe("Jupiter freshness on a page that has just loaded (test data)", () => {
  // A clock that only moves when the test moves it, so each quote's age is exact. Every address holds the same test
  // tokens in fakeFetch, so a second wallet asks for the very same quotes: the reuse a Check or the watcher meets.
  const T0 = Date.parse("2026-12-07T12:00:00.000Z");
  const OTHER = testMint(97);
  const THIRD = testMint(98);
  const clockedEngine = (calls: string[], quotesLimited: { mint: string | null } = { mint: null }) => {
    let t = T0;
    const engine = createEngine({
      fetch: fakeFetch({ calls, quotesLimited }),
      now: () => t,
      config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
    });
    return { engine, at: (sec: number) => void (t = T0 + sec * 1000) };
  };
  const quoteCalls = (calls: string[]) => calls.filter((u) => u.includes("/swap/v1/quote")).length;
  const load = async (engine: ReturnType<typeof createEngine>, address: string) => {
    const r = await engine.wallet(address, { waitMs: 10_000 });
    if (!r.ok) throw new Error(r.error.message);
    expect(r.value.progress.complete).toBe(true);
    return r.value;
  };

  it("a wallet that has just loaded reads Jupiter Live until Refresh is offered, with no grace needed", async () => {
    const calls: string[] = [];
    const { engine } = clockedEngine(calls);
    const r = await load(engine, TEST_WALLET);
    const jup = r.freshness.jupiter;
    expect(jup).toMatchObject({ fetchedAt: new Date(T0).toISOString(), targetTtlSec: 40, state: "live" });
    // Refresh is offered once the snapshot is REPORT_TTL_MS old; until then the quotes are inside their target.
    expect(freshnessAt(jup, Date.parse(r.snapshotAt) + REPORT_TTL_MS)).toBe("live");
  });

  it("reuses a quote for QUOTE_CACHE_SEC only, and a page built on a reused quote still reads Live until Refresh", async () => {
    const calls: string[] = [];
    const { engine, at } = clockedEngine(calls);
    await load(engine, TEST_WALLET);
    const asked = quoteCalls(calls);
    expect(asked).toBeGreaterThan(0);

    // Just inside the reuse: the second wallet asks Jupiter for nothing, and is judged by the older quotes it got.
    at(QUOTE_CACHE_SEC - 0.001);
    const r = await load(engine, OTHER);
    expect(quoteCalls(calls)).toBe(asked);
    const jup = r.freshness.jupiter;
    expect(jup.fetchedAt).toBe(new Date(T0).toISOString());
    expect(freshnessAt(jup, Date.parse(r.snapshotAt) + REPORT_TTL_MS)).toBe("live");

    // At QUOTE_CACHE_SEC the quotes are asked again. Reused for the whole target, they would not be, and this page's
    // quotes would pass the target while its snapshot is still being shown.
    at(QUOTE_CACHE_SEC);
    const r3 = await load(engine, THIRD);
    expect(quoteCalls(calls)).toBe(asked * 2);
    expect(r3.freshness.jupiter.fetchedAt).toBe(new Date(T0 + QUOTE_CACHE_SEC * 1000).toISOString());
  });

  it("a token page served from the list's snapshot is judged by the list's quote, not by its newer exit-door quotes", async () => {
    const calls: string[] = [];
    const { engine, at } = clockedEngine(calls);
    const w = await load(engine, TEST_WALLET);
    const asked = quoteCalls(calls);

    // Two minutes on, the token page opens from the list: the same snapshot (its prices and full-sale quote), with
    // the exit door's other sizes asked now.
    at(120);
    const t = await engine.token(BEHIND, TEST_WALLET, { snapshotId: w.snapshotId });
    if (!t.ok) throw new Error(t.error.message);
    expect(t.value.snapshotId).toBe(w.snapshotId);
    expect(quoteCalls(calls)).toBeGreaterThan(asked);
    // The full-sale quote on the page is two minutes old, so Jupiter reads Recent, as the list beside it would.
    expect(t.value.freshness.jupiter).toMatchObject({ fetchedAt: new Date(T0).toISOString(), state: "recent" });
  });

  it("the oldest quote decides: one served from before on a 429 is not hidden by fresh quotes beside it", async () => {
    const calls: string[] = [];
    const quotesLimited = { mint: null as string | null };
    const { engine, at } = clockedEngine(calls, quotesLimited);
    await load(engine, TEST_WALLET);

    // 100 s later Jupiter turns HIGH's quotes away: the last ones are served (marked as cached), the others are fresh.
    at(100);
    quotesLimited.mint = HIGH;
    const r = await load(engine, OTHER);
    expect(row(r, HIGH).quote).toMatchObject({ kind: "quoted", at: new Date(T0).toISOString() });
    expect(row(r, BEHIND).quote).toMatchObject({ kind: "quoted", at: new Date(T0 + 100_000).toISOString() });
    const jup = r.freshness.jupiter;
    expect(jup).toMatchObject({ fetchedAt: new Date(T0).toISOString(), state: "recent" });
    expect(r.sourceHealth.find((s) => s.source === "jupiter")?.showingCachedFrom).toBe(new Date(T0).toISOString());

    // A 429 falls back on a quote up to 10x the target old (not 10x the shorter reuse); past that it is not known.
    at(FRESHNESS_TTL_SEC.jupiter * 10 - 1);
    const old = await load(engine, THIRD);
    expect(row(old, HIGH).quote).toMatchObject({ kind: "quoted", at: new Date(T0).toISOString() });
    expect(old.freshness.jupiter.state).toBe("stale");
    at(FRESHNESS_TTL_SEC.jupiter * 10);
    const gone = await load(engine, testMint(99));
    expect(row(gone, HIGH).quote).toMatchObject({ kind: "error", error: "rate_limited" });
  });
});
