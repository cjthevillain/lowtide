import { describe, expect, it } from 'vitest';
import { createContext } from '../context';
import type { FetchLike } from '../upstream';
import { CoinGecko } from './coingecko';
import { Jupiter } from './jupiter';
import { activeTransferFee, oneSignerMessage, parseMint, TOKEN_2022_PROGRAM, WSOL_MINT } from './rpc';

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const POOL = 'US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx'; // generated test key, stands in for a pool

const res = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function ctxWith(fetch: FetchLike, key: string | null = 'test-key') {
  let t = 1_764_700_000_000;
  const ctx = createContext({
    fetch,
    now: () => t,
    sleep: async (ms) => void (t += ms),
    random: () => 0,
    config: { coingeckoKey: key, offline: false, rpcUrl: 'https://rpc.test', jupiterBase: 'https://jup.test' },
  });
  return { ctx, advance: (ms: number) => void (t += ms) };
}

const quote = (inAmount: string, outAmount: string) => ({
  inputMint: JUP,
  inAmount,
  outputMint: USDC,
  outAmount,
  otherAmountThreshold: String((BigInt(outAmount) * 9950n) / 10000n),
  priceImpactPct: '0.001',
  slippageBps: 50,
  routePlan: [{ swapInfo: { ammKey: POOL, label: 'Test', inputMint: JUP, outputMint: USDC, inAmount, outAmount }, percent: 100 }],
});

describe('Jupiter quotes: route, no route and error are three different answers', () => {
  it('a route carries the legs and the output as BigInt', async () => {
    const { ctx } = ctxWith(async () => res(200, quote('1000000', '250000')));
    const q = await new Jupiter(ctx).quote(JUP, USDC, 1_000_000n);
    expect(q).toMatchObject({ kind: 'route', outAmount: 250_000n, inAmount: 1_000_000n, minOut: 248_750n });
    if (q.kind === 'route') expect(q.legs).toEqual([{ ammKey: POOL, label: 'Test', inputMint: JUP, outputMint: USDC, inAmount: 1_000_000n, outAmount: 250_000n, percent: 100 }]);
  });

  it('NO_ROUTES_FOUND and TOKEN_NOT_TRADABLE are no route; other 400s are errors', async () => {
    for (const code of ['NO_ROUTES_FOUND', 'TOKEN_NOT_TRADABLE', 'COULD_NOT_FIND_ANY_ROUTE']) {
      const { ctx } = ctxWith(async () => res(400, { error: 'x', errorCode: code }));
      expect((await new Jupiter(ctx).quote(JUP, USDC, 5n)).kind).toBe('no_route');
    }
    const { ctx } = ctxWith(async () => res(400, { error: 'bad amount', errorCode: 'INVALID_AMOUNT' }));
    expect(await new Jupiter(ctx).quote(JUP, USDC, 5n)).toMatchObject({ kind: 'error', error: 'http_error' });
  });

  it('schema drift and a quote for something else are errors, never numbers', async () => {
    const drift = ctxWith(async () => res(200, { ...quote('5', '1'), outAmount: 1.5 }));
    expect(await new Jupiter(drift.ctx).quote(JUP, USDC, 5n)).toMatchObject({ kind: 'error', error: 'bad_response' });
    const other = ctxWith(async () => res(200, quote('6', '1')));
    expect(await new Jupiter(other.ctx).quote(JUP, USDC, 5n)).toMatchObject({ kind: 'error', error: 'bad_response' });
  });

  it('caches by mint and amount, shares identical requests, and falls back to the last quote on a 429', async () => {
    let calls = 0;
    let limited = false;
    const { ctx, advance } = ctxWith(async () => {
      calls++;
      return limited ? res(429, {}, { 'retry-after': '0' }) : res(200, quote('7', '3'));
    });
    const jup = new Jupiter(ctx);
    const [a, b] = await Promise.all([jup.quote(JUP, USDC, 7n), jup.quote(JUP, USDC, 7n)]);
    expect(a).toBe(b);
    expect(calls).toBe(1);
    await jup.quote(JUP, USDC, 7n);
    expect(calls).toBe(1); // fresh for 20 s
    advance(30_000);
    limited = true;
    const stale = await jup.quote(JUP, USDC, 7n);
    expect(stale.kind).toBe('route');
    expect(ctx.health.jupiter.snapshot().showingCachedFrom).not.toBeNull();
    advance(10 * 60_000); // past 10x the target: no stale value any more
    expect(await jup.quote(JUP, USDC, 7n)).toMatchObject({ kind: 'error', error: 'rate_limited' });
  });
});

