/**
 * Check's market lists and the token page's pool activity, from recorded CoinGecko answers:
 *  - fixtures/market-lists/<stamp>/ (trending_pools and new_pools, first page with both tokens of each pool; see
 *    scripts/fixtures/record-market-lists.ts)
 *  - fixtures/recorded/2026-12-02T18-12-19Z/coingecko/tokens-multi.json (the example basket's tokens with their top pools)
 * The made-up pools in the filter tests, and the fake sources in the engine tests (lists, mint accounts, quotes), are
 * test inputs, named as such. They are not market data.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MARKET_LIST_ROWS,
  MarketLists,
  PoolActivity,
  RoundTripCheck,
  marketListSkips,
  readsAsNumber,
} from "@/contracts";
import { testMint } from "@/contracts/test-factory";
import { createEngine } from "./engine";
import { byVolume, listedSide, marketListsOf, marketRowsOf } from "./market-lists";
import { CgPoolList, CgTokensMulti } from "./sources/schemas";
import {
  listedPoolsOf,
  tokensMultiOf,
  type CgListedPoolMeta,
  type CgListedToken,
  type CoinIndex,
} from "./sources/coingecko";
import { SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from "./sources/rpc";
import { fullSaleWords, poolActivityOf } from "./token";
import { pctRealWords } from "./words";
import { pctRealWhole } from "@/contracts/format";
import { pctRealText } from "@/components/app/data/insights";
import { testHolding } from "@/contracts/test-factory";

const root = path.resolve(import.meta.dirname, "../..");
const listsDir = (() => {
  const base = path.join(root, "fixtures/market-lists");
  return path.join(
    base,
    fs
      .readdirSync(base)
      .filter((d) => /^\d{4}-/.test(d))
      .sort()
      .at(-1)!,
  );
})();
const recorded = <T>(file: string) =>
  JSON.parse(fs.readFileSync(file, "utf8")) as { response: { status: number; body: T } };
const listBody = (kind: "trending" | "new") =>
  CgPoolList.parse(recorded(path.join(listsDir, `${kind}-pools.json`)).response.body);
const AT = Date.parse(path.basename(listsDir).replace(/T(\d\d)-(\d\d)-(\d\d)Z$/, "T$1:$2:$3Z"));

const WSOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const DELIA = "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6";
const INFINITE = "daKZvBEvEvtnX5nhHjoNiuSTWQu5EFWBEJDPkZnm7or";
const TED = "AXZohNbw1YC1R17kE7NCSAQmnRgaW5qHCR4Gchm13z5Z";
/** A generated test key (32 bytes of 7), standing in for a pool address and a seventh token. */
const TEST_KEY = "US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx";
const TEST_KEY_2 = "4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi";
const POOL = TEST_KEY;

const side = (mint: string, symbol: string, name = symbol): CgListedToken => ({ mint, symbol, name, logoUrl: null });
const SOL_SIDE = side(WSOL, "SOL", "Wrapped SOL");

/** A made-up listed pool (test input): base token first, SOL on the quote side unless given. */
const pool = (
  mint: string,
  symbol: string,
  name = symbol,
  quote: CgListedToken | null = SOL_SIDE,
): CgListedPoolMeta => ({
  address: POOL,
  name: `${symbol} / ${quote?.symbol ?? "SOL"}`,
  reserveUsd: 40_400,
  volume24hUsd: 1_200_000,
  createdAt: "2026-11-07T10:00:00Z",
  base: side(mint, symbol, name),
  quote,
});

