/**
 * Check's market lists: CoinGecko's Solana trending and newest pools, first page, with both tokens of each pool (the
 * list shows the side that is not SOL or a dollar coin, which can be the quote side: "SOL / ABR").
 */
import type { z } from "zod";
import type { EngineContext } from "../../context";
import type { CallResult } from "../../upstream";
import { CgIncludedToken, CgListedPool, CgPoolList } from "../schemas";
import { cgGet } from "./http";
import { mintOfTokenId } from "./pools";
import { httpsLogo } from "./tokens";

/** A token of a listed pool, as CoinGecko includes it. */
export type CgListedToken = { mint: string; name: string | null; symbol: string | null; logoUrl: string | null };
/** One pool of a market list with both of its tokens (trending_pools, new_pools); `quote` is null when not given. */
export type CgListedPoolMeta = {
  address: string;
  name: string;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  createdAt: string | null;
  base: CgListedToken;
  quote: CgListedToken | null;
};
export type CgMarketList = { pools: CgListedPoolMeta[]; at: number };

export const MARKET_LIST_PATHS = {
  trending: "/onchain/networks/solana/trending_pools?include=base_token,quote_token",
  new: "/onchain/networks/solana/new_pools?include=base_token,quote_token",
} as const;
export type MarketListKind = keyof typeof MARKET_LIST_PATHS;

/** The pools of a market list in CoinGecko's order, each with its two tokens; a pool in an odd shape is left out. */
export function listedPoolsOf(body: z.infer<typeof CgPoolList>): CgListedPoolMeta[] {
  const tokens = new Map<string, z.infer<typeof CgIncludedToken>["attributes"]>();
  for (const inc of body.included ?? []) {
    const t = CgIncludedToken.safeParse(inc);
    if (t.success) tokens.set(t.data.id, t.data.attributes);
  }
  const out: CgListedPoolMeta[] = [];
  for (const raw of body.data) {
    const p = CgListedPool.safeParse(raw);
    if (!p.success) continue;
    const a = p.data.attributes;
    const tokenOf = (id: string | undefined): CgListedToken | null => {
      if (!id) return null;
      const t = tokens.get(id);
      const mint = t?.address ?? mintOfTokenId(id);
      return mint
        ? { mint, name: t?.name?.trim() || null, symbol: t?.symbol?.trim() || null, logoUrl: httpsLogo(t?.image_url) }
        : null;
    };
    const base = tokenOf(p.data.relationships.base_token.data.id);
    if (!base) continue;
    out.push({
      address: a.address,
      name: a.name,
      reserveUsd: a.reserve_in_usd,
      volume24hUsd: a.volume_usd?.h24 ?? null,
      createdAt: a.pool_created_at ?? null,
      base,
      quote: tokenOf(p.data.relationships.quote_token?.data.id),
    });
  }
  return out;
}

/** One market list read (trending or new pools on Solana, first page, CoinGecko's order). */
export async function fetchMarketList(
  ctx: EngineContext,
  kind: MarketListKind,
  deadline?: number,
): Promise<CallResult<CgMarketList>> {
  const r = await cgGet(ctx, MARKET_LIST_PATHS[kind], CgPoolList, { deadline });
  return r.ok ? { ...r, value: { pools: r.value ? listedPoolsOf(r.value) : [], at: r.at } } : r;
}