describe('CoinGecko', () => {
  it('without a key every call is a source error (never a price)', async () => {
    let called = false;
    const { ctx } = ctxWith(async () => {
      called = true;
      return res(200, {});
    }, null);
    const prices = await new CoinGecko(ctx).tokenPrices([JUP]);
    expect(prices.get(JUP)).toMatchObject({ kind: 'error' });
    expect(called).toBe(false);
  });

  it('reads prices per mint; a mint left out is not listed; drift is an error', async () => {
    const { ctx } = ctxWith(async () => res(200, { data: { attributes: { token_prices: { [JUP]: '0.24', [USDC]: '0' }, h24_price_change_percentage: { [JUP]: '-3.1' } } } }));
    const p = await new CoinGecko(ctx).tokenPrices([JUP, USDC, WSOL_MINT]);
    expect(p.get(JUP)).toMatchObject({ kind: 'ok', value: { priceUsd: 0.24, change24hPct: -3.1 } });
    expect(p.get(USDC)).toMatchObject({ kind: 'ok', value: { priceUsd: null } }); // a 0 price is no price
    expect(p.get(WSOL_MINT)?.kind).toBe('not_listed');
    const drift = ctxWith(async () => res(200, { data: { prices: [] } }));
    expect((await new CoinGecko(drift.ctx).tokenPrices([JUP])).get(JUP)).toMatchObject({ kind: 'error', error: { error: 'bad_response' } });
  });

  it('token info: 404 means not listed (null), not an error', async () => {
    const { ctx } = ctxWith(async () => res(404, { errors: [{ status: '404' }] }));
    expect(await new CoinGecko(ctx).tokenInfo(JUP)).toMatchObject({ ok: true, value: null });
  });
});

describe('Solana RPC parsing', () => {
  const mintAcct = (extensions: unknown[]) => ({
    owner: TOKEN_2022_PROGRAM,
    lamports: 1,
    data: { program: 'spl-token-2022', parsed: { type: 'mint', info: { decimals: 6, supply: '1000000000', mintAuthority: null, freezeAuthority: 'x', isInitialized: true, extensions } } },
  });

  it('reads the Token-2022 transfer fee, and the newer setting takes over at its epoch', () => {
    const f = parseMint(
      JUP,
      mintAcct([
        {
          extension: 'transferFeeConfig',
          state: { newerTransferFee: { epoch: 900, maximumFee: '18446744073709551615', transferFeeBasisPoints: 269 }, olderTransferFee: { epoch: 600, maximumFee: 0, transferFeeBasisPoints: 0 } },
        },
        { extension: 'tokenMetadata', state: { name: 'Test\u0000', symbol: 'TST' } },
      ]) as never,
    )!;
    expect(f).toMatchObject({ program: 'token_2022', decimals: 6, supply: 1_000_000_000n, transferFeeReadable: true, metadata: { name: 'Test', symbol: 'TST' }, freezeAuthority: true, mintAuthority: false });
    expect(activeTransferFee(f.transferFee, 1103)).toEqual({ bps: 269, maxFee: 18_446_744_073_709_551_615n });
    expect(activeTransferFee(f.transferFee, 899)).toEqual({ bps: 0, maxFee: 0n });
    expect(activeTransferFee(null, 1103)).toEqual({ bps: 0, maxFee: 0n });
  });

  it('a transfer-fee extension we cannot read leaves the fee unknown, not 0', () => {
    const f = parseMint(JUP, mintAcct([{ extension: 'transferFeeConfig', state: { something: 'else' } }]) as never)!;
    expect(f.transferFeeReadable).toBe(false);
  });

  it('builds a one-signer fee message with the all-zero key', () => {
    const b = Buffer.from(oneSignerMessage(WSOL_MINT), 'base64');
    expect(b.length).toBe(69);
    expect([...b.subarray(0, 4)]).toEqual([1, 0, 0, 1]);
    expect(b.subarray(4, 36).every((x) => x === 0)).toBe(true);
  });
});