describe("market list rows (the filters)", () => {
  it("skip SOL, USDC and USDT, a second pool of the same token, and names that read as a number or a %", () => {
    const rows = marketRowsOf(
      [
        pool(WSOL, "SOL", "Wrapped SOL"),
        pool(USDC, "USDC"),
        pool(USDT, "USDT"),
        pool(JUP, "JUP", "Jupiter"),
        pool(JUP, "JUP", "Jupiter"),
        pool(BONK, "34%"),
        pool(BONK, "BONK", "1,000"),
      ],
      AT,
    );
    expect(rows.map((r) => r.token.symbol)).toEqual(["JUP"]);
    expect(rows[0]).toMatchObject({
      pool: { reserveUsd: { value: 40_400 }, createdAt: "2026-11-07T10:00:00.000Z" },
      volume24hUsd: { value: 1_200_000 },
      lookalike: null,
    });
  });

  it("list the side that is not SOL, USDC or USDT; skip a pool with only those", () => {
    const jupFirst = pool(JUP, "JUP", "Jupiter");
    const solFirst = pool(WSOL, "SOL", "Wrapped SOL", side(BONK, "Bonk"));
    const usdtFirst = pool(USDT, "USDT", "USDT", side(DELIA, "DELIA", "Delia"));
    expect(listedSide(jupFirst)?.mint).toBe(JUP);
    expect(listedSide(solFirst)?.mint).toBe(BONK);
    expect(listedSide(usdtFirst)?.mint).toBe(DELIA);
    // SOL–USDC, USDC–USDT, SOL–wSOL (by symbol), and a pool whose other side is not given.
    expect(listedSide(pool(WSOL, "SOL", "Wrapped SOL", side(USDC, "USDC")))).toBeNull();
    expect(listedSide(pool(USDC, "USDC", "USD Coin", side(USDT, "USDT")))).toBeNull();
    expect(listedSide(pool(WSOL, "SOL", "Wrapped SOL", side(TEST_KEY, "wSOL")))).toBeNull();
    expect(listedSide(pool(WSOL, "SOL", "Wrapped SOL", null))).toBeNull();
    const rows = marketRowsOf(
      [
        pool(WSOL, "SOL", "Wrapped SOL", side(USDC, "USDC")),
        solFirst,
        jupFirst,
        pool(USDC, "USDC", "USD Coin", side(BONK, "Bonk")),
        usdtFirst,
      ],
      AT,
    );
    // Bonk once (the second Bonk pool is skipped), in CoinGecko's order.
    expect(rows.map((r) => r.token.symbol)).toEqual(["Bonk", "JUP", "DELIA"]);
  });

  it("carry the transfer fee in force (0 = none; unknown or out of range is null)", () => {
    const fees: Record<string, number | null> = {
      [JUP]: 0,
      [BONK]: 250,
      [DELIA]: null,
      [INFINITE]: 12_000,
      [TED]: 1.5,
    };
    const rows = marketRowsOf(
      [JUP, BONK, DELIA, INFINITE, TED, TEST_KEY].map((m, i) => pool(m, `T${i}`)),
      AT,
      null,
      (m) => fees[m] ?? null,
    );
    expect(rows.map((r) => r.transferFeeBps)).toEqual([0, 250, null, null, null, null]);
    expect(
      MarketLists.safeParse(
        marketListsOf(
          { ok: true, value: { pools: [pool(BONK, "BONK")], at: AT }, at: AT, ms: 0 },
          { ok: true, value: { pools: [], at: AT }, at: AT, ms: 0 },
          [],
          AT,
          null,
          () => 250,
        ),
      ).success,
    ).toBe(true);
  });

  it("keep CoinGecko’s order and stop at six", () => {
    const mints = [JUP, BONK, DELIA, INFINITE, TED, TEST_KEY, TEST_KEY_2];
    const rows = marketRowsOf(
      mints.map((m, i) => pool(m, `T${String.fromCharCode(65 + i)}`)),
      AT,
    );
    expect(rows.map((r) => r.token.symbol)).toEqual(["TA", "TB", "TC", "TD", "TE", "TF"]);
  });

  it("reads as a number: digits, %, $ and signs only", () => {
    for (const s of ["34%", "1,000", "$100", "+5", "−2.5%", "%"]) expect(readsAsNumber(s), s).toBe(true);
    for (const s of ["BB84", "4CHAN", "Pump 100x", "SOL"]) expect(readsAsNumber(s), s).toBe(false);
    expect(marketListSkips({ mint: JUP, symbol: "usdc", name: "Fake" })).toBe(true);
  });

  it("flag a lookalike (a pill, never a filter) when the coin list is here", () => {
    const big = { id: "jupiter-exchange-solana", symbol: "jup", name: "Jupiter", mint: JUP, rank: 60 };
    const index = {
      bySolanaMint: new Map([[JUP, big]]),
      bigBySymbol: new Map([["jup", [big]]]),
      bigByName: new Map([["jupiter", [big]]]),
    } as unknown as CoinIndex;
    const rows = marketRowsOf([pool(JUP, "JUP", "Jupiter"), pool(BONK, "JUP", "Not Jupiter")], AT, index);
    expect(rows.map((r) => [r.token.mint, r.lookalike])).toEqual([
      [JUP, false],
      [BONK, true],
    ]);
  });
});

