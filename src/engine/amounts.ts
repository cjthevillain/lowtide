/**
 * Raw token amounts are u64 integers. All amount maths happens in BigInt; a JS number appears only at the very end,
 * when a whole-token amount is multiplied by a USD price. Pure functions, safe anywhere.
 */

import { U64_MAX } from "@/contracts/constants";

/** Parse a raw amount string (u64 decimal). Throws on anything else, so bad upstream data never becomes a number. */
export function parseRaw(s: string): bigint {
  if (!/^(0|[1-9][0-9]*)$/.test(s)) throw new Error(`not a raw amount: ${s.slice(0, 40)}`);
  const v = BigInt(s);
  if (v > U64_MAX) throw new Error("raw amount exceeds u64");
  return v;
}

const pow10 = (d: number) => 10n ** BigInt(d);

/**
 * Whole tokens as a JS number, keeping the precision a double can hold: the integer and fractional parts are
 * converted separately, so a huge supply with few decimals or a tiny balance with many decimals stays accurate.
 */
export function unitsOf(raw: bigint, decimals: number): number {
  if (decimals < 0 || decimals > 255 || !Number.isInteger(decimals)) throw new Error(`bad decimals: ${decimals}`);
  if (decimals === 0) return Number(raw);
  const base = pow10(decimals);
  const whole = raw / base;
  const frac = raw % base;
  // Keep at most 18 significant fractional digits; beyond that a double cannot hold them anyway.
  const cut = decimals > 18 ? pow10(decimals - 18) : 1n;
  const fracDigits = decimals > 18 ? 18 : decimals;
  return Number(whole) + Number(frac / cut) / 10 ** fracDigits;
}

/** USD value of a raw amount at a unit price. */
export function usdOf(raw: bigint, decimals: number, unitPriceUsd: number): number {
  return unitsOf(raw, decimals) * unitPriceUsd;
}

/** A share of a raw amount, rounded down. `pct` may have up to 3 decimals (7.5, 0.125). */
export function pctOfRaw(raw: bigint, pct: number): bigint {
  if (!(pct >= 0 && pct <= 100)) throw new Error(`bad pct: ${pct}`);
  const milli = BigInt(Math.round(pct * 1000));
  return (raw * milli) / 100_000n;
}

/**
 * The raw amount worth about `usd` at a unit price, to the nearest raw unit (0 when the price is not positive). The
 * cross-check probe is this much; its size is pinned by the recorded engine replay, so the rounding stays as it is.
 */
export function rawForUsd(usd: number, unitPriceUsd: number, decimals: number): bigint {
  if (!(usd > 0) || !(unitPriceUsd > 0)) return 0n;
  const units = usd / unitPriceUsd;
  if (!Number.isFinite(units)) return 0n;
  // Past 1e15 whole tokens the fraction is below a double's precision; toFixed would also switch to "1e+21".
  if (units >= 1e15) return BigInt(Math.floor(units)) * pow10(decimals);
  // Scale through a fixed 18-digit decimal string so no float exponent sneaks into BigInt.
  const [i, f = ""] = units.toFixed(Math.min(decimals, 18)).split(".");
  const frac = (f + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(i!) * pow10(decimals) + (frac ? BigInt(frac) : 0n);
}

/**
 * Token-2022 transfer fee on a transfer of `raw`: ceil(raw x bps / 10,000), capped at `maxFee`. This is the rule the
 * Token-2022 program applies (the fee is withheld at the destination account).
 */
export function transferFeeRaw(raw: bigint, bps: number, maxFee: bigint): bigint {
  if (bps <= 0 || raw === 0n) return 0n;
  const fee = (raw * BigInt(bps) + 9_999n) / 10_000n;
  return fee > maxFee ? maxFee : fee;
}

/** A ratio of two raw amounts as a JS number (for unit-price comparisons), without losing small values. */
export function ratio(a: bigint, b: bigint): number {
  if (b === 0n) return Number.NaN;
  const scale = 10n ** 18n;
  return Number((a * scale) / b) / 1e18;
}
