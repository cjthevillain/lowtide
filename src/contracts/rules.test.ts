/**
 * The pool cap: what a sale could reach in a pool is never more than the token's liquidity. One rule for the engine and
 * the browser (contracts/rules.ts). Values are TEST DATA.
 */
import { describe, expect, it } from "vitest";
import { poolMoneyForSale } from "./rules";

describe("what a pool holds for a sale is never more than the token’s liquidity (Check’s Liquidity)", () => {
  it("takes the smaller of the pool’s reserve and the token’s liquidity, or the one that is known", () => {
    // TEST DATA, the shape seen live: a pool counting its unsold tokens at the last price ($600,695) in a token with
    // $22.93 of liquidity.
    expect(poolMoneyForSale(600_695, 22.93)).toBe(22.93);
    expect(poolMoneyForSale(5_000, 5_010)).toBe(5_000);
    expect(poolMoneyForSale(5_000, null)).toBe(5_000);
    expect(poolMoneyForSale(null, 23)).toBe(23);
    expect(poolMoneyForSale(null, null)).toBeNull();
    expect(poolMoneyForSale(Number.NaN, -1)).toBeNull();
  });
});
