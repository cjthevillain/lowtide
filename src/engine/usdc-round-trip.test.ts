/**
 * USDC against a round trip that buys with USDC. TEST DATA from fake sources: made-up amounts and generated keys. The
 * fake Jupiter turns down a quote whose two mints are the same, with the answer it gave live
 * (400, CIRCULAR_ARBITRAGE_IS_DISABLED), so any path that still asks USDC for USDC shows up as a failed call here.
 */
import { describe, expect, it } from "vitest";
import { RoundTripCheck, TokenDetail, WalletReport, checkHolding, checkRoundTrip, type Holding } from "@/contracts";
import { USDC_MINT, WSOL_MINT } from "@/contracts/constants";
import { SAME_AS_BASE_LINE } from "@/contracts/labels";
import { roundTripNothingToCheck } from "@/contracts/rules";
import { TEST_WALLET, testMint } from "@/contracts/test-factory";
import { createEngine } from "./engine";
import { SPL_TOKEN_PROGRAM } from "./sources/rpc";

const OTHER = testMint(81); // $1 on CoinGecko; Jupiter buys it 1:1 and sells it back for 99%

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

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

/** Quote pairs Jupiter was asked for, as "in>out". */
type Asked = string[];

function fakeFetch(asked: Asked): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    if (url.startsWith("https://rpc.test")) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      const ctx = { context: { slot: 1 } };
      if (method === "getBalance") return json({ result: { ...ctx, value: 0 } });
      if (method === "getTokenAccountsByOwner") {
        const spl = (params[1] as { programId: string }).programId === SPL_TOKEN_PROGRAM;
        const usdc = {
          pubkey: testMint(90),
          account: {
            lamports: 2_039_280,
            owner: SPL_TOKEN_PROGRAM,
            data: {
              program: "spl-token",
              parsed: {
                type: "account",
                info: { mint: USDC_MINT, state: "initialized", tokenAmount: { amount: "250000000", decimals: 6 } },
              },
            },
          },
        };
        return json({ result: { ...ctx, value: spl ? [usdc] : [] } });
      }
      if (method === "getMultipleAccounts" && (params[1] as { encoding?: string }).encoding === "base64")
        return json({ result: { ...ctx, value: (params[0] as string[]).map(() => null) } });
      if (method === "getMultipleAccounts")
        return json({ result: { ...ctx, value: (params[0] as string[]).map(() => mintAccount) } });
      if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
      if (method === "getLatestBlockhash") return json({ result: { ...ctx, value: { blockhash: testMint(91) } } });
      if (method === "getRecentPrioritizationFees") return json({ result: [{ slot: 1, prioritizationFee: 1000 }] });
      if (method === "getFeeForMessage") return json({ result: { ...ctx, value: 5000 } });
      return json({ error: { code: -32601, message: "not in this test" } });
    }
    if (url.includes("/simple/networks/solana/token_price/")) {
      const mints = new URL(url).pathname.split("/").at(-1)!.split(",");
      const prices = Object.fromEntries(mints.map((m) => [m, m === WSOL_MINT ? "150" : "1"]));
      return json({ data: { attributes: { token_prices: prices, h24_price_change_percentage: {} } } });
    }
    if (url.includes("/tokens/multi/")) {
      const mints = new URL(url).pathname.split("/").at(-1)!.split(",");
      return json({
        data: mints.map((m) => ({
          id: `solana_${m}`,
          attributes: {
            address: m,
            name: m === USDC_MINT ? "USD Coin" : "Other",
            symbol: m === USDC_MINT ? "USDC" : "OTHER",
            price_usd: "1",
            total_reserve_in_usd: "50000000",
            volume_usd: { h24: "1000000" },
          },
          relationships: { top_pools: { data: [] } },
        })),
        included: [],
      });
    }
    if (/\/tokens\/[^/]+\/pools/.test(url) || url.includes("/pools/multi/")) return json({ data: [] });
    if (url.includes("/coins/")) return json([]);
    if (url.startsWith("https://jup.test/swap/v1/quote")) {
      const q = new URL(url).searchParams;
      const inMint = q.get("inputMint")!;
      const outMint = q.get("outputMint")!;
      const amount = q.get("amount")!;
      asked.push(`${inMint}>${outMint}`);
      if (inMint === outMint)
        return json(
          { error: "Input and output mints are not allowed to be equal", errorCode: "CIRCULAR_ARBITRAGE_IS_DISABLED" },
          400,
        );
      // USDC -> SOL at $150 (lamports); OTHER back to USDC at 99%; anything else 1:1.
      const raw = BigInt(amount);
      const out = outMint === WSOL_MINT ? (raw * 1000n) / 150n : inMint === OTHER ? (raw * 99n) / 100n : raw;
      const leg = {
        ammKey: testMint(92),
        label: "Test pool",
        inputMint: inMint,
        outputMint: outMint,
        inAmount: amount,
        outAmount: String(out),
      };
      return json({
        inputMint: inMint,
        inAmount: amount,
        outputMint: outMint,
        outAmount: String(out),
        otherAmountThreshold: String(out),
        priceImpactPct: "0",
        slippageBps: 50,
        routePlan: [{ swapInfo: leg, percent: 100 }],
      });
    }
    return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
  };
}

