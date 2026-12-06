/**
 * The link that opens the same sale on Jupiter's own swap page, where the person signs in their own wallet. Lowtide
 * never builds or sends a transaction.
 *
 * Jupiter's swap page reads three query parameters (checked on jup.ag on 6 Dec 2026, by loading the page and reading
 * its fields): `sell` and `buy` take mint addresses, and `inAmount` fills the Sell amount in whole tokens ("12.5", not
 * raw units). The older /swap/<in>-<out> path is ignored by the current page, so it is not used.
 */
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
const JUPITER_SWAP = "https://jup.ag/swap";

/**
 * A raw token amount as a plain decimal in whole tokens: no grouping, no exponent, trailing zeros dropped
 * ("15836992842311", 6 -> "15836992.842311"). Null for anything that is not a positive whole number of raw units.
 */
export function rawToDecimal(raw: string, decimals: number): string | null {
  if (!/^\d+$/.test(raw) || !Number.isInteger(decimals) || decimals < 0) return null;
  const n = BigInt(raw);
  if (n <= 0n) return null;
  const s = n.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}

/**
 * Jupiter's swap page with this sale filled in: sell this token, buy USDC (SOL when the token is USDC itself), and
 * the amount picked on the token page when it is known.
 */
export function jupiterSellUrl(mint: string, sizeRaw: string | null, decimals: number): string {
  const params = new URLSearchParams({ sell: mint, buy: mint === USDC_MINT ? WSOL_MINT : USDC_MINT });
  const amount = sizeRaw === null ? null : rawToDecimal(sizeRaw, decimals);
  if (amount) params.set("inAmount", amount);
  return `${JUPITER_SWAP}?${params.toString()}`;
}
