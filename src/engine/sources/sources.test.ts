import { describe, expect, it } from "vitest";
import { createContext } from "../context";
import type { FetchLike } from "../upstream";
import { CoinGecko, listedPoolsOf, tokensMultiOf } from "./coingecko";
import { Jupiter } from "./jupiter";
import {
  accountKindOf,
  activeTransferFee,
  oneSignerMessage,
  parseMint,
  SolanaRpc,
  SPL_TOKEN_PROGRAM,
  TOKEN_2022_PROGRAM,
  transferInForce,
} from "./rpc";
import { WSOL_MINT } from "@/contracts/constants";
import { FRESHNESS_TTL_SEC, PRICE_CACHE_SEC, QUOTE_CACHE_SEC } from "@/contracts/rules";
import { CgCoinsList, CgPoolList, CgTokensMulti, decodeEntities, GetBalance } from "./schemas";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const POOL = "US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx"; // generated test key, stands in for a pool

const res = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

function ctxWith(fetch: FetchLike, key: string | null = "test-key") {
  let t = 1_764_700_000_000;
  const ctx = createContext({
    fetch,
    now: () => t,
    sleep: async (ms) => void (t += ms),
    random: () => 0,
    config: { coingeckoKey: key, offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
  });
  return { ctx, advance: (ms: number) => void (t += ms) };
}

const quote = (inAmount: string, outAmount: string) => ({
  inputMint: JUP,
  inAmount,
  outputMint: USDC,
  outAmount,
  otherAmountThreshold: String((BigInt(outAmount) * 9950n) / 10000n),
  priceImpactPct: "0.001",
  slippageBps: 50,
  routePlan: [
    { swapInfo: { ammKey: POOL, label: "Test", inputMint: JUP, outputMint: USDC, inAmount, outAmount }, percent: 100 },
  ],
});

describe("Jupiter quotes: route, no route and error are three different answers", () => {
  it("a route carries the legs and the output as BigInt", async () => {
    const { ctx } = ctxWith(async () => res(200, quote("1000000", "250000")));
    const q = await new Jupiter(ctx).quote(JUP, USDC, 1_000_000n);
    expect(q).toMatchObject({ kind: "route", outAmount: 250_000n, inAmount: 1_000_000n, minOut: 248_750n });
    if (q.kind === "route")
      expect(q.legs).toEqual([
        {
          ammKey: POOL,
          label: "Test",
          inputMint: JUP,
          outputMint: USDC,
          inAmount: 1_000_000n,
          outAmount: 250_000n,
          percent: 100,
        },
      ]);
  });

  it("NO_ROUTES_FOUND and TOKEN_NOT_TRADABLE are no route; other 400s are errors", async () => {
    for (const code of ["NO_ROUTES_FOUND", "TOKEN_NOT_TRADABLE", "COULD_NOT_FIND_ANY_ROUTE"]) {
      const { ctx } = ctxWith(async () => res(400, { error: "x", errorCode: code }));
      expect((await new Jupiter(ctx).quote(JUP, USDC, 5n)).kind).toBe("no_route");
    }
    const { ctx } = ctxWith(async () => res(400, { error: "bad amount", errorCode: "INVALID_AMOUNT" }));
    expect(await new Jupiter(ctx).quote(JUP, USDC, 5n)).toMatchObject({ kind: "error", error: "http_error" });
  });

  it("schema drift and a quote for something else are errors, never numbers", async () => {
    const drift = ctxWith(async () => res(200, { ...quote("5", "1"), outAmount: 1.5 }));
    expect(await new Jupiter(drift.ctx).quote(JUP, USDC, 5n)).toMatchObject({ kind: "error", error: "bad_response" });
    const other = ctxWith(async () => res(200, quote("6", "1")));
    expect(await new Jupiter(other.ctx).quote(JUP, USDC, 5n)).toMatchObject({ kind: "error", error: "bad_response" });
  });

  it("caches by mint and amount, shares identical requests, and falls back to the last quote on a 429", async () => {
    let calls = 0;
    let limited = false;
    const { ctx, advance } = ctxWith(async () => {
      calls++;
      return limited ? res(429, {}, { "retry-after": "0" }) : res(200, quote("7", "3"));
    });
    const jup = new Jupiter(ctx);
    const [a, b] = await Promise.all([jup.quote(JUP, USDC, 7n), jup.quote(JUP, USDC, 7n)]);
    expect(a).toBe(b);
    expect(calls).toBe(1);
    await jup.quote(JUP, USDC, 7n);
    expect(calls).toBe(1); // reused: no time has passed
    advance(30_000);
    limited = true;
    const stale = await jup.quote(JUP, USDC, 7n);
    expect(stale.kind).toBe("route");
    expect(ctx.health.jupiter.snapshot().showingCachedFrom).not.toBeNull();
    advance(10 * 60_000); // past 10x the target: no stale value any more
    expect(await jup.quote(JUP, USDC, 7n)).toMatchObject({ kind: "error", error: "rate_limited" });
  });

  it("reuses a quote for QUOTE_CACHE_SEC; a rate-limited call still falls back on one up to 10x the target old", async () => {
    let calls = 0;
    let limited = false;
    const { ctx, advance } = ctxWith(async () => {
      calls++;
      return limited ? res(429, {}, { "retry-after": "0" }) : res(200, quote("7", "3"));
    });
    const jup = new Jupiter(ctx);
    const first = await jup.quote(JUP, USDC, 7n);
    expect(calls).toBe(1);
    advance(QUOTE_CACHE_SEC * 1000 - 1);
    expect(await jup.quote(JUP, USDC, 7n)).toBe(first);
    expect(calls).toBe(1); // still reused
    advance(1);
    const again = await jup.quote(JUP, USDC, 7n);
    expect(calls).toBe(2); // asked again at 10 s, well before the 40 s target
    expect(again).not.toBe(first);
    // Jupiter turns calls away: the last quote is served for 10x the 40 s target (not 10x the 10 s reuse), then not.
    limited = true;
    advance(FRESHNESS_TTL_SEC.jupiter * 10 * 1000 - 1);
    expect(await jup.quote(JUP, USDC, 7n)).toBe(again);
    expect(ctx.health.jupiter.snapshot().showingCachedFrom).not.toBeNull();
    advance(1);
    expect(await jup.quote(JUP, USDC, 7n)).toMatchObject({ kind: "error", error: "rate_limited" });
  });
});

describe("CoinGecko", () => {
  it("reuses a price for half its refresh target; a failed call still falls back on one up to 10x the target old", async () => {
    let up = true;
    let calls = 0;
    const { ctx, advance } = ctxWith(async () => {
      calls++;
      return up
        ? res(200, { data: { attributes: { token_prices: { [JUP]: "0.24" }, h24_price_change_percentage: {} } } })
        : res(400, { error: "down" });
    });
    const cg = new CoinGecko(ctx);
    const read = async () => (await cg.tokenPrices([JUP])).get(JUP);
    expect(await read()).toMatchObject({ kind: "ok" });
    expect(calls).toBe(1);
    advance(PRICE_CACHE_SEC * 1000 - 1);
    await read();
    expect(calls).toBe(1); // still reused
    advance(1);
    await read();
    expect(calls).toBe(2); // read again at half the 60 s target
    // CoinGecko fails: the last price is served for 10x the 60 s target (not 10x the shorter reuse), then it is an error.
    up = false;
    advance(450_000);
    expect(await read()).toMatchObject({ kind: "ok", value: { priceUsd: 0.24 } });
    advance(210_000);
    expect(await read()).toMatchObject({ kind: "error" });
  });

  it("without a key every call is a source error (never a price)", async () => {
    let called = false;
    const { ctx } = ctxWith(async () => {
      called = true;
      return res(200, {});
    }, null);
    const prices = await new CoinGecko(ctx).tokenPrices([JUP]);
    expect(prices.get(JUP)).toMatchObject({ kind: "error" });
    expect(called).toBe(false);
  });

  it("reads prices per mint; a mint left out is not listed; drift is an error", async () => {
    const { ctx } = ctxWith(async () =>
      res(200, {
        data: {
          attributes: { token_prices: { [JUP]: "0.24", [USDC]: "0" }, h24_price_change_percentage: { [JUP]: "-3.1" } },
        },
      }),
    );
    const p = await new CoinGecko(ctx).tokenPrices([JUP, USDC, WSOL_MINT]);
    expect(p.get(JUP)).toMatchObject({ kind: "ok", value: { priceUsd: 0.24, change24hPct: -3.1 } });
    expect(p.get(USDC)).toMatchObject({ kind: "ok", value: { priceUsd: null } }); // a 0 price is no price
    expect(p.get(WSOL_MINT)?.kind).toBe("not_listed");
    const drift = ctxWith(async () => res(200, { data: { prices: [] } }));
    expect((await new CoinGecko(drift.ctx).tokenPrices([JUP])).get(JUP)).toMatchObject({
      kind: "error",
      error: { error: "bad_response" },
    });
  });

  it("decodes HTML entities in names and symbols once, as they come in (test data)", () => {
    expect(decodeEntities("Fish &amp; Chips")).toBe("Fish & Chips");
    expect(decodeEntities("&lt;3 &quot;Moon&quot; &#39;24 &#x27;25 &apos;26&nbsp;!")).toBe(
      "<3 \"Moon\" '24 '25 '26\u00a0!",
    );
    expect(decodeEntities("&amp;amp;")).toBe("&amp;"); // once, not twice
    expect(decodeEntities("AT&T & Co &copy; &#0; &#xD800; &bogus;")).toBe("AT&T & Co &copy; &#0; &#xD800; &bogus;");
    expect(decodeEntities("Plain")).toBe("Plain");

    const multi = CgTokensMulti.parse({
      data: [
        {
          id: `solana_${JUP}`,
          attributes: {
            address: JUP,
            name: "Fish &amp; Chips",
            symbol: "F&amp;C",
            price_usd: "1",
            total_reserve_in_usd: "10",
          },
          relationships: { top_pools: { data: [{ id: `solana_${POOL}` }] } },
        },
      ],
      included: [
        {
          id: `solana_${POOL}`,
          type: "pool",
          attributes: { address: POOL, name: "F&amp;C / SOL", reserve_in_usd: "10", pool_fee_percentage: null },
        },
      ],
    });
    const t = tokensMultiOf(multi, 0).get(JUP)!;
    expect([t.name, t.symbol, t.topPools[0]!.name]).toEqual(["Fish & Chips", "F&C", "F&C / SOL"]);

    const list = listedPoolsOf(
      CgPoolList.parse({
        data: [
          {
            id: `solana_${POOL}`,
            type: "pool",
            attributes: { address: POOL, name: "F&amp;C / SOL", reserve_in_usd: "10" },
            relationships: { base_token: { data: { id: `solana_${JUP}` } } },
          },
        ],
        included: [
          {
            id: `solana_${JUP}`,
            type: "token",
            attributes: { address: JUP, name: "Fish &amp; Chips", symbol: "F&amp;C" },
          },
        ],
      }),
    );
    expect([list[0]!.name, list[0]!.base.name, list[0]!.base.symbol]).toEqual(["F&C / SOL", "Fish & Chips", "F&C"]);
    expect(CgCoinsList.parse([{ id: "x", symbol: "f&amp;c", name: "Fish &amp; Chips" }])[0]).toMatchObject({
      symbol: "f&c",
      name: "Fish & Chips",
    });
  });

  it("token info: 404 means not listed (null), not an error", async () => {
    const { ctx } = ctxWith(async () => res(404, { errors: [{ status: "404" }] }));
    expect(await new CoinGecko(ctx).tokenInfo(JUP)).toMatchObject({ ok: true, value: null });
  });
});

describe("Solana RPC parsing", () => {
  const mintAcct = (extensions: unknown[]) => ({
    owner: TOKEN_2022_PROGRAM,
    lamports: 1,
    data: {
      program: "spl-token-2022",
      parsed: {
        type: "mint",
        info: {
          decimals: 6,
          supply: "1000000000",
          mintAuthority: null,
          freezeAuthority: "x",
          isInitialized: true,
          extensions,
        },
      },
    },
  });

  it("reads the Token-2022 transfer fee, and the newer setting takes over at its epoch", () => {
    const f = parseMint(
      JUP,
      mintAcct([
        {
          extension: "transferFeeConfig",
          state: {
            newerTransferFee: { epoch: 900, maximumFee: "18446744073709551615", transferFeeBasisPoints: 269 },
            olderTransferFee: { epoch: 600, maximumFee: 0, transferFeeBasisPoints: 0 },
          },
        },
        { extension: "tokenMetadata", state: { name: "Test\u0000", symbol: "TST" } },
      ]) as never,
    )!;
    expect(f).toMatchObject({
      program: "token_2022",
      decimals: 6,
      supply: 1_000_000_000n,
      transferFeeReadable: true,
      metadata: { name: "Test", symbol: "TST" },
      freezeAuthority: true,
      mintAuthority: false,
    });
    expect(activeTransferFee(f.transferFee, 1103)).toEqual({ bps: 269, maxFee: 18_446_744_073_709_551_615n });
    expect(activeTransferFee(f.transferFee, 899)).toEqual({ bps: 0, maxFee: 0n });
    expect(activeTransferFee(null, 1103)).toEqual({ bps: 0, maxFee: 0n });
  });

  it("a transfer-fee extension we cannot read leaves the fee unknown, not 0", () => {
    const f = parseMint(JUP, mintAcct([{ extension: "transferFeeConfig", state: { something: "else" } }]) as never)!;
    expect(f.transferFeeReadable).toBe(false);
  });

  it("the transfer fee in force: none without the extension, unknown when the extension or the epoch is unreadable", () => {
    const epoch = (value: number) => ({ ok: true as const, value, at: 0, ms: 0 });
    const down = {
      ok: false as const,
      error: "timeout" as const,
      message: "",
      at: 0,
      status: null,
      retryAfterMs: null,
    };
    const fee = parseMint(
      JUP,
      mintAcct([
        {
          extension: "transferFeeConfig",
          state: {
            newerTransferFee: { epoch: 900, maximumFee: 5000, transferFeeBasisPoints: 100 },
            olderTransferFee: { epoch: 600, maximumFee: 0, transferFeeBasisPoints: 0 },
          },
        },
      ]) as never,
    )!;
    const plain = parseMint(JUP, mintAcct([]) as never)!;
    const unreadable = parseMint(JUP, mintAcct([{ extension: "transferFeeConfig", state: {} }]) as never)!;
    expect(transferInForce(fee, epoch(901))).toEqual({ bps: 100, maxFee: 5000n });
    expect(transferInForce(fee, down)).toBeNull();
    expect(transferInForce(plain, down)).toEqual({ bps: 0, maxFee: 0n });
    expect(transferInForce(unreadable, epoch(901))).toBeNull();
  });

  it("reads a SOL balance above 2^53 lamports (about 9 million SOL), as the RPC sends it, instead of failing the answer", async () => {
    const big = 9_300_000_000_000_000; // 9.3 million SOL: above Number.MAX_SAFE_INTEGER lamports
    const { ctx } = ctxWith(
      async () =>
        new Response(`{"jsonrpc":"2.0","result":{"context":{"slot":1},"value":${big}},"id":1}`, { status: 200 }),
    );
    const r = await new SolanaRpc(ctx).balance(POOL);
    expect(r).toMatchObject({ ok: true, value: big });
    expect(r.ok && BigInt(r.value)).toBe(9_300_000_000_000_000n);
    expect(GetBalance.safeParse({ result: { context: { slot: 1 }, value: 1.5 } }).success).toBe(false);
    expect(GetBalance.safeParse({ result: { context: { slot: 1 }, value: -1 } }).success).toBe(false);
  });

  it("tells a token mint from a token account and a wallet by owner, size and the Token-2022 account-type byte", () => {
    const byte = (b: number) => Buffer.from([b]).toString("base64");
    const acct = (owner: string, space: number | undefined, data = "") => ({
      owner,
      space,
      data: [data, "base64"] as [string, string],
    });
    const SYSTEM = POOL; // any owner that is not a token program (the generated test key stands in for the system program)
    expect(accountKindOf(acct(SPL_TOKEN_PROGRAM, 82))).toBe("mint");
    expect(accountKindOf(acct(TOKEN_2022_PROGRAM, 82))).toBe("mint");
    expect(accountKindOf(acct(SPL_TOKEN_PROGRAM, 165))).toBe("token_account");
    expect(accountKindOf(acct(TOKEN_2022_PROGRAM, 866, byte(1)))).toBe("mint");
    expect(accountKindOf(acct(TOKEN_2022_PROGRAM, 182, byte(2)))).toBe("token_account");
    expect(accountKindOf(acct(SPL_TOKEN_PROGRAM, 355))).toBe("other");
    expect(accountKindOf(acct(SYSTEM, 0))).toBe("other");
    expect(accountKindOf(acct(SYSTEM, 82))).toBe("other");
    expect(accountKindOf(null)).toBe("other");
    // An RPC that sends no size: read as a wallet, as before.
    expect(accountKindOf(acct(SPL_TOKEN_PROGRAM, undefined))).toBe("other");
  });

  it("reads the account kind with one small getMultipleAccounts and keeps it for an hour", async () => {
    const bodies: string[] = [];
    const { ctx } = ctxWith(async (_url, init) => {
      bodies.push(String(init?.body));
      return new Response(
        JSON.stringify({
          result: {
            context: { slot: 1 },
            value: [{ owner: SPL_TOKEN_PROGRAM, space: 82, data: ["", "base64"], lamports: 1, executable: false }],
          },
        }),
        { status: 200 },
      );
    });
    const rpc = new SolanaRpc(ctx);
    expect(await rpc.accountKind(POOL)).toMatchObject({ ok: true, value: "mint" });
    expect(await rpc.accountKind(POOL)).toMatchObject({ ok: true, value: "mint" });
    expect(bodies).toHaveLength(1);
    expect(JSON.parse(bodies[0]!)).toMatchObject({
      method: "getMultipleAccounts",
      params: [[POOL], { encoding: "base64", dataSlice: { offset: 165, length: 1 } }],
    });
  });

  it("builds a one-signer fee message with the all-zero key", () => {
    const b = Buffer.from(oneSignerMessage(WSOL_MINT), "base64");
    expect(b.length).toBe(69);
    expect([...b.subarray(0, 4)]).toEqual([1, 0, 0, 1]);
    expect(b.subarray(4, 36).every((x) => x === 0)).toBe(true);
  });
});