describe("the recorded trending and new lists", () => {
  for (const kind of ["trending", "new"] as const) {
    it(`${kind}: the recorded answer gives six rows that keep the contract`, () => {
      const pools = listedPoolsOf(listBody(kind));
      expect(pools.length).toBeGreaterThan(MARKET_LIST_ROWS);
      const rows = marketRowsOf(pools, AT);
      expect(rows).toHaveLength(MARKET_LIST_ROWS);
      expect(new Set(rows.map((r) => r.token.mint)).size).toBe(rows.length);
      for (const r of rows) {
        expect(marketListSkips(r.token)).toBe(false);
        // CoinGecko's "missing" image is never a logo (the screen draws the letter avatar).
        expect(r.token.logoUrl ?? "").not.toMatch(/missing/);
      }
    });
  }

  it("the API answer from both recordings passes the MarketLists contract", () => {
    const ok = (kind: "trending" | "new") => ({
      ok: true as const,
      value: { pools: listedPoolsOf(listBody(kind)), at: AT },
      at: AT,
      ms: 0,
    });
    const lists = MarketLists.parse(marketListsOf(ok("trending"), ok("new"), [], AT));
    expect("rows" in lists.trending && lists.trending.rows.length).toBe(MARKET_LIST_ROWS);
    expect("rows" in lists.new && lists.new.kind).toBe("new");
    expect(lists.attribution.text).toBe("Powered by CoinGecko API");
  });

  it("Trading now runs by 24h volume, the column it heads; New pools keeps CoinGecko’s newest-first order", () => {
    const at = (vol: number | null, m: string, s: string) => ({ ...pool(m, s), volume24hUsd: vol });
    const pools = [at(5, JUP, "TA"), at(null, BONK, "TB"), at(900, DELIA, "TC"), at(5, INFINITE, "TD")];
    expect(byVolume(marketRowsOf(pools, AT)).map((r) => r.token.symbol)).toEqual(["TC", "TA", "TD", "TB"]);
    const res = { ok: true as const, value: { pools, at: AT }, at: AT, ms: 0 };
    const lists = MarketLists.parse(marketListsOf(res, res, [], AT));
    const symbols = (l: typeof lists.new) => ("rows" in l ? l.rows.map((r) => r.token.symbol) : []);
    expect(symbols(lists.trending)).toEqual(["TC", "TA", "TD", "TB"]);
    expect(symbols(lists.new)).toEqual(["TA", "TB", "TC", "TD"]);
  });

  it("a list CoinGecko could not give is Unknown (the screen says Not available right now), never sample rows", () => {
    const down = {
      ok: false as const,
      error: { kind: "http" as const, status: 503, message: "down" },
    } as unknown as Parameters<typeof marketListsOf>[0];
    const ok = { ok: true as const, value: { pools: listedPoolsOf(listBody("trending")), at: AT }, at: AT, ms: 0 };
    const lists = MarketLists.parse(marketListsOf(ok, down, [], AT));
    expect(lists.new).toMatchObject({ value: null, source: "coingecko" });
    expect("rows" in lists.new).toBe(false);
  });

  it("the contract refuses SOL or a stablecoin, a token twice, and a list under the other list’s name", () => {
    const ok = { ok: true as const, value: { pools: listedPoolsOf(listBody("trending")), at: AT }, at: AT, ms: 0 };
    const good = marketListsOf(ok, ok, [], AT);
    const list = good.trending as Extract<typeof good.trending, { rows: unknown }>;
    const withRow = (row: (typeof list.rows)[number]) => ({
      ...good,
      trending: { ...list, rows: [row, ...list.rows.slice(1)] },
    });
    expect(
      MarketLists.safeParse(withRow({ ...list.rows[0]!, token: { ...list.rows[0]!.token, mint: USDC } })).success,
    ).toBe(false);
    expect(
      MarketLists.safeParse({ ...good, trending: { ...list, rows: [list.rows[0]!, list.rows[0]!] } }).success,
    ).toBe(false);
    expect(MarketLists.safeParse({ ...good, trending: { ...list, kind: "new" } }).success).toBe(false);
  });
});

