/**
 * The fees already inside one sell quote, for a sale of any size: the Token-2022 transfer fee on the amount sold and
 * the pool fees of the route's legs. The whole-bag quote (the wallet row's feesInQuote) and every quoted size of the
 * token page's curve go through saleFeesOf, so a row and the curve's last point always say the same.
 *
 * Both are estimates in USD at CoinGecko prices. Nothing here is taken off a quote again: Jupiter's out amount already
 * has them netted out.
 */
import { transferFeeRaw, unitsOf, usdOf } from "./amounts";
import type { CgPoolMeta } from "./sources/coingecko";

/** The transfer fee in force for a mint: bps and the cap in raw units; null when it could not be read. */
export type TransferFeeRule = { bps: number; maxFee: bigint } | null;

export type PoolFeeEstimate = { usd: number | null; withFee: number; total: number; at: number };

export type FeeLeg = { ammKey: string; inputMint: string; outputMint: string; inAmount: bigint; outAmount: bigint };

export type PriceOf = (mint: string) => { usd: number; decimals: number } | null;

/**
 * Pool fees inside a quote: for each route leg whose pool lists pool_fee_percentage on CoinGecko, the leg's input
 * (or, failing that, its output) valued at the CoinGecko price, times the fee. Legs without a listed fee are left out;
 * `withFee` says how many legs the estimate covers.
 */
export function poolFeeEstimate(
  legs: FeeLeg[],
  pools: Map<string, { kind: string; value?: CgPoolMeta }>,
  priceOf: PriceOf,
  at: number,
): PoolFeeEstimate {
  let usd = 0;
  let withFee = 0;
  for (const leg of legs) {
    const p = pools.get(leg.ammKey);
    const fee = p?.kind === "ok" ? p.value!.feePct : null;
    if (fee === null || fee === undefined) continue;
    const pin = priceOf(leg.inputMint);
    const pout = priceOf(leg.outputMint);
    const value = pin
      ? usdOf(leg.inAmount, pin.decimals, pin.usd)
      : pout
        ? usdOf(leg.outAmount, pout.decimals, pout.usd)
        : null;
    if (value === null) continue;
    usd += (value * fee) / 100;
    withFee++;
  }
  return { usd: withFee ? usd : null, withFee, total: legs.length, at };
}

export type SaleFees = {
  /** The transfer fee on the amount sold, in USD; 0 for a token with none; null when the fee in force is unknown. */
  transferUsd: number | null;
  /** The mint's maximum fee, in raw units, when it is what applies at this size (the bps share would be more). */
  transferCapRaw: bigint | null;
  /** Pool fees on the legs whose pool lists a fee; null when none does, or when the pools were not read. */
  poolUsd: number | null;
  /** How many legs list a fee, of how many; null when the pools were not read. */
  poolLegs: { withFee: number; total: number } | null;
};

/**
 * The fees inside the quote for a sale of `raw` (decimals, CoinGecko unit price), with `pool` the route's pool fee
 * estimate (poolFeeEstimate), or null when the route's pools were not read.
 */
export function saleFeesOf(
  raw: bigint,
  decimals: number,
  unitPriceUsd: number,
  transfer: TransferFeeRule,
  pool: PoolFeeEstimate | null,
): SaleFees {
  const feeRaw = transfer ? transferFeeRaw(raw, transfer.bps, transfer.maxFee) : null;
  const capped =
    transfer !== null &&
    transfer.bps > 0 &&
    raw > 0n &&
    (raw * BigInt(transfer.bps) + 9_999n) / 10_000n > transfer.maxFee;
  return {
    transferUsd: feeRaw === null ? null : unitsOf(feeRaw, decimals) * unitPriceUsd,
    transferCapRaw: capped ? transfer.maxFee : null,
    poolUsd: pool?.usd ?? null,
    poolLegs: pool ? { withFee: pool.withFee, total: pool.total } : null,
  };
}
