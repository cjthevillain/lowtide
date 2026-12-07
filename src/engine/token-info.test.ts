/**
 * TokenInfo from fake sources. TEST DATA: every number below is a synthetic input chosen to exercise the rules (pools
 * out of order, a coin with no Solana mint for the lookalike check, a Token-2022 transfer fee). It is not market data.
 * Real-data checks live in golden.test.ts.
 */
import { describe, expect, it } from "vitest";
import { TokenInfo } from "@/contracts";
import { testMint } from "@/contracts/test-factory";
import { PRICE_CACHE_SEC } from "@/contracts/rules";
import { createEngine } from "./engine";
import { SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from "./sources/rpc";

const PLAIN = testMint(71); // listed, three pools out of order plus one more
const FAKE_BTC = testMint(72); // Token-2022, 1.5% transfer fee, symbol BTC: Bitcoin has no Solana mint
const UNLISTED = testMint(73); // CoinGecko does not list it; the name comes from on-chain metadata
const WALLET_LIKE = testMint(74); // not a mint account at all
const pool = (n: number) => testMint(80 + n);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function mintAccount(mint: string) {
  if (mint === WALLET_LIKE) return null;
  const t22 = mint === FAKE_BTC || mint === UNLISTED;
  const extensions =
    mint === FAKE_BTC
      ? [
          {
            extension: "transferFeeConfig",
            state: {
              olderTransferFee: { epoch: 1, transferFeeBasisPoints: 150, maximumFee: 1_000_000 },
              newerTransferFee: { epoch: 1, transferFeeBasisPoints: 150, maximumFee: 1_000_000 },
            },
          },
        ]
      : mint === UNLISTED
        ? [{ extension: "tokenMetadata", state: { name: "Quiet Token", symbol: "QUIET" } }]
        : undefined;
  return {
    owner: t22 ? TOKEN_2022_PROGRAM : SPL_TOKEN_PROGRAM,
    lamports: 1_461_600,
    data: {
      program: t22 ? "spl-token-2022" : "spl-token",
      parsed: {
        type: "mint",
        info: {
          decimals: 6,
          supply: "1000000000000",
          mintAuthority: mint === FAKE_BTC ? testMint(90) : null,
          freezeAuthority: null,
          ...(extensions ? { extensions } : {}),
        },
      },
    },
  };
}

const poolOf = (n: number, reserve: string | null, created: string | null) => ({
  id: `solana_${pool(n)}`,
  type: "pool",
  attributes: {
    address: pool(n),
    name: `PLAIN / SOL ${n}`,
    reserve_in_usd: reserve,
    volume_usd: { h24: "100" },
    pool_created_at: created,
    pool_fee_percentage: n === 2 ? "0.25" : null,
  },
  relationships: { dex: { data: { id: n === 1 ? "raydium" : "orca" } } },
});
/** CoinGecko's pool list for PLAIN, in its own order (not by reserve). */
const plainPools = [
  poolOf(1, "1000", "2026-11-01T00:00:00Z"),
  poolOf(2, "90000", "2026-12-03T00:00:00Z"),
  poolOf(3, null, null),
  poolOf(4, "5000", null),
];
let poolListDown = false;

function fakeFetch(calls: string[]): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    calls.push(url);
    if (url.startsWith("https://rpc.test")) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      if (method === "getMultipleAccounts")
        return json({ result: { context: { slot: 1 }, value: (params[0] as string[]).map(mintAccount) } });
      if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
    }
    if (url.includes("/simple/networks/solana/token_price/"))
      return json({
        data: {
          attributes: {
            token_prices: { [PLAIN]: "0.5", [FAKE_BTC]: "0.002" },
            h24_price_change_percentage: { [PLAIN]: "-3.5" },
          },
        },
      });
    if (url.includes("/tokens/multi/")) {
      // tokens/multi names one top pool per token, as CoinGecko does.
      const row = (mint: string, symbol: string, pools: number[]) => ({
        id: `solana_${mint}`,
        attributes: {
          address: mint,
          name: symbol === "BTC" ? "Bitcoin on Solana" : `Plain ${symbol}`,
          symbol,
          image_url: "https://assets.example.test/logo.png",
          price_usd: "1",
          total_reserve_in_usd: "96000",
          volume_usd: { h24: "400" },
        },
        relationships: { top_pools: { data: pools.map((n) => ({ id: `solana_${pool(n)}` })) } },
      });
      return json({
        data: [row(PLAIN, "PLAIN", [2]), row(FAKE_BTC, "BTC", [])].filter((d) => url.includes(d.attributes.address)),
        included: [plainPools[1]],
      });
    }
    // Holder facts: PLAIN's top 10 and creator both cross the flag lines; CoinGecko has no info for the others.
    if (url.includes(`/tokens/${PLAIN}/info`))
      return json({
        data: {
          attributes: {
            holders: { count: 1234, distribution_percentage: { top_10: "62.5" } },
            developer_holding_percentage: "12",
          },
        },
      });
    if (url.includes("/info")) return json({ status: { error_code: 404 } }, 404);
    if (url.includes(`/tokens/${PLAIN}/pools`))
      return poolListDown ? json({ error: "down" }, 500) : json({ data: plainPools });
    if (url.includes(`/tokens/${FAKE_BTC}/pools`)) return json({ data: [] });
    if (url.includes("/pools")) return json({ status: { error_code: 404 } }, 404);
    if (url.includes("/coins/list")) return json([{ id: "bitcoin", symbol: "btc", name: "Bitcoin", platforms: {} }]);
    if (url.includes("/coins/markets"))
      return json(
        url.includes("page=1") ? [{ id: "bitcoin", symbol: "btc", name: "Bitcoin", market_cap_rank: 1 }] : [],
      );
    return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
  };
}