describe("pool activity (token page)", () => {
  const body = CgTokensMulti.parse(
    recorded(path.join(root, "fixtures/recorded/2026-12-02T18-12-19Z/coingecko/tokens-multi.json")).response.body,
  );
  const tokens = tokensMultiOf(body, Date.parse("2026-12-02T18:12:30Z"));
  const DELIA = [...tokens.values()].find((t) => t.symbol === "DELIA")!;

  it("reads trades and price changes from the biggest pool the engine already fetched", () => {
    const a = poolActivityOf({ mint: DELIA.mint, topPools: DELIA.topPools })!;
    expect(a).not.toBeNull();
    expect(PoolActivity.safeParse(a).success).toBe(true);
    expect(a.pool.name).toBe("DELIA / SOL");
    expect(a.source).toBe("coingecko");
    const t = a.trades;
    expect(t.m5.buys).toBeLessThanOrEqual(t.h1.buys);
    expect(t.h1.buys).toBeLessThanOrEqual(t.h6.buys);
    expect(t.h6.sells).toBeLessThanOrEqual(t.h24.sells);
    expect(t.h24.buyers).toBeLessThanOrEqual(t.h24.buys);
    // The raw numbers, word for word from the recording.
    const raw = (body.included as { id: string; attributes: { transactions: Record<string, unknown> } }[]).find(
      (p) => p.id === `solana_${a.pool.address}`,
    )!;
    expect(raw.attributes.transactions.h24).toMatchObject(t.h24);
  });

  it("every recorded token whose biggest pool is its own gets activity; SOL (quote side of MONERO / SOL) gets none", () => {
    for (const t of tokens.values()) {
      const a = poolActivityOf({ mint: t.mint, topPools: t.topPools });
      if (t.symbol === "SOL") expect(a).toBeNull();
      else if (a) expect(PoolActivity.safeParse(a).success, t.symbol ?? t.mint).toBe(true);
    }
  });

  it("the contract refuses windows that do not nest, and more buyers than buys", () => {
    const a = poolActivityOf({ mint: DELIA.mint, topPools: DELIA.topPools })!;
    expect(
      PoolActivity.safeParse({ ...a, trades: { ...a.trades, m5: { ...a.trades.h24, buys: a.trades.h24.buys + 1 } } })
        .success,
    ).toBe(false);
    expect(
      PoolActivity.safeParse({ ...a, trades: { ...a.trades, h24: { ...a.trades.h24, buyers: a.trades.h24.buys + 1 } } })
        .success,
    ).toBe(false);
  });
});

describe("% real in words", () => {
  it("is rounded down like every % real on screen, and capped at 100", () => {
    expect(pctRealWords(92.9)).toBe("92%");
    expect(pctRealWords(91.6)).toBe("91%");
    expect(pctRealWords(99.97)).toBe("99%");
    expect(pctRealWords(100)).toBe("100%");
    expect(pctRealWords(104.2)).toBe("100%");
    expect(pctRealWords(-3)).toBe("0%");
  });

  it("the words and the pill agree at every hundredth from 0 to 101 (92.96 is 92% in both, never 93%)", () => {
    for (let i = 0; i <= 10_100; i++) {
      const v = i / 100;
      expect(pctRealWords(v), String(v)).toBe(`${pctRealWhole(Math.min(v, 100))}%`);
    }
    expect(pctRealWords(92.96)).toBe("92%");
  });

  it("a row that keeps 92.96%: its pill and the token page’s line both say 92% (the 20:30 case read 92% and 93%)", () => {
    // TEST DATA: a $1,000 row whose sale pays $929.60.
    const h = testHolding(5, 1000, 929.6, "price_slips");
    expect(pctRealText(h)).toBe("92%");
    expect(fullSaleWords(((h.sellNowUsd.value ?? 0) / (h.onScreenUsd.value ?? 1)) * 100)).toBe(
      "Selling the whole bag pays 92% of the screen price.",
    );
  });
});

