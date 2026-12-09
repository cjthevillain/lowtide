/**
 * The CoinGecko plan: which root URL and key header, how many addresses per call, the Demo plan's pacing, and what a
 * call the plan refuses leaves on screen. TEST DATA: every key, mint, price and pool below is made up to exercise the
 * rules. No Demo key was used anywhere: the Demo numbers come from CoinGecko's docs (see the rate-limit
 * table in docs/ARCHITECTURE.md).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiErrorBody, Health, MarketLists, SourceHealth, TokenDetail, TokenInfo, WalletReport } from "@/contracts";
import { TEST_WALLET, testMint } from "@/contracts/test-factory";
import {
  COINGECKO_DEMO_BASE,
  COINGECKO_PRO_BASE,
  configFromEnv,
  createBudget,
  createContext,
  type EngineConfig,
} from "./context";
import { createEngine } from "./engine";
import { CoinGecko } from "./sources/coingecko";
import { USDC_MINT, WSOL_MINT } from "@/contracts/constants";
import { TOKEN_2022_PROGRAM } from "./sources/rpc";

// Made-up keys, built here so no key-shaped text sits in the repository.
const PRO_KEY = ["CG", "Pk3yQz7Wx2Lm9Ty4Rv8Nb1Hs"].join("-");
const DEMO_KEY = ["CG", "Dk3yJq5Zc8Uw2Ep6Ma9Xf3Gt"].join("-");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
/** CoinGecko's answer to a call the key's plan does not include (error code 10005, "Plan Restricted"). */
const planRestricted = () =>
  json({ status: { error_code: 10005, error_message: "This request is not available on your plan." } }, 401);

type Seen = { url: string; headers: Record<string, string> };
const headersOf = (init?: RequestInit) =>
  Object.fromEntries(
    Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]),
  );

/** A price answer for whatever mints were asked ($1 each). */
const priceAnswer = (url: string) => {
  const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
  return json({
    data: {
      attributes: { token_prices: Object.fromEntries(asked.map((m) => [m, "1"])), h24_price_change_percentage: {} },
    },
  });
};
const tokensAnswer = (url: string) => {
  const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
  return json({
    data: asked.map((m) => ({
      id: `solana_${m}`,
      attributes: { address: m, name: "Test", symbol: "TST", total_reserve_in_usd: "1000", volume_usd: { h24: "10" } },
    })),
  });
};

