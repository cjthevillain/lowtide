/**
 * Lookalike rule (decided): a token whose symbol or name matches a bigger coin's (one of the top coins by market cap
 * on CoinGecko that has a Solana mint), while its own mint is different. A token that CoinGecko itself lists as a
 * coin's Solana mint is never a lookalike: it is that coin. Matching ignores case, spaces and punctuation.
 */
import type { CoinIndex, CoinRef } from './sources/coingecko';
import { normaliseWord } from './sources/coingecko';

export type LookalikeHit = CoinRef & { mint: string; matchedOn: 'symbol' | 'name' };

export function findLookalike(index: CoinIndex, mint: string, symbol: string | null, name: string | null): LookalikeHit | null {
  if (index.bySolanaMint.has(mint)) return null;
  const pick = (cands: (CoinRef & { mint: string })[] | undefined, matchedOn: 'symbol' | 'name'): LookalikeHit | null => {
    const other = cands?.find((c) => c.mint !== mint);
    return other ? { ...other, matchedOn } : null;
  };
  const s = symbol ? normaliseWord(symbol) : '';
  const n = name ? normaliseWord(name) : '';
  return (s && pick(index.bigBySymbol.get(s), 'symbol')) || (n && pick(index.bigByName.get(n), 'name')) || null;
}
