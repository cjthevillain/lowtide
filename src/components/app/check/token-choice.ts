/**
 * The token a check is for: from the wallet in view, from its token info, or just its address.
 */
import type { TokenInfo, TokenRef, WalletReport } from "@/contracts/client";

/** A token to check: from the wallet in view when we have it, or from its token info, else just its address. */
export type TokenChoice = {
  mint: string;
  token: Pick<TokenRef, "symbol" | "name" | "logoUrl"> | null;
  priceUsd: number | null;
  /** CoinGecko's 24h change, when the token info is here. */
  change24hPct?: number | null;
};

/** The choice for a token from its token info (a pasted address). */
export function choiceFromInfo(info: TokenInfo): TokenChoice {
  return {
    mint: info.token.mint,
    token: info.token,
    priceUsd: info.price.usd.value,
    change24hPct: info.price.change24hPct.value,
  };
}

export function tokenChoices(report: WalletReport | null): TokenChoice[] {
  if (!report) return [];
  return report.holdings.map((h) => ({ mint: h.token.mint, token: h.token, priceUsd: h.priceUsd.value }));
}
