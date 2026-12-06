/**
 * Addresses a wallet report cannot answer, from fake sources. TEST DATA: generated keys and made-up amounts, not
 * market data. Each is its own typed error, never "Balances are down".
 */
import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import { API_ERROR_STATUS, ApiErrorBody, WALLET_HOLDINGS_MAX } from "@/contracts";
import { TEST_WALLET } from "@/contracts/test-factory";
import { createEngine } from "./engine";
import { SPL_TOKEN_PROGRAM } from "./sources/rpc";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Generated keys for many different tokens (two bytes of index, the rest 9s). */
const manyMint = (i: number) => {
  const b = new Uint8Array(32).fill(9);
  b[0] = i & 255;
  b[1] = i >> 8;
  return bs58.encode(b);
};

const tokenAccount = (i: number, mint: string) => ({
  pubkey: manyMint(10_000 + i),
  account: {
    lamports: 2_039_280,
    owner: SPL_TOKEN_PROGRAM,
    data: {
      program: "spl-token",
      parsed: {
        type: "account",
        info: { mint, state: "initialized", tokenAmount: { amount: "5000000", decimals: 6 } },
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
      info: { decimals: 6, supply: "1000000000000", mintAuthority: null, freezeAuthority: null },
    },
  },
};

/** The address's own account as read with a one-byte slice at 165: none (a wallet), an 82-byte SPL mint or a token account. */
const NO_ACCOUNT = null;
const MINT_ACCOUNT = {
  owner: SPL_TOKEN_PROGRAM,
  space: 82,
  lamports: 1_461_600,
  executable: false,
  data: ["", "base64"],
};
const TOKEN_ACCOUNT = {
  owner: SPL_TOKEN_PROGRAM,
  space: 165,
  lamports: 2_039_280,
  executable: false,
  data: ["", "base64"],
};

/** A wallet holding `n` different tokens, each priced at $1. `own` is the address's own account. */
function walletOf(n: number, calls: string[], own: unknown = NO_ACCOUNT, rpcDown = false) {
  const mints = Array.from({ length: n }, (_, i) => manyMint(i));
  return async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push(url);
    if (url.startsWith("https://rpc.test")) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      const ctx = { context: { slot: 1 } };
      if (method === "getMultipleAccounts" && (params[1] as { encoding?: string }).encoding === "base64") {
        return rpcDown
          ? json({ error: "busy" }, 503)
          : json({ result: { ...ctx, value: (params[0] as string[]).map(() => own) } });
      }
      if (method === "getBalance") return json({ result: { ...ctx, value: 0 } });
      if (method === "getTokenAccountsByOwner") {
        const spl = (params[1] as { programId: string }).programId === SPL_TOKEN_PROGRAM;
        return json({ result: { ...ctx, value: spl ? mints.map((m, i) => tokenAccount(i, m)) : [] } });
      }
      if (method === "getMultipleAccounts")
        return json({ result: { ...ctx, value: (params[0] as string[]).map(() => mintAccount) } });
      if (method === "getEpochInfo") return json({ result: { epoch: 800 } });
      return json({ error: { code: -32601, message: "not in this test" } });
    }
    if (url.includes("/simple/networks/solana/token_price/")) {
      const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
      return json({ data: { attributes: { token_prices: Object.fromEntries(asked.map((m) => [m, "1"])) } } });
    }
    if (url.includes("/tokens/multi/")) {
      const asked = new URL(url).pathname.split("/").at(-1)!.split(",");
      return json({
        data: asked.map((m, i) => ({
          id: `solana_${m}`,
          attributes: { address: m, name: `Test ${i}`, symbol: `T${i}`, price_usd: "1", total_reserve_in_usd: "1000" },
        })),
      });
    }
    if (url.includes("/coins/")) return json([]);
    return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
  };
}

const engineWith = (fetch: (url: string, init?: RequestInit) => Promise<Response>) =>
  createEngine({
    fetch,
    config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
  });

describe("a wallet with more tokens than one report carries", () => {
  it("is a 422 too_many_accounts with how many rows it found, and no sell quote is asked", async () => {
    const calls: string[] = [];
    const r = await engineWith(walletOf(WALLET_HOLDINGS_MAX + 1, calls)).wallet(TEST_WALLET, { waitMs: 0 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatchObject({
      code: "too_many_accounts",
      limit: WALLET_HOLDINGS_MAX,
      found: WALLET_HOLDINGS_MAX + 1,
    });
    // A size limit, not an outage, with the counts written out.
    expect(r.error.message).toBe(
      `This wallet has ${WALLET_HOLDINGS_MAX + 1} token accounts, and Lowtide reads up to ${WALLET_HOLDINGS_MAX} on the public Solana RPC. It's a size limit, not an outage.`,
    );
    expect(API_ERROR_STATUS[r.error.code]).toBe(422);
    expect(ApiErrorBody.safeParse({ error: r.error }).success).toBe(true);
    expect(calls.some((u) => u.startsWith("https://jup.test"))).toBe(false);
  });

  it("a wallet at the limit is a report", async () => {
    const calls: string[] = [];
    const r = await engineWith(walletOf(WALLET_HOLDINGS_MAX, calls)).wallet(TEST_WALLET, { waitMs: 0 });
    expect(r.ok && r.value.holdings.length).toBe(WALLET_HOLDINGS_MAX);
  });
});

describe("a token mint or a token account asked for as a wallet", () => {
  it("a mint is a 422 not_a_wallet with isMint and the Blink’s words, and no sell quote is asked", async () => {
    const calls: string[] = [];
    const r = await engineWith(walletOf(3, calls, MINT_ACCOUNT)).wallet(TEST_WALLET, { waitMs: 0 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatchObject({ code: "not_a_wallet", isMint: true });
    expect(r.error.message).toBe("That's a token address, not a wallet. Paste a wallet address to see how real it is.");
    expect(API_ERROR_STATUS[r.error.code]).toBe(422);
    expect(ApiErrorBody.safeParse({ error: r.error }).success).toBe(true);
    expect(calls.some((u) => u.startsWith("https://jup.test"))).toBe(false);
  });

  it("a token account is a 422 not_a_wallet without isMint", async () => {
    const calls: string[] = [];
    const r = await engineWith(walletOf(3, calls, TOKEN_ACCOUNT)).wallet(TEST_WALLET, { waitMs: 0 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatchObject({ code: "not_a_wallet", isMint: false });
    expect(r.error.message).toBe("That's not a wallet address. Check it and paste again.");
    expect(ApiErrorBody.safeParse({ error: r.error }).success).toBe(true);
    expect(calls.some((u) => u.startsWith("https://jup.test"))).toBe(false);
  });

  it("the token page under it is the same 422", async () => {
    const engine = engineWith(walletOf(3, [], MINT_ACCOUNT));
    const r = await engine.token(manyMint(0), TEST_WALLET);
    expect(!r.ok && r.error.code).toBe("not_a_wallet");
  });

  it("when the kind cannot be read, the address is read as a wallet, as before", async () => {
    const r = await engineWith(walletOf(3, [], MINT_ACCOUNT, true)).wallet(TEST_WALLET, { waitMs: 0 });
    expect(r.ok && r.value.holdings.length).toBe(3);
  });

  it("a wallet (no account of its own, or a system account) is a report", async () => {
    const r = await engineWith(walletOf(3, [])).wallet(TEST_WALLET, { waitMs: 0 });
    expect(r.ok && r.value.holdings.length).toBe(3);
  });
});
