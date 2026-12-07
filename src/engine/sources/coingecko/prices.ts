/**
 * Token prices: the simple token price endpoint gives price and 24h change for a batch of mints in one call, which is
 * what a wallet of many tokens needs first and most often.
 */
import type { Budget, EngineContext } from "../../context";
import type { CallResult } from "../../upstream";
import { CgSimpleTokenPrice } from "../schemas";
import { cgGet } from "./http";

export type CgPrice = { priceUsd: number | null; change24hPct: number | null; at: number };

/** Price and 24h change per mint of one batch; a mint the answer leaves out is not in the map. */
export async function fetchTokenPrices(
  ctx: EngineContext,
  batch: string[],
  deadline?: number,
  budget?: Budget | null,
): Promise<CallResult<Map<string, CgPrice>>> {
  const r = await cgGet(
    ctx,
    `/onchain/simple/networks/solana/token_price/${batch.join(",")}?include_24hr_price_change=true`,
    CgSimpleTokenPrice,
    { deadline, budget },
  );
  if (!r.ok) return r;
  const a = r.value!.data.attributes;
  const m = new Map<string, CgPrice>();
  for (const mint of batch) {
    const raw = a.token_prices[mint];
    if (raw === undefined) continue;
    const price = raw === null ? null : Number(raw);
    const ch = a.h24_price_change_percentage?.[mint];
    m.set(mint, {
      priceUsd: price !== null && Number.isFinite(price) && price > 0 ? price : null,
      change24hPct: ch === null || ch === undefined || !Number.isFinite(Number(ch)) ? null : Number(ch),
      at: r.at,
    });
  }
  return { ...r, value: m };
}
