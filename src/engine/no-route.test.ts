/**
 * Two ways Jupiter finds no sale, and a pool that holds money on paper only. TEST DATA from fake sources: generated
 * keys and made-up amounts, in the shape seen live (a pool counting its unsold tokens at the last price, $600,695,
 * in a token CoinGecko gives $22.93 of liquidity, which Jupiter does not trade).
 */
import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import { NOT_TRADABLE_WORDS, RoundTripCheck, TokenDetail, WalletReport, type Holding } from "@/contracts";
import { TEST_WALLET } from "@/contracts/test-factory";
import { createEngine } from "./engine";
import { SPL_TOKEN_PROGRAM } from "./sources/rpc";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const key = (i: number) => bs58.encode(new Uint8Array(32).fill(i));

const PAPER = key(21); // Jupiter: TOKEN_NOT_TRADABLE; its one pool claims $600,695 and traded nothing
const QUIET = key(22); // Jupiter: NO_ROUTES_FOUND; its pool holds $5,000 and trades
const pool = (n: number, reserve: string, volume: string) => ({
  id: `solana_${key(n)}`,
  type: "pool",
  attributes: {
    address: key(n),
    name: `Pool ${n}`,
    reserve_in_usd: reserve,
    volume_usd: { h24: volume },
    pool_created_at: null,
    pool_fee_percentage: null,
  },
});
const POOLS: Record<string, ReturnType<typeof pool>> = {
  [PAPER]: pool(31, "600695", "0"),
  [QUIET]: pool(32, "5000", "1000"),
};
const CODES: Record<string, string> = { [PAPER]: "TOKEN_NOT_TRADABLE", [QUIET]: "NO_ROUTES_FOUND" };

function fakeFetch(): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    if (url.startsWith("https://rpc.test")) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      const ctx = { context: { slot: 1 } };
      if (method === "getMultipleAccounts" && (params[1] as { encoding?: string }).encoding === "base64")
        return json({ result: { ...ctx, value: [null] } });
      if (method === "getBalance") return json({ result: { ...ctx, value: 0 } });
      if (method === "getTokenAccountsByOwner") {
        const spl = (params[1] as { programId: string }).programId === SPL_TOKEN_PROGRAM;
        const acct = (i: number, mint: string) => ({
          pubkey: key(40 + i),
          account: {
            lamports: 2_039_280,
            owner: SPL_TOKEN_PROGRAM,
            data: {
              program: "spl-token",
              parsed: {
                type: "account",
                info: { mint, state: "initialized", tokenAmount: { amount: "100000000", decimals: 6 } },
              },
            },
          },
        });
        return json({ result: { ...ctx, value: spl ? [acct(0, PAPER), acct(1, QUIET)] : [] } });
      }
      if (method === "getMultipleAccounts") {
        const mint = {
          owner: SPL_TOKEN_PROGRAM,
          lamports: 1_461_600,
          data: {
            program: "spl-token",
            parsed: {
              type: "mint",
              info: { decimals: 6, supply: "1000000000000", mintAuthority: null, freezeAuthority: null },
            },
          },
        };
        return json({ result: { ...ctx, value: (params[0] as string[]).map(() => mint) } });
      }
      if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
      return json({ error: { code: -32601, message: "not in this test" } });
    }
    if (url.includes("/simple/networks/solana/token_price/")) {
      const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
      return json({ data: { attributes: { token_prices: Object.fromEntries(asked.map((m) => [m, "1"])) } } });
    }
    if (url.includes("/tokens/multi/")) {
      const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
      const total: Record<string, string> = { [PAPER]: "22.93", [QUIET]: "5010" };
      return json({
        data: asked.map((m) => ({
          id: `solana_${m}`,
          attributes: {
            address: m,
            name: m === PAPER ? "Paper" : "Quiet",
            symbol: m === PAPER ? "PAPER" : "QUIET",
            price_usd: "1",
            total_reserve_in_usd: total[m] ?? "0",
            volume_usd: { h24: "0" },
          },
          relationships: { top_pools: { data: POOLS[m] ? [{ id: POOLS[m].id }] : [] } },
        })),
        included: asked.flatMap((m) => (POOLS[m] ? [POOLS[m]] : [])),
      });
    }
    const listOf = /\/tokens\/([^/]+)\/pools/.exec(url)?.[1];
    if (listOf) return json({ data: POOLS[listOf] ? [POOLS[listOf]] : [] });
    if (url.includes("/coins/") || url.includes("/pools/multi/"))
      return json(url.includes("/coins/") ? [] : { data: [] });
    if (url.startsWith("https://jup.test/swap/v1/quote")) {
      const q = new URL(url).searchParams;
      const code = CODES[q.get("inputMint")!] ?? CODES[q.get("outputMint")!] ?? "NO_ROUTES_FOUND";
      return json({ error: "no route in this test", errorCode: code }, 400);
    }
    return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
  };
}

