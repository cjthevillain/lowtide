/**
 * Pools and their trades. A pool's reserve, volume, age, listed fee and per-window trades are what the sale-cost and
 * liquidity checks read, from pools/multi (a batch of addresses) or a token's own pool list.
 */
import type { z } from "zod";
import type { PoolFacts } from "../../classify";
import type { Budget, EngineContext } from "../../context";
import type { CallResult } from "../../upstream";
import { CgPool, CgPoolsMulti } from "../schemas";
import { cgGet } from "./http";

export type CgTradeWindow = { buys: number; sells: number; buyers: number; sellers: number };
/** A pool's trades per window and its base token's price change (null when CoinGecko did not send them). */
export type CgPoolActivity = {
  trades: { m5: CgTradeWindow; h1: CgTradeWindow; h6: CgTradeWindow; h24: CgTradeWindow };
  priceChangePct: { m5: number | null; h1: number | null; h6: number | null };
};
export type CgPoolMeta = PoolFacts & {
  address: string;
  name: string;
  dex: string | null;
  createdAt: string | null;
  feePct: number | null;
  /** The pool's base token mint (the token its buys and sells are of), when CoinGecko names it. */
  baseMint: string | null;
  activity: CgPoolActivity | null;
  at: number;
};

/** CoinGecko's token pool list gives this many pools on its first page; a full page means there may be more. */
const TOKEN_POOLS_PAGE = 20;

/** "solana_<mint>" (CoinGecko's token id) to the mint; null for anything else. */
export function mintOfTokenId(id: string | null | undefined): string | null {
  const m = id ? /^solana_([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(id) : null;
  return m ? m[1]! : null;
}

export function poolMeta(p: z.infer<typeof CgPool>, at: number): CgPoolMeta {
  const a = p.attributes;
  const tx = a.transactions;
  const pc = a.price_change_percentage;
  return {
    address: a.address,
    name: a.name,
    dex: p.relationships?.dex?.data?.id ?? null,
    reserveUsd: a.reserve_in_usd,
    volume24hUsd: a.volume_usd?.h24 ?? null,
    createdAt: a.pool_created_at ?? null,
    feePct:
      a.pool_fee_percentage !== null && a.pool_fee_percentage >= 0 && a.pool_fee_percentage < 100
        ? a.pool_fee_percentage
        : null,
    baseMint: mintOfTokenId(p.relationships?.base_token?.data?.id),
    activity: tx
      ? {
          trades: { m5: tx.m5, h1: tx.h1, h6: tx.h6, h24: tx.h24 },
          priceChangePct: { m5: pc?.m5 ?? null, h1: pc?.h1 ?? null, h6: pc?.h6 ?? null },
        }
      : null,
    at,
  };
}

/** One batch of pools by address (pools/multi); a pool the answer leaves out is not in the map. */
export async function fetchPoolsMulti(
  ctx: EngineContext,
  batch: string[],
  deadline?: number,
): Promise<CallResult<Map<string, CgPoolMeta>>> {
  const r = await cgGet(ctx, `/onchain/networks/solana/pools/multi/${batch.join(",")}`, CgPoolsMulti, { deadline });
  if (!r.ok) return r;
  const m = new Map<string, CgPoolMeta>();
  for (const p of r.value!.data) m.set(p.attributes.address, poolMeta(p, r.at));
  return { ...r, value: m };
}

/**
 * The token's pools as CoinGecko lists them (tokens/{mint}/pools, first page: up to TOKEN_POOLS_PAGE, CoinGecko's
 * order). Null when CoinGecko does not list the token. Note: tokens/multi with top_pools names only one pool.
 */
export async function fetchTokenPools(
  ctx: EngineContext,
  mint: string,
  deadline?: number,
  budget?: Budget | null,
): Promise<CallResult<CgPoolMeta[] | null>> {
  const r = await cgGet(ctx, `/onchain/networks/solana/tokens/${mint}/pools?page=1`, CgPoolsMulti, {
    deadline,
    notFoundOk: true,
    budget,
  });
  if (!r.ok) return r;
  return { ...r, value: r.value ? r.value.data.slice(0, TOKEN_POOLS_PAGE).map((p) => poolMeta(p, r.at)) : null };
}
