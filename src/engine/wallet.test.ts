/**
 * A whole wallet report from fake sources. TEST DATA: every number below is a synthetic input chosen to exercise the
 * rules (a token whose CoinGecko price sits above what a $1 sale gets, one whose screen price is behind, empty
 * accounts to close). It is not market data. Real-data checks live in golden.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { WalletReport, type Holding } from '@/contracts';
import { TEST_WALLET, testMint } from '@/contracts/test-factory';
import { createEngine } from './engine';
import { SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM, WSOL_MINT } from './sources/rpc';
import { USDC_MINT, hasWithheldFees } from './snapshot';

const HIGH = testMint(41); // CoinGecko $2, a $1 sale gets $0.70 worth per $1 at that price: flagged
const BEHIND = testMint(42); // CoinGecko $1, a $1 sale gets $1.20: the screen price is behind
const EMPTY_SPL = testMint(43);
const EMPTY_T22 = testMint(44);
const FROZEN_EMPTY = testMint(45);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const account = (n: number, mint: string, amount: string, lamports: number, state = 'initialized', program = SPL_TOKEN_PROGRAM, extensions?: unknown[]) => ({
  pubkey: testMint(n),
  account: {
    lamports,
    owner: program,
    data: { program: 'spl-token', parsed: { type: 'account', info: { mint, state, tokenAmount: { amount, decimals: 6 }, ...(extensions ? { extensions } : {}) } } },
  },
});
const mintAccount = { owner: SPL_TOKEN_PROGRAM, lamports: 1_461_600, data: { program: 'spl-token', parsed: { type: 'mint', info: { decimals: 6, supply: '1000000000000000', mintAuthority: null, freezeAuthority: null } } } };

/** Sell quotes by input mint and raw amount: [out USDC raw]. */
const QUOTES: Record<string, Record<string, string>> = {
  [HIGH]: { '1000000000': '1000000000', '500000': '700000' }, // 1,000 tokens ($2,000 on screen) -> $1,000; $1 probe -> $0.70
  [BEHIND]: { '100000000': '115000000', '1000000': '1200000' }, // 100 tokens ($100) -> $115; $1 probe -> $1.20
};

function fakeFetch(): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    if (url.startsWith('https://rpc.test')) {
      const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
      const ctx = { context: { slot: 1 } };
      if (method === 'getBalance') return json({ result: { ...ctx, value: 0 } });
      if (method === 'getTokenAccountsByOwner') {
        const spl = (params[1] as { programId: string }).programId === SPL_TOKEN_PROGRAM;
        const value = spl
          ? [
              account(101, HIGH, '1000000000', 2_039_280),
              account(102, BEHIND, '100000000', 2_039_280),
              account(103, EMPTY_SPL, '0', 2_039_280),
              account(104, FROZEN_EMPTY, '0', 2_039_280, 'frozen'),
            ]
          : [account(105, EMPTY_T22, '0', 2_074_080, 'initialized', TOKEN_2022_PROGRAM, [{ extension: 'transferFeeAmount', state: { withheldAmount: 25 } }])];
        return json({ result: { ...ctx, value } });
      }
      if (method === 'getMultipleAccounts') return json({ result: { ...ctx, value: (params[0] as string[]).map(() => mintAccount) } });
      if (method === 'getEpochInfo') return json({ result: { epoch: 800 } });
      if (method === 'getLatestBlockhash') return json({ result: { ...ctx, value: { blockhash: testMint(50) } } });
      if (method === 'getRecentPrioritizationFees') return json({ result: [{ slot: 1, prioritizationFee: 1000 }] });
      if (method === 'getFeeForMessage') return json({ result: { ...ctx, value: 5000 } });
    }
    if (url.includes('/simple/networks/solana/token_price/')) {
      return json({ data: { attributes: { token_prices: { [HIGH]: '2', [BEHIND]: '1', [USDC_MINT]: '1', [WSOL_MINT]: '150' }, h24_price_change_percentage: {} } } });
    }
    if (url.includes('/tokens/multi/')) {
      const row = (mint: string, symbol: string) => ({
        id: `solana_${mint}`,
        attributes: { address: mint, name: `Test ${symbol}`, symbol, price_usd: '1', total_reserve_in_usd: '50000', volume_usd: { h24: '1000' } },
        relationships: { top_pools: { data: [] } },
      });
      return json({ data: [row(HIGH, 'HIGH'), row(BEHIND, 'BEHIND')] });
    }
    if (url.includes('/coins/list') || url.includes('/coins/markets')) return json([]);
    if (url.includes('/pools/multi/')) return json({ data: [] });
    if (url.startsWith('https://jup.test/swap/v1/quote')) {
      const q = new URL(url).searchParams;
      const inMint = q.get('inputMint')!;
      const amount = q.get('amount')!;
      const out = QUOTES[inMint]?.[amount];
      if (!out) return json({ error: 'not in this test', errorCode: 'NO_ROUTES_FOUND' }, 400);
      const leg = { ammKey: testMint(60), label: 'Test pool', inputMint: inMint, outputMint: USDC_MINT, inAmount: amount, outAmount: out };
      return json({ inputMint: inMint, inAmount: amount, outputMint: USDC_MINT, outAmount: out, otherAmountThreshold: out, priceImpactPct: '0', slippageBps: 50, routePlan: [{ swapInfo: leg, percent: 100 }] });
    }
    return json({ error: `unexpected call ${url.slice(0, 60)}` }, 500);
  };
}

