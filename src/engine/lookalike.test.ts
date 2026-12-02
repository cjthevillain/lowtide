import { describe, expect, it } from 'vitest';
import { findLookalike } from './lookalike';
import type { CoinIndex } from './sources/coingecko';
import { pctWords, usdWords } from './words';

describe('lookalikes', () => {
  const index: CoinIndex = {
    bySolanaMint: new Map([
      ['MintOfRealJup', { id: 'jupiter', symbol: 'jup', name: 'Jupiter' }],
      ['So11111111111111111111111111111111111111112', { id: 'solana', symbol: 'sol', name: 'Solana' }],
    ]),
    bigBySymbol: new Map([
      ['jup', [{ id: 'jupiter', symbol: 'jup', name: 'Jupiter', mint: 'MintOfRealJup' }]],
      ['sol', [{ id: 'solana', symbol: 'sol', name: 'Solana', mint: 'So11111111111111111111111111111111111111112' }]],
    ]),
    bigByName: new Map([['jupiter', [{ id: 'jupiter', symbol: 'jup', name: 'Jupiter', mint: 'MintOfRealJup' }]]]),
    at: 0,
  };
  it('same symbol or name as a big coin, different mint', () => {
    expect(findLookalike(index, 'SomeOtherMint', 'JUP', 'Totally Jup')).toMatchObject({ id: 'jupiter', matchedOn: 'symbol' });
    expect(findLookalike(index, 'SomeOtherMint', 'J', 'Jupiter!')).toMatchObject({ id: 'jupiter', matchedOn: 'name' });
    expect(findLookalike(index, 'SomeOtherMint', 's.o.l', null)).toMatchObject({ id: 'solana' });
  });
  it('the real coin is never its own lookalike, and unrelated names pass', () => {
    expect(findLookalike(index, 'MintOfRealJup', 'JUP', 'Jupiter')).toBeNull();
    expect(findLookalike(index, 'SomeOtherMint', 'DELIA', 'Delia')).toBeNull();
    expect(findLookalike(index, 'SomeOtherMint', null, null)).toBeNull();
  });
});

describe('plain-English numbers', () => {
  it('never rounds a share under 100% up to 100%', () => {
    expect(pctWords(99.88)).toBe('99.8%');
    expect(pctWords(100.3)).toBe('100%');
    expect(pctWords(2.69)).toBe('2.69%');
    expect(pctWords(23.4)).toBe('23%');
  });
  it('formats dollars without NaN', () => {
    expect(usdWords(24_816.4)).toBe('$24,816');
    expect(usdWords(12.5)).toBe('$12.50');
    expect(usdWords(0)).toBe('$0');
    expect(usdWords(Number.NaN)).toBe('an unknown amount');
  });
});