const engine = () =>
  createEngine({
    fetch: fakeFetch(),
    config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
  });
const rowOf = (r: WalletReport, mint: string) => r.holdings.find((h) => h.token.mint === mint) as Holding;

describe("no sale: not tradable vs no route, and a pool with money on paper only (test data)", () => {
  it("keeps TOKEN_NOT_TRADABLE apart in the data, both still read No buyers", async () => {
    const r = await engine().wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!r.ok) throw new Error(r.error.code);
    expect(WalletReport.safeParse(r.value).success).toBe(true);
    const paper = rowOf(r.value, PAPER);
    const quiet = rowOf(r.value, QUIET);
    expect(paper.quote).toMatchObject({ kind: "no_route", noRouteReason: "not_tradable" });
    expect(quiet.quote).toMatchObject({ kind: "no_route", noRouteReason: "no_route" });
    expect([paper.status, quiet.status]).toEqual(["no_buyers", "no_buyers"]);
    expect(paper.reasons.find((x) => x.code === "no_route")?.text).toBe(
      "No buyer came back for a sale of this size right now.",
    );
  });

  it("says the token’s liquidity for the biggest pool when the pool claims more, and flags the pool that does not trade", async () => {
    const r = await engine().wallet(TEST_WALLET, { waitMs: 10_000 });
    if (!r.ok) throw new Error(r.error.code);
    const paper = rowOf(r.value, PAPER);
    const quiet = rowOf(r.value, QUIET);
    expect(paper.biggestPoolReserveUsd?.value).toBe(600_695);
    expect(paper.liquidityUsd?.value).toBe(22.93);
    expect(paper.biggestPoolIdle).toBe(true);
    expect(paper.reasons.find((x) => x.code === "pool_size")?.text).toBe(
      "Its biggest pool still has $22.93 to sell into.",
    );
    expect(quiet.liquidityUsd?.value).toBe(5010);
    expect(quiet.biggestPoolIdle).toBe(false);
    expect(quiet.reasons.find((x) => x.code === "pool_size")?.text).toBe(
      "Its biggest pool still has $5,000 to sell into.",
    );
  });

  it("Check keeps the reason on its no-route legs", async () => {
    const c = await engine().check(PAPER, 100);
    if (!c.ok) throw new Error(c.error.code);
    expect(RoundTripCheck.safeParse(c.value).success).toBe(true);
    const legs = c.value.rows.flatMap((row) => [row.buy, row.sell]).filter((q) => q?.kind === "no_route");
    expect(legs.length).toBeGreaterThan(0);
    for (const q of legs) expect(q).toMatchObject({ noRouteReason: "not_tradable" });
    expect(c.value.reasons.find((x) => x.code === "no_buy_route")?.text).toBe(NOT_TRADABLE_WORDS.buy);
  });

  it("the token page shows one pool figure for a pool that did not trade: what a sale can reach, flagged idle", async () => {
    const t = await engine().token(PAPER, TEST_WALLET, { waitMs: 10_000 });
    if (!t.ok) throw new Error(t.error.code);
    expect(TokenDetail.safeParse(t.value).success).toBe(true);
    const tile = t.value.tiles.find((x) => x.id === "pool_size");
    expect(tile).toMatchObject({ idle: true, value: { value: 22.93 } });
    const quiet = await engine().token(QUIET, TEST_WALLET, { waitMs: 10_000 });
    if (!quiet.ok) throw new Error(quiet.error.code);
    const qt = quiet.value.tiles.find((x) => x.id === "pool_size");
    expect(qt?.idle).toBeUndefined();
    expect(qt?.value.value).toBe(5000);
  });

  it("Check’s token info says the largest pool did not trade, with the same figure", async () => {
    const i = await engine().tokenInfo(PAPER);
    if (!i.ok) throw new Error(i.error.code);
    expect(i.value.reasons.find((x) => x.code === "pool_idle")?.text).toBe(
      "Its largest pool has $22.93 to sell into, but nobody traded there in the last 24 hours.",
    );
    const q = await engine().tokenInfo(QUIET);
    if (!q.ok) throw new Error(q.error.code);
    expect(q.value.reasons.some((x) => x.code === "pool_idle")).toBe(false);
  });
});