describe("the engine’s market lists and checked status (fake sources, test data)", () => {
  // TEST DATA: made-up mints, pools, fees and prices that exercise the rules. Not market data.
  const FEE = testMint(121); // Token-2022, 2.5% transfer fee; listed on the quote side of a SOL pool
  const LOOK = testMint(122); // symbol JUP, name Jupiter, but not Jupiter's mint
  const PLAIN = testMint(123); // plain SPL token
  const DRY = testMint(124); // its named top pool is empty and idle, but another of its pools holds $5,000
  const GONE = testMint(125); // every pool empty and idle
  const pid = (n: number) => testMint(130 + n);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const token = (mint: string, symbol: string, name = symbol) => ({
    id: `solana_${mint}`,
    type: "token",
    attributes: { address: mint, name, symbol, image_url: null },
  });
  const listed = (n: number, base: string, quote: string) => ({
    id: `solana_${pid(n)}`,
    type: "pool",
    attributes: {
      address: pid(n),
      name: `pool ${n}`,
      reserve_in_usd: "40000",
      volume_usd: { h24: "9000" },
      pool_created_at: "2026-12-01T00:00:00Z",
    },
    relationships: { base_token: { data: { id: `solana_${base}` } }, quote_token: { data: { id: `solana_${quote}` } } },
  });
  const poolOf = (n: number, reserve: string, vol: string) => ({
    id: `solana_${pid(n)}`,
    type: "pool",
    attributes: {
      address: pid(n),
      name: `pool ${n}`,
      reserve_in_usd: reserve,
      volume_usd: { h24: vol },
      pool_created_at: null,
      pool_fee_percentage: null,
    },
    relationships: { dex: { data: { id: "orca" } } },
  });
  const mintAccount = (mint: string) => ({
    owner: mint === FEE ? TOKEN_2022_PROGRAM : SPL_TOKEN_PROGRAM,
    lamports: 1_461_600,
    data: {
      program: mint === FEE ? "spl-token-2022" : "spl-token",
      parsed: {
        type: "mint",
        info: {
          decimals: 6,
          supply: "1000000000000",
          mintAuthority: null,
          freezeAuthority: null,
          ...(mint === FEE
            ? {
                extensions: [
                  {
                    extension: "transferFeeConfig",
                    state: {
                      olderTransferFee: { epoch: 1, transferFeeBasisPoints: 250, maximumFee: 1_000_000 },
                      newerTransferFee: { epoch: 1, transferFeeBasisPoints: 250, maximumFee: 1_000_000 },
                    },
                  },
                ],
              }
            : {}),
        },
      },
    },
  });

  function fakeFetch(calls: string[], mintBatches: string[][]): (url: string, init?: RequestInit) => Promise<Response> {
    return async (url, init) => {
      calls.push(url);
      if (url.startsWith("https://rpc.test")) {
        const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
        if (method === "getMultipleAccounts") {
          mintBatches.push(params[0] as string[]);
          return json({ result: { context: { slot: 1 }, value: (params[0] as string[]).map(mintAccount) } });
        }
        if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
      }
      if (url.includes("/trending_pools")) {
        return json({
          data: [listed(1, WSOL, FEE), listed(2, LOOK, WSOL), listed(3, WSOL, USDC)],
          included: [
            token(WSOL, "SOL", "Wrapped SOL"),
            token(FEE, "FEE", "Fee Token"),
            token(LOOK, "JUP", "Jupiter"),
            token(USDC, "USDC", "USD Coin"),
          ],
        });
      }
      if (url.includes("/new_pools"))
        return json({
          data: [listed(4, PLAIN, USDC), listed(5, FEE, WSOL)],
          included: [token(PLAIN, "PLAIN", "Plain"), token(FEE, "FEE", "Fee Token")],
        });
      if (url.includes("/coins/list"))
        return json([{ id: "jupiter-exchange-solana", symbol: "jup", name: "Jupiter", platforms: { solana: JUP } }]);
      if (url.includes("/coins/markets"))
        return json(
          url.includes("page=1")
            ? [{ id: "jupiter-exchange-solana", symbol: "jup", name: "Jupiter", market_cap_rank: 60 }]
            : [],
        );
      if (url.includes("/simple/networks/solana/token_price/")) {
        const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
        return json({
          data: {
            attributes: {
              token_prices: Object.fromEntries(asked.map((m) => [m, "1"])),
              h24_price_change_percentage: {},
            },
          },
        });
      }
      if (url.includes("/tokens/multi/")) {
        const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
        const row = (mint: string, symbol: string, top: number) => ({
          id: `solana_${mint}`,
          attributes: {
            address: mint,
            name: `Test ${symbol}`,
            symbol,
            price_usd: "1",
            total_reserve_in_usd: "10",
            volume_usd: { h24: "0" },
          },
          relationships: { top_pools: { data: [{ id: `solana_${pid(top)}` }] } },
        });
        return json({
          data: [row(DRY, "DRY", 10), row(GONE, "GONE", 11)].filter((r) => asked.includes(r.attributes.address)),
          included: [poolOf(10, "10", "0"), poolOf(11, "10", "0")],
        });
      }
      if (url.includes(`/tokens/${DRY}/pools`)) return json({ data: [poolOf(10, "10", "0"), poolOf(12, "5000", "0")] });
      if (url.includes(`/tokens/${GONE}/pools`)) return json({ data: [poolOf(11, "10", "0")] });
      if (url.startsWith("https://jup.test/swap/v1/quote"))
        return json({ error: "no route in this test", errorCode: "NO_ROUTES_FOUND" }, 400);
      return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
    };
  }
  const engineWith = (calls: string[] = [], mintBatches: string[][] = []) =>
    createEngine({
      fetch: fakeFetch(calls, mintBatches),
      config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
    });

  it("the listed side, a Lookalike pill and the transfer fee, from one mint read per list refresh", async () => {
    const calls: string[] = [];
    const batches: string[][] = [];
    const engine = engineWith(calls, batches);
    const [a, b] = await Promise.all([engine.marketLists(), engine.marketLists()]);
    const c = await engine.marketLists();
    expect(a.ok && b.ok && c.ok).toBe(true);
    if (!a.ok) return;
    const trending = a.value.trending as Extract<MarketLists["trending"], { rows: unknown }>;
    const fresh = a.value.new as Extract<MarketLists["new"], { rows: unknown }>;
    // SOL–USDC is skipped; FEE is listed from the quote side of its SOL pool.
    expect(trending.rows.map((r) => [r.token.symbol, r.lookalike, r.transferFeeBps])).toEqual([
      ["FEE", false, 250],
      ["JUP", true, 0],
    ]);
    expect(fresh.rows.map((r) => [r.token.symbol, r.transferFeeBps])).toEqual([
      ["PLAIN", 0],
      ["FEE", 250],
    ]);
    // Three asks, one list refresh: each list read once, one getMultipleAccounts for the three listed mints.
    expect(calls.filter((u) => u.includes("/trending_pools"))).toHaveLength(1);
    expect(calls.filter((u) => u.includes("/new_pools"))).toHaveLength(1);
    expect(batches).toHaveLength(1);
    expect(new Set(batches[0])).toEqual(new Set([FEE, LOOK, PLAIN]));
    expect(c.ok && c.value).toBe(a.value);
  });

  it("a cold engine starts work for the lists and a check; once both are cached it does not", async () => {
    const engine = engineWith();
    expect(engine.startsWork({ kind: "market_lists" })).toBe(true);
    expect(engine.startsWork({ kind: "check", mint: DRY, usd: 100 })).toBe(true);
    expect((await engine.marketLists()).ok).toBe(true);
    expect((await engine.check(DRY, 100)).ok).toBe(true);
    expect(engine.startsWork({ kind: "market_lists" })).toBe(false);
    expect(engine.startsWork({ kind: "check", mint: DRY, usd: 100 })).toBe(false);
    // Another amount is a new check.
    expect(engine.startsWork({ kind: "check", mint: DRY, usd: 500 })).toBe(true);
  });

  it("a check with no route says Dead or No buyers by the wallet rows’ rule (every pool looked at before Dead)", async () => {
    const engine = engineWith();
    const dry = await engine.check(DRY, 100);
    const gone = await engine.check(GONE, 100);
    expect(dry.ok && gone.ok).toBe(true);
    if (!dry.ok || !gone.ok) return;
    expect(dry.value.rows.find((r) => r.putInUsd === 100)!.buy.kind).toBe("no_route");
    expect(dry.value.noRouteStatus).toBe("no_buyers");
    expect(gone.value.noRouteStatus).toBe("dead");
    expect(RoundTripCheck.safeParse(dry.value).success).toBe(true);
  });
});