function testEngine() {
  const asked: Asked = [];
  const engine = createEngine({
    fetch: fakeFetch(asked),
    config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
  });
  const jupiter = () => engine.health().find((h) => h.source === "jupiter")!;
  return { engine, asked, jupiter };
}

const SAME = `${USDC_MINT}>${USDC_MINT}`;

describe("USDC and a round trip that buys with USDC (test data)", () => {
  it("Check on USDC says there is nothing to check, asks Jupiter nothing and leaves its health alone", async () => {
    const { engine, asked, jupiter } = testEngine();
    const before = jupiter();
    const c = await engine.check(USDC_MINT, 100);
    if (!c.ok) throw new Error(`${c.error.code}: ${c.error.message}`);
    expect(RoundTripCheck.safeParse(c.value).success).toBe(true);
    expect(asked).toEqual([]);
    expect(jupiter()).toEqual(before);
    expect(jupiter().status).toBe("unknown");
    expect(roundTripNothingToCheck(c.value)).toBe(true);
    expect(c.value.noRouteStatus).toBeUndefined();
    expect(c.value.reasons).toEqual([]);
    for (const row of c.value.rows) {
      expect(row.buy).toEqual({ kind: "not_quoted", reason: "same_as_base" });
      expect(row.sell).toEqual({ kind: "not_quoted", reason: "same_as_base" });
      // Not known, never 0.
      expect(row.backOutUsd).toMatchObject({ value: null, note: SAME_AS_BASE_LINE });
      expect(row.comesBackPct.value).toBeNull();
      expect(row.lossUsd.value).toBeNull();
    }
  });

  it("another token's round trip still quotes both legs through USDC", async () => {
    const { engine, asked, jupiter } = testEngine();
    const c = await engine.check(OTHER, 100);
    if (!c.ok) throw new Error(c.error.code);
    expect(roundTripNothingToCheck(c.value)).toBe(false);
    expect(asked).toContain(`${USDC_MINT}>${OTHER}`);
    expect(asked).toContain(`${OTHER}>${USDC_MINT}`);
    const sel = c.value.rows.find((r) => r.putInUsd === 100)!;
    expect(sel.comesBackPct.value).toBeCloseTo(99, 6);
    expect(jupiter().status).toBe("ok");
  });

  it("the contract keeps same_as_base to USDC's own round trip", async () => {
    const { engine } = testEngine();
    const usdc = await engine.check(USDC_MINT, 100);
    const other = await engine.check(OTHER, 100);
    if (!usdc.ok || !other.ok) throw new Error("check failed");
    // USDC's rows on another token, and another token's rows on USDC: both refused.
    const msgs = (c: RoundTripCheck) => checkRoundTrip(c).map((x) => x.message);
    expect(msgs({ ...usdc.value, token: other.value.token })).toContainEqual(expect.stringMatching(/only for/));
    expect(msgs({ ...other.value, token: usdc.value.token })).toContainEqual(expect.stringMatching(/USDC for USDC/));
    expect(msgs(usdc.value)).toEqual([]);
  });

  it("a wallet's USDC sells to SOL, so the wallet and the Blink's report never ask USDC for USDC", async () => {
    const { engine, asked, jupiter } = testEngine();
    const r = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
    expect(WalletReport.safeParse(r.value).success).toBe(true);
    expect(r.value.progress.complete).toBe(true);
    const usdc = r.value.holdings.find((h) => h.token.mint === USDC_MINT)!;
    expect(usdc.quote).toMatchObject({ kind: "quoted", outMint: WSOL_MINT });
    expect(usdc.status).not.toBe("unavailable");
    expect(asked).not.toContain(SAME);
    expect(asked.length).toBeGreaterThan(0);
    expect(jupiter().status).toBe("ok");
    // A holding may never carry Check's same_as_base.
    const bad: Holding = { ...usdc, quote: { kind: "not_quoted", reason: "same_as_base" } };
    expect(checkHolding(bad).map((x) => x.message)).toContainEqual(expect.stringMatching(/same_as_base/));
  });

  it("USDC's token page, exit-door curve included, never asks USDC for USDC", async () => {
    const { engine, asked, jupiter } = testEngine();
    const t = await engine.token(USDC_MINT, TEST_WALLET, { waitMs: 10_000 });
    if (!t.ok) throw new Error(`${t.error.code}: ${t.error.message}`);
    expect(TokenDetail.safeParse(t.value).success).toBe(true);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((p) => p.startsWith(`${USDC_MINT}>`) && p !== SAME)).toBe(true);
    expect(jupiter().status).toBe("ok");
  });
});
