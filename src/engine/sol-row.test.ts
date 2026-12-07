/**
 * The SOL row's name: native SOL reads Solana (SOL); wrapped SOL in a token account keeps CoinGecko's "Wrapped SOL".
 * TEST DATA from fake sources: made-up balances, the real wSOL mint.
 */
import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import type { Holding } from "@/contracts";
import { TEST_WALLET } from "@/contracts/test-factory";
import { createEngine } from "./engine";
import { WSOL_MINT } from "@/contracts/constants";
import { SPL_TOKEN_PROGRAM } from "./sources/rpc";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const SOL = 1_000_000_000n;

/** A wallet with `native` lamports and `wrapped` lamports of wSOL in a token account. */
function fakeFetch(native: bigint, wrapped: bigint) {
  return async (url: string, init?: RequestInit): Promise<Response> => {
    if (url.startsWith("https://rpc.test")) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      const ctx = { context: { slot: 1 } };
      if (method === "getMultipleAccounts" && (params[1] as { encoding?: string }).encoding === "base64")
        return json({ result: { ...ctx, value: [null] } });
      if (method === "getBalance") return json({ result: { ...ctx, value: Number(native) } });
      if (method === "getTokenAccountsByOwner") {
        const spl = (params[1] as { programId: string }).programId === SPL_TOKEN_PROGRAM;
        const acct = {
          pubkey: bs58.encode(new Uint8Array(32).fill(77)),
          account: {
            lamports: 2_039_280,
            owner: SPL_TOKEN_PROGRAM,
            data: {
              program: "spl-token",
              parsed: {
                type: "account",
                info: {
                  mint: WSOL_MINT,
                  state: "initialized",
                  tokenAmount: { amount: wrapped.toString(), decimals: 9 },
                },
              },
            },
          },
        };
        return json({ result: { ...ctx, value: spl && wrapped > 0n ? [acct] : [] } });
      }
      if (method === "getMultipleAccounts") {
        const mint = {
          owner: SPL_TOKEN_PROGRAM,
          lamports: 1,
          data: {
            program: "spl-token",
            parsed: { type: "mint", info: { decimals: 9, supply: "0", mintAuthority: null, freezeAuthority: null } },
          },
        };
        return json({ result: { ...ctx, value: (params[0] as string[]).map(() => mint) } });
      }
      if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
      return json({ error: { code: -32601, message: "not in this test" } });
    }
    if (url.includes("/simple/networks/solana/token_price/")) {
      const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
      return json({
        data: {
          attributes: { token_prices: Object.fromEntries(asked.map((m) => [m, m === WSOL_MINT ? "150" : "1"])) },
        },
      });
    }
    if (url.includes("/tokens/multi/")) {
      return json({
        data: [
          {
            id: `solana_${WSOL_MINT}`,
            attributes: {
              address: WSOL_MINT,
              name: "Wrapped SOL",
              symbol: "SOL",
              price_usd: "150",
              total_reserve_in_usd: "1000000",
            },
          },
        ],
      });
    }
    if (url.includes("/coins/") || url.includes("/pools")) return json(url.includes("/coins/") ? [] : { data: [] });
    if (url.startsWith("https://jup.test"))
      return json({ error: "no route in this test", errorCode: "NO_ROUTES_FOUND" }, 400);
    return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
  };
}

async function solRow(native: bigint, wrapped: bigint): Promise<Holding["token"]> {
  const engine = createEngine({
    fetch: fakeFetch(native, wrapped),
    config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
  });
  const r = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
  if (!r.ok) throw new Error(r.error.code);
  return r.value.holdings.find((h) => h.token.mint === WSOL_MINT)!.token;
}

describe("the SOL row (test data)", () => {
  it("native SOL reads Solana, symbol SOL", async () => {
    expect(await solRow(2n * SOL, 0n)).toMatchObject({ name: "Solana", symbol: "SOL" });
  });

  it("wrapped SOL in a token account keeps CoinGecko’s name", async () => {
    expect(await solRow(0n, 2n * SOL)).toMatchObject({ name: "Wrapped SOL", symbol: "SOL" });
  });

  it("both: the row is named for the larger part", async () => {
    expect(await solRow(2n * SOL, SOL)).toMatchObject({ name: "Solana" });
    expect(await solRow(SOL, 2n * SOL)).toMatchObject({ name: "Wrapped SOL" });
  });
});