function sourceWith(config: Partial<EngineConfig>, seen: Seen[] = []) {
  const ctx = createContext({
    fetch: async (url, init) => {
      seen.push({ url, headers: headersOf(init) });
      if (url.includes("/simple/networks/solana/token_price/")) return priceAnswer(url);
      if (url.includes("/tokens/multi/")) return tokensAnswer(url);
      if (url.includes("/pools/multi/")) return json({ data: [] });
      if (url.includes("/info"))
        return json({
          data: {
            id: "x",
            type: "token",
            attributes: {
              holders: { count: 10, distribution_percentage: { top_10: "50" } },
              developer_holding_percentage: null,
              mint_authority: "no",
              freeze_authority: "no",
            },
          },
        });
      return json({ error: "unexpected" }, 500);
    },
    sleep: async () => undefined,
    random: () => 0,
    config: { offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test", ...config },
  });
  return { ctx, cg: new CoinGecko(ctx), seen };
}

const mints = (n: number, from = 100) => Array.from({ length: n }, (_, i) => testMint((from + i) % 256));

describe("which CoinGecko API a key is sent to", () => {
  const env = (pro: string, demo: string) =>
    configFromEnv({ COINGECKO_PRO_API_KEY: pro, COINGECKO_DEMO_API_KEY: demo } as NodeJS.ProcessEnv);

  it.each([
    ["Pro only", PRO_KEY, "", "pro", COINGECKO_PRO_BASE, "x-cg-pro-api-key", PRO_KEY],
    ["Demo only", "", DEMO_KEY, "demo", COINGECKO_DEMO_BASE, "x-cg-demo-api-key", DEMO_KEY],
    ["both: Pro wins", PRO_KEY, DEMO_KEY, "pro", COINGECKO_PRO_BASE, "x-cg-pro-api-key", PRO_KEY],
  ])("%s", async (_, pro, demo, plan, base, header, key) => {
    const config = env(pro, demo);
    expect(config).toMatchObject({ coingeckoKey: key, coingeckoPlan: plan });
    const { cg, seen } = sourceWith(config);
    const r = await cg.tokenPrices([testMint(9)]);
    expect(r.get(testMint(9))?.kind).toBe("ok");
    expect(seen).toHaveLength(1);
    expect(seen[0]!.url.startsWith(`${base}/onchain/simple/networks/solana/token_price/`)).toBe(true);
    expect(seen[0]!.headers[header]).toBe(key);
    // The other plan's header is never sent, and the key goes nowhere else (not in the URL).
    expect(Object.keys(seen[0]!.headers).filter((h) => h.startsWith("x-cg-"))).toEqual([header]);
    expect(seen[0]!.url).not.toContain(key);
  });

  it('neither: no call at all, and the data answers stay a 503 "Prices are not available just now"', async () => {
    const config = env("", "  ");
    expect(config.coingeckoKey).toBeNull();
    const { cg, seen } = sourceWith(config);
    expect((await cg.tokenPrices([testMint(9)])).get(testMint(9))?.kind).toBe("error");
    expect(seen).toHaveLength(0);
    const engine = createEngine({
      fetch: async () => json({}, 500),
      config: { ...config, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test", offline: false },
    });
    expect(engine.coingeckoPlan()).toBe("none");
    const r = await engine.tokenInfo(testMint(9));
    expect(r.ok).toBe(false);
  });

  it("a key given without its plan (the recording scripts, older tests) is a Pro key, as before", () => {
    const { cg } = sourceWith({ coingeckoKey: "k" });
    expect(cg.plan.base).toBe(COINGECKO_PRO_BASE);
  });
});

describe("the CoinGecko key in the health payloads: missing, rejected or ok, never the key", () => {
  const answering = (
    status: number,
    body: unknown = { status: { error_code: 10002, error_message: "API Key Missing" } },
  ) =>
    createEngine({
      fetch: async (url) =>
        url.includes("coingecko") ? (status === 200 ? priceAnswer(url) : json(body, status)) : json({}, 500),
      config: {
        coingeckoKey: PRO_KEY,
        coingeckoPlan: "pro",
        offline: false,
        rpcUrl: "https://rpc.test",
        jupiterBase: "https://jup.test",
      },
    });
  const cgHealth = (e: ReturnType<typeof createEngine>) => e.health().find((h) => h.source === "coingecko")!;
  const healthBody = (e: ReturnType<typeof createEngine>) =>
    Health.parse({
      ok: true,
      name: "lowtide",
      version: "0.1.0",
      commit: null,
      uptimeSec: 1,
      coingeckoPlan: e.coingeckoPlan(),
      coingeckoKey: e.coingeckoKey(),
      sources: e.health(),
    });

  it("missing: no key set, before any call", () => {
    const e = createEngine({
      fetch: async () => json({}, 500),
      config: { coingeckoKey: null, offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
    });
    expect(e.coingeckoKey()).toBe("missing");
    expect(cgHealth(e).keyStatus).toBe("missing");
    expect(healthBody(e).coingeckoKey).toBe("missing");
    // Down until a key is set, in plain words (the Sources sheet and /api/health).
    expect(cgHealth(e)).toMatchObject({ status: "down", message: "No API key is set, so prices can’t load." });
  });

  it("a report that needs prices says the key is the cause, with no wait to try again (the example basket)", async () => {
    const none = createEngine({
      fetch: async () => json({}, 500),
      config: { coingeckoKey: null, offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
    });
    const a = await none.wallet("example-basket", { waitMs: 0 });
    expect(!a.ok && a.error).toMatchObject({
      code: "upstream_unavailable",
      source: "coingecko",
      keyStatus: "missing",
      retryAfterSec: null,
      message: "No API key is set, so prices can’t load.",
    });
    const turnedDown = answering(401);
    const b = await turnedDown.wallet("example-basket", { waitMs: 0 });
    expect(!b.ok && b.error).toMatchObject({
      code: "upstream_unavailable",
      source: "coingecko",
      keyStatus: "rejected",
      message: "CoinGecko didn’t accept the API key, so prices can’t load.",
    });
    if (!b.ok) expect(ApiErrorBody.safeParse({ error: b.error }).success).toBe(true);
    // With live data off (CI), it is not the key: the usual words, and no key status.
    const off = createEngine({ config: { coingeckoKey: null, offline: true } });
    const c = await off.wallet("example-basket", { waitMs: 0 });
    expect(c.ok).toBe(false);
    expect(!c.ok && "keyStatus" in c.error).toBe(false);
  });

  it.each([401, 403])("rejected: CoinGecko answers %i", async (status) => {
    const e = answering(status);
    expect(e.coingeckoKey()).toBeUndefined(); // set, not tried yet
    await e.tokenInfo(testMint(9));
    expect(e.coingeckoKey()).toBe("rejected");
    expect(cgHealth(e).keyStatus).toBe("rejected");
    expect(cgHealth(e)).toMatchObject({
      status: "down",
      message: "CoinGecko didn’t accept the API key, so prices can’t load.",
    });
    const body = JSON.stringify(healthBody(e));
    expect(body).toContain('"coingeckoKey":"rejected"');
    expect(body).not.toContain(PRO_KEY);
    expect(body).not.toContain(PRO_KEY.slice(3, 12));
  });

  it("ok: CoinGecko accepts it, and a call outside the plan (401, Plan Restricted) is still an accepted key", async () => {
    const e = answering(200);
    await e.tokenInfo(testMint(9));
    expect(e.coingeckoKey()).toBe("ok");
    const restricted = answering(401, {
      status: { error_code: 10005, error_message: "This request is not available on your plan." },
    });
    await restricted.tokenInfo(testMint(9));
    expect(restricted.coingeckoKey()).toBe("ok");
  });

  it("only CoinGecko carries a key status", () => {
    const jup = {
      source: "jupiter",
      status: "ok",
      checkedAt: null,
      lastOkAt: null,
      message: null,
      rateLimited: false,
      showingCachedFrom: null,
    };
    expect(SourceHealth.safeParse(jup).success).toBe(true);
    expect(SourceHealth.safeParse({ ...jup, keyStatus: "ok" }).success).toBe(false);
    expect(SourceHealth.safeParse({ ...jup, source: "coingecko", keyStatus: "rejected" }).success).toBe(true);
    expect(SourceHealth.safeParse({ ...jup, source: "coingecko", keyStatus: "expired" }).success).toBe(false);
  });
});

describe("addresses per call follow the plan", () => {
  const sizes = (seen: Seen[], part: string) =>
    seen.filter((s) => s.url.includes(part)).map((s) => new URL(s.url).pathname.split("/").at(-1)!.split(",").length);

  it("Pro: 100 prices, 50 tokens, 30 pools per call (as before)", async () => {
    const { cg, seen } = sourceWith({ coingeckoKey: PRO_KEY, coingeckoPlan: "pro" });
    await Promise.all([cg.tokenPrices(mints(130)), cg.tokenData(mints(75)), cg.poolData(mints(45, 50))]);
    expect(sizes(seen, "/token_price/")).toEqual([100, 30]);
    expect(sizes(seen, "/tokens/multi/")).toEqual([50, 25]);
    expect(sizes(seen, "/pools/multi/")).toEqual([30, 15]);
  });

  it("Demo: 30 per call on all three (CoinGecko’s Demo limit)", async () => {
    const { cg, seen } = sourceWith({ coingeckoKey: DEMO_KEY, coingeckoPlan: "demo" });
    const prices = await cg.tokenPrices(mints(130));
    await Promise.all([cg.tokenData(mints(75)), cg.poolData(mints(45, 50))]);
    expect(sizes(seen, "/token_price/")).toEqual([30, 30, 30, 30, 10]);
    expect(sizes(seen, "/tokens/multi/")).toEqual([30, 30, 15]);
    expect(sizes(seen, "/pools/multi/")).toEqual([30, 15]);
    // Every token still gets its price.
    expect([...prices.values()].every((p) => p.kind === "ok")).toBe(true);
    expect(prices.size).toBe(130);
  });
});

describe("the Demo pacer (one limiter for every CoinGecko call)", () => {
  afterEach(() => vi.useRealTimers());

  it("lets 90 calls start in any minute and queues the rest: they wait their turn, none fails, none meets a 429", async () => {
    vi.useFakeTimers({ now: 1_764_700_000_000 });
    const started: number[] = [];
    const ctx = createContext({
      fetch: async (url) => {
        started.push(Date.now());
        return url.includes("/info")
          ? json({
              data: { id: "x", type: "token", attributes: { holders: null, developer_holding_percentage: null } },
            })
          : json({}, 500);
      },
      config: {
        coingeckoKey: DEMO_KEY,
        coingeckoPlan: "demo",
        offline: false,
        rpcUrl: "https://rpc.test",
        jupiterBase: "https://jup.test",
      },
    });
    expect(ctx.limiters.coingecko.opts).toEqual({ maxConcurrent: 6, maxPerWindow: 90, windowMs: 60_000 });
    const cg = new CoinGecko(ctx);
    const t0 = Date.now();
    const all = Promise.all(mints(100).map((m) => cg.tokenInfo(m)));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(started).toHaveLength(90);
    await vi.advanceTimersByTimeAsync(58_000);
    expect(started).toHaveLength(90);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(started).toHaveLength(100);
    expect(Math.min(...started.slice(90)) - t0).toBeGreaterThanOrEqual(60_000);
    const results = await all;
    expect(results.every((r) => r.ok)).toBe(true);
    // No 60 s window ever held more than 90 starts.
    for (const s of started) expect(started.filter((x) => x >= s && x < s + 60_000).length).toBeLessThanOrEqual(90);
  });

  it("Pro keeps its own pace (80 per 10 s); the watcher’s share follows the plan (15% of 100 a minute on Demo)", () => {
    const pro = createContext({ config: { coingeckoKey: PRO_KEY, coingeckoPlan: "pro", offline: false } });
    expect(pro.limiters.coingecko.opts).toEqual({ maxConcurrent: 6, maxPerWindow: 80, windowMs: 10_000 });
    expect(
      createBudget("watch", 15, pro.clock, { publicRpc: true, coingeckoPlan: "pro" }).coingecko.opts,
    ).toMatchObject({ maxPerWindow: 12, windowMs: 10_000 });
    expect(
      createBudget("watch", 15, pro.clock, { publicRpc: true, coingeckoPlan: "demo" }).coingecko.opts,
    ).toMatchObject({ maxPerWindow: 15, windowMs: 60_000 });
  });
});

// ---------------------------------------------------------------- a call the plan refuses

// In the wallet: 1,000 tokens at $2 on screen; a full sale pays $1,900 through POOL. A Token-2022 mint with its name on
// chain, so the name has a second source when CoinGecko's token data is missing.
const TOKEN = testMint(61);
const POOL = testMint(62);
const TOP_POOL = testMint(63);
const DEMO: Partial<EngineConfig> = {
  coingeckoKey: DEMO_KEY,
  coingeckoPlan: "demo",
  offline: false,
  rpcUrl: "https://rpc.test",
  jupiterBase: "https://jup.test",
};

const poolBody = (address: string, reserve: string) => ({
  id: `solana_${address}`,
  type: "pool",
  attributes: {
    address,
    name: "TST / USDC",
    reserve_in_usd: reserve,
    volume_usd: { h24: "5000" },
    pool_created_at: "2026-01-01T00:00:00Z",
    pool_fee_percentage: "0.25",
  },
  relationships: {
    base_token: { data: { id: `solana_${TOKEN}` } },
    quote_token: { data: { id: `solana_${USDC_MINT}` } },
    dex: { data: { id: "raydium" } },
  },
});
const listed = (n: number) => ({
  id: `solana_${testMint(n)}`,
  type: "pool",
  attributes: {
    address: testMint(n),
    name: `L${n} / SOL`,
    reserve_in_usd: "20000",
    volume_usd: { h24: "900" },
    pool_created_at: "2026-12-01T00:00:00Z",
  },
  relationships: {
    base_token: { data: { id: `solana_${testMint(n + 100)}` } },
    quote_token: { data: { id: `solana_${WSOL_MINT}` } },
  },
});

/** Every source a wallet, its token page and Check need, on the Demo plan; `refuse` answers 10005 for matching URLs. */
function demoEngine(refuse: RegExp | null, seen: Seen[] = []) {
  return createEngine({
    config: DEMO,
    fetch: async (url, init) => {
      seen.push({ url, headers: headersOf(init) });
      const ctx = { context: { slot: 1 } };
      if (url.startsWith("https://rpc.test")) {
        const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
        if (method === "getBalance") return json({ result: { ...ctx, value: 0 } });
        if (method === "getTokenAccountsByOwner") {
          const t22 = (params[1] as { programId: string }).programId === TOKEN_2022_PROGRAM;
          const account = {
            pubkey: testMint(64),
            account: {
              lamports: 2_074_080,
              owner: TOKEN_2022_PROGRAM,
              data: {
                program: "spl-token-2022",
                parsed: {
                  type: "account",
                  info: { mint: TOKEN, state: "initialized", tokenAmount: { amount: "1000000000", decimals: 6 } },
                },
              },
            },
          };
          return json({ result: { ...ctx, value: t22 ? [account] : [] } });
        }
        if (method === "getMultipleAccounts" && (params[1] as { encoding?: string }).encoding === "base64")
          return json({ result: { ...ctx, value: [null] } });
        if (method === "getMultipleAccounts") {
          const extensions = [{ extension: "tokenMetadata", state: { name: "Test Token", symbol: "TST" } }];
          const mint = {
            owner: TOKEN_2022_PROGRAM,
            lamports: 1_461_600,
            data: {
              program: "spl-token-2022",
              parsed: {
                type: "mint",
                info: {
                  decimals: 6,
                  supply: "1000000000000000",
                  mintAuthority: null,
                  freezeAuthority: null,
                  extensions,
                },
              },
            },
          };
          return json({ result: { ...ctx, value: (params[0] as string[]).map(() => mint) } });
        }
        if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
        if (method === "getLatestBlockhash") return json({ result: { ...ctx, value: { blockhash: testMint(65) } } });
        if (method === "getRecentPrioritizationFees") return json({ result: [{ slot: 1, prioritizationFee: 1000 }] });
        if (method === "getFeeForMessage") return json({ result: { ...ctx, value: 5000 } });
      }
      if (url.startsWith("https://jup.test")) {
        const q = new URL(url).searchParams;
        const amount = q.get("amount")!;
        // 0.95 of the screen price at any size: 1,000 tokens ($2,000 on screen) pay $1,900.
        const out = q.get("inputMint") === TOKEN ? (BigInt(amount) * 19n) / 10n : 0n;
        if (out === 0n) return json({ error: "no route", errorCode: "NO_ROUTES_FOUND" }, 400);
        const leg = {
          ammKey: POOL,
          label: "Raydium",
          inputMint: TOKEN,
          outputMint: USDC_MINT,
          inAmount: amount,
          outAmount: String(out),
        };
        return json({
          inputMint: TOKEN,
          inAmount: amount,
          outputMint: USDC_MINT,
          outAmount: String(out),
          otherAmountThreshold: String(out),
          priceImpactPct: "0",
          slippageBps: 50,
          routePlan: [{ swapInfo: leg, percent: 100 }],
        });
      }
      if (!url.startsWith(COINGECKO_DEMO_BASE)) return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
      if (refuse?.test(url)) return planRestricted();
      if (url.includes("/simple/networks/solana/token_price/")) {
        const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
        const price: Record<string, string> = { [TOKEN]: "2", [USDC_MINT]: "1", [WSOL_MINT]: "150" };
        return json({
          data: {
            attributes: {
              token_prices: Object.fromEntries(asked.map((m) => [m, price[m] ?? "1"])),
              h24_price_change_percentage: { [TOKEN]: "1.5" },
            },
          },
        });
      }
      if (url.includes("/tokens/multi/")) {
        return json({
          data: [
            {
              id: `solana_${TOKEN}`,
              attributes: {
                address: TOKEN,
                name: "Test Token",
                symbol: "TST",
                image_url: "https://assets.example.test/tst.png",
                total_reserve_in_usd: "250000",
                volume_usd: { h24: "5000" },
              },
              relationships: { top_pools: { data: [{ id: `solana_${TOP_POOL}` }] } },
            },
          ],
          included: [poolBody(TOP_POOL, "240000")],
        });
      }
      if (url.includes(`/tokens/${TOKEN}/pools`))
        return json({ data: [poolBody(TOP_POOL, "240000"), poolBody(POOL, "9000")] });
      if (url.includes("/pools/multi/")) return json({ data: [poolBody(POOL, "9000")] });
      if (url.includes(`/tokens/${TOKEN}/info`)) {
        return json({
          data: {
            id: `solana_${TOKEN}`,
            type: "token",
            attributes: {
              holders: { count: 1234, distribution_percentage: { top_10: "41.5" } },
              developer_holding_percentage: "2.5",
              mint_authority: "no",
              freeze_authority: "no",
            },
          },
        });
      }
      if (url.includes("/coins/list")) return json([]);
      if (url.includes("/coins/markets")) return json([]);
      if (url.includes("/trending_pools") || url.includes("/new_pools")) {
        const included = [170, 171].map((n) => ({
          id: `solana_${testMint(n)}`,
          type: "token",
          attributes: { address: testMint(n), name: `Listed ${n}`, symbol: `L${n}`, image_url: null },
        }));
        return json({ data: [listed(70), listed(71)], included });
      }
      return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
    },
  });
}

async function walletAndPage(refuse: RegExp | null) {
  const seen: Seen[] = [];
  const engine = demoEngine(refuse, seen);
  const w = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
  if (!w.ok) throw new Error(`${w.error.code}: ${w.error.message}`);
  const t = await engine.token(TOKEN, TEST_WALLET, { snapshotId: w.value.snapshotId });
  if (!t.ok) throw new Error(`${t.error.code}: ${t.error.message}`);
  return { report: WalletReport.parse(w.value), page: TokenDetail.parse(t.value), seen, engine };
}
const tile = (page: TokenDetail, id: string) => page.tiles.find((x) => x.id === id)!.value;

describe("Demo plan, end to end on fake sources", () => {
  it("every CoinGecko call goes to the Demo API with the Demo header; the wallet and its token page are whole", async () => {
    const { report, page, seen } = await walletAndPage(null);
    const cg = seen.filter((s) => s.url.includes("coingecko"));
    expect(cg.length).toBeGreaterThan(0);
    for (const s of cg) {
      expect(s.url.startsWith(`${COINGECKO_DEMO_BASE}/`)).toBe(true);
      expect(s.headers["x-cg-demo-api-key"]).toBe(DEMO_KEY);
      expect(s.headers["x-cg-pro-api-key"]).toBeUndefined();
    }
    expect(report.totals.onScreenUsd.value).toBe(2000);
    expect(tile(page, "holders")).toMatchObject({ value: 1234, source: "coingecko" });
  });
});

/**
 * CoinGecko's Demo API reference lists every endpoint, parameter and field Lowtide uses (4 Dec 2026), so nothing here is
 * refused today. If CoinGecko ever refuses one for the plan (error 10005), only the values that call gives say "Not
 * available" (never 0, never a guess) and the rest of the page still works.
 */
describe("a call the plan refuses: only its own values are Not available", () => {
  it("token info (holders, top-10 share, creator share): those three tiles; the price, the sale and the pool tiles stay", async () => {
    const { report, page } = await walletAndPage(/\/tokens\/[^/]+\/info/);
    for (const id of ["holders", "top10_holders", "creator_share"])
      expect(tile(page, id)).toMatchObject({ value: null, source: "coingecko" });
    expect(tile(page, "pool_size")).toMatchObject({ value: 9000 });
    expect(page.holding.priceUsd).toMatchObject({ value: 2 });
    expect(page.holding.sellNowUsd).toMatchObject({ value: 1900 });
    expect(report.totals.ifSoldNowUsd.value).toBe(1900);
  });

  it("pools/multi (the route pool’s size, volume and age): the tiles fall back to the top pool CoinGecko names, never 0", async () => {
    const { page } = await walletAndPage(/\/pools\/multi\//);
    expect(tile(page, "pool_size")).toMatchObject({ value: 240000 });
    expect(page.holding.sellNowUsd).toMatchObject({ value: 1900 });
    expect(tile(page, "holders")).toMatchObject({ value: 1234 });
  });

  it("tokens/multi with top_pools (name, logo, pool total): the wallet still prices and sells the token", async () => {
    const { report, page } = await walletAndPage(/\/tokens\/multi\//);
    const row = report.holdings.find((h) => h.token.mint === TOKEN)!;
    expect(row.token.logoUrl).toBeNull();
    expect(row.onScreenUsd.value).toBe(2000);
    expect(row.sellNowUsd.value).toBe(1900);
    expect(tile(page, "holders")).toMatchObject({ value: 1234 });
  });

  it("the token’s pool list (Check’s pool count): the count is Not available, the price and name stay", async () => {
    const r = await demoEngine(/\/tokens\/[^/]+\/pools/).tokenInfo(TOKEN);
    if (!r.ok) throw new Error(r.error.message);
    const t = TokenInfo.parse(r.value);
    expect(t.pools.count).toMatchObject({ value: null, source: "coingecko" });
    expect(t.price.usd).toMatchObject({ value: 2 });
    expect(t.token.symbol).toBe("TST");
  });

  it("a market list (trending or new pools): that list is Not available right now, the other still shows", async () => {
    const engine = demoEngine(/\/trending_pools/);
    const r = await engine.marketLists();
    if (!r.ok) throw new Error(r.error.message);
    const lists = MarketLists.parse(r.value);
    expect(lists.trending).toMatchObject({ value: null, source: "coingecko" });
    expect("rows" in lists.new && lists.new.rows.length).toBeGreaterThan(0);
  });
});
