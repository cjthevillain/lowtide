/**
 * Token facts: name, symbol, logo, reserve, volume and top pools from tokens/multi, and holders, top-10 share,
 * creator share and authorities from tokens/{mint}/info. These name a token and feed its risk checks.
 */
import type { z } from "zod";
import type { Budget, EngineContext } from "../../context";
import type { CallResult } from "../../upstream";
import { CgPool, CgTokenInfo, CgTokensMulti } from "../schemas";
import { cgGet } from "./http";
import { poolMeta, type CgPoolMeta } from "./pools";

export type CgToken = {
  mint: string;
  name: string | null;
  symbol: string | null;
  logoUrl: string | null;
  coinId: string | null;
  totalReserveUsd: number | null;
  volume24hUsd: number | null;
  topPools: CgPoolMeta[];
  at: number;
};
export type CgInfo = {
  holders: number | null;
  top10Pct: number | null;
  creatorPct: number | null;
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  at: number;
};

/** A logo we can show: https only, and not CoinGecko's "missing" placeholder. */
export const httpsLogo = (u: string | null | undefined) =>
  u && u.startsWith("https://") && !/missing/.test(u) ? u : null;

/** A tokens/multi answer (with its top pools) as tokens by mint; `at` is when it was read. */
export function tokensMultiOf(body: z.infer<typeof CgTokensMulti>, at: number): Map<string, CgToken> {
  const pools = new Map<string, CgPoolMeta>();
  for (const inc of body.included ?? []) {
    const p = CgPool.safeParse(inc);
    if (p.success) pools.set(p.data.id, poolMeta(p.data, at));
  }
  const m = new Map<string, CgToken>();
  for (const d of body.data) {
    const a = d.attributes;
    m.set(a.address, {
      mint: a.address,
      name: a.name?.trim() || null,
      symbol: a.symbol?.trim() || null,
      logoUrl: httpsLogo(a.image_url),
      coinId: a.coingecko_coin_id ?? null,
      totalReserveUsd: a.total_reserve_in_usd,
      volume24hUsd: a.volume_usd?.h24 ?? null,
      topPools: (d.relationships?.top_pools?.data ?? [])
        .map((x) => pools.get(x.id))
        .filter((x): x is CgPoolMeta => !!x),
      at,
    });
  }
  return m;
}

/** One batch of tokens by mint (tokens/multi with top pools). */
export async function fetchTokensMulti(
  ctx: EngineContext,
  batch: string[],
  deadline?: number,
  budget?: Budget | null,
): Promise<CallResult<Map<string, CgToken>>> {
  const r = await cgGet(
    ctx,
    `/onchain/networks/solana/tokens/multi/${batch.join(",")}?include=top_pools`,
    CgTokensMulti,
    { deadline, budget },
  );
  if (!r.ok) return r;
  return { ...r, value: tokensMultiOf(r.value!, r.at) };
}

function infoOf(body: z.infer<typeof CgTokenInfo>, at: number): CgInfo {
  const a = body.data.attributes;
  const yesNo = (s: string | null | undefined) => (s === "yes" ? true : s === "no" ? false : null);
  return {
    holders: a.holders?.count ?? null,
    top10Pct: a.holders?.distribution_percentage?.top_10 ?? null,
    creatorPct: a.developer_holding_percentage,
    mintAuthority: yesNo(a.mint_authority),
    freezeAuthority: yesNo(a.freeze_authority),
    at,
  };
}

/** A token's holder facts (tokens/{mint}/info); null when CoinGecko does not list the token. */
export async function fetchTokenInfo(
  ctx: EngineContext,
  mint: string,
  deadline?: number,
): Promise<CallResult<CgInfo | null>> {
  const r = await cgGet(ctx, `/onchain/networks/solana/tokens/${mint}/info`, CgTokenInfo, {
    deadline,
    notFoundOk: true,
  });
  return r.ok ? { ...r, value: r.value ? infoOf(r.value, r.at) : null } : r;
}