async function report(): Promise<WalletReport> {
  const engine = createEngine({ fetch: fakeFetch(), config: { coingeckoKey: 'test', offline: false, rpcUrl: 'https://rpc.test', jupiterBase: 'https://jup.test' } });
  const r = await engine.wallet(TEST_WALLET, { waitMs: 10_000 });
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}
const row = (r: WalletReport, mint: string) => r.holdings.find((h) => h.token.mint === mint) as Holding;

describe('a wallet report from fake sources (test data)', () => {
  it('keeps "On screen" at the CoinGecko price and flags a screen price above what a $1 sale gets', async () => {
    const r = await report();
    expect(WalletReport.safeParse(r).success).toBe(true);
    const h = row(r, HIGH);
    expect(h.priceUsd).toMatchObject({ value: 2, source: 'coingecko' });
    expect(h.onScreenUsd.value).toBe(2000);
    expect(h.sellNowUsd.value).toBe(1000);
    expect(h.status).toBe('price_slips');
    expect(h.crossCheck).toMatchObject({ kind: 'screen_above', coingeckoUnitUsd: 2, smallQuoteUnitUsd: 1.4, probeUsd: 1 });
    if (h.crossCheck.kind === 'screen_above') expect(h.crossCheck.abovePct).toBeCloseTo((2 / 1.4 - 1) * 100, 9);
    expect(h.screenAboveSmallSale).toBe(true);
    expect(h.reasons.map((x) => x.text)).toContain('The screen price is 43% higher than what even a $1 sale gets right now.');
    // The difference stays inside "Price slips as you sell": the breakdown keeps its two parts.
    expect(r.totals.gap.priceSlipsUsd.value).toBeCloseTo(1000 - 15, 9);
    expect(r.totals.gap.noBuyersUsd.value).toBe(0);
  });

  it('a $1 sale above the screen price: the screen price is behind, % real is capped with the price-lag flag', async () => {
    const r = await report();
    const h = row(r, BEHIND);
    expect(h.onScreenUsd.value).toBe(100);
    expect(h.crossCheck.kind).toBe('quote_above');
    expect(h.screenAboveSmallSale).toBe(false);
    expect(h.pctReal).toMatchObject({ value: 100, priceLag: true });
    expect(h.status).toBe('sells_in_full');
    // One line about the lag, not two.
    expect(h.reasons.filter((x) => x.code === 'price_lag' || x.code === 'screen_behind')).toHaveLength(1);
  });

  it('lists every empty account with its own rent, biggest first; frozen ones are left alone; withheld fees are flagged', async () => {
    const r = await report();
    const c = r.cleanup;
    if (!('emptyAccounts' in c)) throw new Error('no cleanup');
    expect(c).toMatchObject({ emptyAccounts: 2, frozenSkipped: 1, reclaimableLamports: String(2_074_080 + 2_039_280) });
    expect(c.accounts).toEqual([
      { account: testMint(105), mint: EMPTY_T22, symbol: null, tokenProgram: 'token_2022', lamports: '2074080', hasWithheldFees: true },
      { account: testMint(103), mint: EMPTY_SPL, symbol: null, tokenProgram: 'spl_token', lamports: '2039280', hasWithheldFees: false },
    ]);
  });

  it('builds the share payload on the server: % real only, no amounts, no address', async () => {
    const r = await report();
    // (1,000 + 115) / (2,000 + 100) = 53.1%
    expect(r.share).toEqual({
      kind: 'share',
      schemaVersion: 1,
      pctReal: 53,
      priceLag: false,
      tokenCount: r.holdings.length,
      logos: [],
      snapshotAt: r.snapshotAt,
      example: false,
      attribution: r.attribution,
    });
    expect(JSON.stringify(r.share)).not.toContain(TEST_WALLET);
  });

  it('the network fee is given for every sale and for one sale', async () => {
    const f = (await report()).totals.fees;
    // 5,000 lamports base + 1,000 micro-lamports per CU x 300,000 CU = 5,300 per sale; two rows have a route.
    expect(f.networkFeePerSaleLamports?.value).toBe(5300);
    expect(f.networkFeeLamports.value).toBe(10_600);
  });
});

describe('withheld transfer fees on an empty Token-2022 account', () => {
  it('reads the transferFeeAmount extension; one it cannot read counts as holding fees', () => {
    expect(hasWithheldFees(undefined)).toBe(false);
    expect(hasWithheldFees([{ extension: 'immutableOwner' }])).toBe(false);
    expect(hasWithheldFees([{ extension: 'transferFeeAmount', state: { withheldAmount: 0 } }])).toBe(false);
    expect(hasWithheldFees([{ extension: 'transferFeeAmount', state: { withheldAmount: '18446744073709551615' } }])).toBe(true);
    expect(hasWithheldFees([{ extension: 'transferFeeAmount', state: {} }])).toBe(true);
  });
});
