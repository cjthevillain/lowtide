/**
 * Lookalike rule (decided): a token whose symbol or name matches a bigger coin's (one of the top coins by market cap
 * on CoinGecko) while its own mint is different. The bigger coin may have a Solana mint (a fake JUP) or none at all (a
 * Solana token called "BTC": Bitcoin has no Solana mint). A token that CoinGecko itself lists as a coin's Solana mint
 * is never a lookalike: it is that coin. Matching ignores case, spaces and punctuation; the biggest match wins.
 */
import type { BigCoin, CoinIndex } from "./sources/coingecko";
import { normaliseWord } from "./sources/coingecko";

export type LookalikeHit = BigCoin & { matchedOn: "symbol" | "name" };

export function findLookalike(
  index: CoinIndex,
  mint: string,
  symbol: string | null,
  name: string | null,
): LookalikeHit | null {
  if (index.bySolanaMint.has(mint)) return null;
  const pick = (cands: BigCoin[] | undefined, matchedOn: "symbol" | "name"): LookalikeHit | null => {
    const other = cands?.find((c) => c.mint !== mint);
    return other ? { ...other, matchedOn } : null;
  };
  const s = symbol ? normaliseWord(symbol) : "";
  const n = name ? normaliseWord(name) : "";
  return (s && pick(index.bigBySymbol.get(s), "symbol")) || (n && pick(index.bigByName.get(n), "name")) || null;
}
