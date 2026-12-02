import { describe, expect, it } from 'vitest';
import { ApiErrorBody, Health } from '@/contracts';
import { TEST_WALLET } from '@/contracts/test-factory';
import { getCheck, getToken, getWallet } from './api-stubs';
import { GET as health } from './health';

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const body = async (r: Response) => ApiErrorBody.parse(await r.json());

describe('API stubs answer contract-valid errors', () => {
  it('wallet: 400 for a bad address, 501 for a good one or the example basket', async () => {
    const bad = getWallet('not-an-address');
    expect(bad.status).toBe(400);
    expect((await body(bad)).error.code).toBe('invalid_address');
    for (const a of [TEST_WALLET, 'example-basket']) {
      const r = getWallet(a);
      expect(r.status).toBe(501);
      expect((await body(r)).error).toMatchObject({ code: 'not_implemented', route: '/api/wallet/$address' });
      expect(r.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('token: checks the mint and the optional wallet', async () => {
    expect(getToken('nope', new URL('http://x/')).status).toBe(400);
    expect(getToken(JUP, new URL('http://x/?address=nope')).status).toBe(400);
    const r = getToken(JUP, new URL(`http://x/?address=${TEST_WALLET}`));
    expect(r.status).toBe(501);
    expect((await body(r)).error.code).toBe('not_implemented');
  });

  it('check: needs a mint and a positive USD amount', async () => {
    const missing = getCheck(new URL('http://x/api/check'));
    expect(missing.status).toBe(400);
    const b = await body(missing);
    expect(b.error.code).toBe('invalid_request');
    expect(getCheck(new URL(`http://x/api/check?mint=${JUP}&usd=-5`)).status).toBe(400);
    expect(getCheck(new URL(`http://x/api/check?mint=${JUP}&usd=500`)).status).toBe(501);
  });

  it('health: 200 with every source listed and no secrets', async () => {
    const r = health();
    expect(r.status).toBe(200);
    const text = await r.text();
    const h = Health.parse(JSON.parse(text));
    expect(h.sources.map((s) => s.source).sort()).toEqual(['coingecko', 'jupiter', 'solana_rpc']);
    expect(text).not.toMatch(/CG-|api[_-]?key/i);
  });
});
