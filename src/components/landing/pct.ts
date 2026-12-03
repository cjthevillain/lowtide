/**
 * Whole-number % real for the landing. Rounds down, so a token just under the "sells in full" line (95%) never shows
 * as 95% next to a "Price slips" tag.
 */
export function wholePct(n: number): number {
  return Math.floor(n + 1e-9);
}
