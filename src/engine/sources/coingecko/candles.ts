/**
 * Candles (OHLCV): a pool's 15-minute closes over the last 24 hours, which draw the token page's price path. Only the
 * start and close of each candle are kept; that is all the path needs.
 */
import type { z } from "zod";
import type { EngineContext } from "../../context";
import type { CallResult } from "../../upstream";
import { CgPoolOhlcv } from "../schemas";
import { cgGet } from "./http";

/** One candle's close: its start time (ms) and the closing price in USD. */
export type CgCandle = { t: number; close: number };
/** A pool's candles, oldest first, and when they were read. */
export type CgCandles = { candles: CgCandle[]; at: number };

/** Each candle's start and close, oldest first, each start once; a candle with no usable time or close is left out. */
export function candlesOf(body: z.infer<typeof CgPoolOhlcv>): CgCandle[] {
  const out: CgCandle[] = [];
  for (const row of body.data.attributes.ohlcv_list) {
    const t = Number(row[0]) * 1000;
    const close = Number(row[4]);
    if (row[0] !== null && row[4] !== null && Number.isFinite(t) && Number.isFinite(close) && close > 0)
      out.push({ t, close });
  }
  out.sort((a, b) => a.t - b.t);
  return out.filter((c, i) => i === 0 || c.t !== out[i - 1]!.t);
}

/** A pool's last 24 hours in 15-minute candles (96 at most); null when CoinGecko does not know the pool. */
export async function fetchPoolCandles(
  ctx: EngineContext,
  pool: string,
  deadline?: number,
): Promise<CallResult<CgCandles | null>> {
  const path = `/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=15&limit=96`;
  const r = await cgGet(ctx, path, CgPoolOhlcv, { deadline, notFoundOk: true });
  return r.ok ? { ...r, value: r.value ? { candles: candlesOf(r.value), at: r.at } : null } : r;
}