function engine(calls: string[] = []) {
  return createEngine({
    fetch: fakeFetch(calls),
    config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
  });
}

describe('token info for "Check before you buy" (test data)', () => {
  it("name, logo, CoinGecko price and the three largest pools, largest first; no quotes asked", async () => {
    const calls: string[] = [];
    const r = await engine(calls).tokenInfo(PLAIN);
    if (!r.ok) throw new Error(r.error.message);
    const t = r.value;
    expect(TokenInfo.safeParse(t).success).toBe(true);
    expect(t.token).toMatchObject({
      mint: PLAIN,
      symbol: "PLAIN",
      name: "Plain PLAIN",
      logoUrl: "https://assets.example.test/logo.png",
      tokenProgram: "spl_token",
    });
    expect(t.price.usd).toMatchObject({ value: 0.5, source: "coingecko" });
    expect(t.price.change24hPct.value).toBe(-3.5);
    expect(t.pools.count).toMatchObject({ value: 4, source: "coingecko" });
    expect(t.pools.countCapped).toBe(false);
    expect(t.pools.totalReserveUsd.value).toBe(96000);
    expect(t.pools.top.map((p) => [p.address, p.reserveUsd.value, p.dex, p.feePct])).toEqual([
      [pool(2), 90000, "orca", 0.25],
      [pool(4), 5000, "orca", null],
      [pool(1), 1000, "raydium", null],
    ]);
    expect(t.lookalikeOf).toBeNull();
    expect(t.transferFeeBps.value).toBe(0);
    expect(t.attribution.text).toBe("Powered by CoinGecko API");
    expect(t.holders).toMatchObject({ count: { value: 1234 }, top10Pct: { value: 62.5 }, creatorPct: { value: 12 } });
    // The largest pool opened days ago, so its age does not stand out; the holder shares do.
    expect(t.reasons.map((x) => x.code)).toEqual(["top10", "creator_share"]);
    expect(t.reasons.map((x) => x.text)).toEqual([
      "The top 10 wallets hold 63% of the supply.",
      "The creator holds 12% of the supply.",
    ]);
    expect(t.verdict!.standsOut).toBe(2);
    expect(t.verdict!.checks.map((c) => [c.id, c.value, c.standsOut])).toEqual([
      ["pool_age", expect.stringMatching(/^\d+ days$/), false],
      ["price_24h", "Down 3.5%", false],
      ["top10", "Hold 63%", true],
      ["creator", "Holds 12%", true],
      ["lookalike", "None found", false],
      ["transfer_tax", "None", false],
      ["authorities", "Both off", false],
    ]);
    expect(calls.some((u) => u.includes("jup.test"))).toBe(false);
  });

  it("flags a lookalike of a coin with no Solana mint, and words the transfer fee and the mint authority", async () => {
    const r = await engine().tokenInfo(FAKE_BTC);
    if (!r.ok) throw new Error(r.error.message);
    const t = r.value;
    expect(t.lookalikeOf).toEqual({ mint: null, symbol: "BTC", name: "Bitcoin", coingeckoId: "bitcoin" });
    expect(t.transferFeeBps.value).toBe(150);
    expect(t.pools).toMatchObject({ count: { value: 0 }, countCapped: false, top: [] });
    // The line that is not one of the seven checks first, then the checks that stand out, in their order.
    expect(t.reasons.map((x) => x.code)).toEqual(["no_pools", "lookalike", "transfer_fee", "mint_authority"]);
    expect(t.reasons[1]!.text).toBe(
      "Same symbol as Bitcoin (BTC), a bigger coin that CoinGecko lists with no Solana address.",
    );
    expect(t.verdict!.standsOut).toBe(4);
    // No pools, no 24h change and no holder facts: those checks are not available, never 0, and never stand out.
    expect(t.verdict!.checks.map((c) => [c.id, c.value, c.standsOut])).toEqual([
      ["pool_age", null, false],
      ["price_24h", null, false],
      ["top10", null, false],
      ["creator", null, false],
      ["lookalike", "Same symbol as Bitcoin", true],
      ["transfer_tax", "1.5% each transfer", true],
      ["authorities", "Mint still on", true],
    ]);
    expect(t.holders!.top10Pct).toMatchObject({ value: null, reason: "not_listed" });
  });

  it("a token CoinGecko does not list: the on-chain name, and the price is not available (never 0)", async () => {
    const r = await engine().tokenInfo(UNLISTED);
    if (!r.ok) throw new Error(r.error.message);
    const t = r.value;
    expect(t.token).toMatchObject({ symbol: "QUIET", name: "Quiet Token", logoUrl: null, tokenProgram: "token_2022" });
    expect(t.price.usd).toMatchObject({ value: null, reason: "not_listed" });
    expect(t.pools.totalReserveUsd).toMatchObject({ value: null, reason: "not_listed" });
    expect(t.pools.count).toMatchObject({ value: null, reason: "not_listed" });
    expect(t.reasons.map((x) => x.code)).toEqual(["not_listed"]);
  });

  it("when the pool list cannot be read: the count is not available (never 0), the one top pool still shows", async () => {
    poolListDown = true;
    try {
      const r = await engine().tokenInfo(PLAIN);
      if (!r.ok) throw new Error(r.error.message);
      expect(r.value.pools.count).toMatchObject({ value: null, reason: "source_error" });
      expect(r.value.pools.top.map((p) => p.address)).toEqual([pool(2)]);
      expect(r.value.reasons.map((x) => x.code)).not.toContain("no_pools");
    } finally {
      poolListDown = false;
    }
  });

  it("an address that is not a token is a 404, and a second ask right after is served from memory", async () => {
    const calls: string[] = [];
    const e = engine(calls);
    expect(await e.tokenInfo(WALLET_LIKE)).toMatchObject({
      ok: false,
      error: { code: "not_found", message: "That address is not a token." },
    });
    await e.tokenInfo(PLAIN);
    const before = calls.length;
    expect(e.startsWork({ kind: "token_info", mint: PLAIN })).toBe(false);
    expect((await e.tokenInfo(PLAIN)).ok).toBe(true);
    expect(calls.length).toBe(before);
  });

  it("is reused for as long as a price is, then read again with a new price; its CoinGecko time is the price's", async () => {
    const T0 = Date.parse("2026-12-07T12:00:00.000Z");
    let t = T0;
    const calls: string[] = [];
    const e = createEngine({
      fetch: fakeFetch(calls),
      now: () => t,
      config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
    });
    const priceCalls = () => calls.filter((u) => u.includes("/simple/networks/solana/token_price/")).length;
    const first = await e.tokenInfo(PLAIN);
    if (!first.ok) throw new Error(first.error.message);
    expect(priceCalls()).toBe(1);

    t = T0 + PRICE_CACHE_SEC * 1000 - 1;
    expect(e.startsWork({ kind: "token_info", mint: PLAIN })).toBe(false);
    expect((await e.tokenInfo(PLAIN)).ok && priceCalls()).toBe(1);

    // Half the 60 s target: the info is put together again with a new price; the holders (15 min) are reused.
    t = T0 + PRICE_CACHE_SEC * 1000;
    expect(e.startsWork({ kind: "token_info", mint: PLAIN })).toBe(true);
    const again = await e.tokenInfo(PLAIN);
    if (!again.ok) throw new Error(again.error.message);
    expect(priceCalls()).toBe(2);
    expect(calls.filter((u) => u.includes(`/tokens/${PLAIN}/info`))).toHaveLength(1);
    expect(again.value.freshness.coingecko).toMatchObject({ fetchedAt: new Date(t).toISOString(), state: "live" });
  });
});
