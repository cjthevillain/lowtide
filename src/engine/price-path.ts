/**
 * The token page's 24-hour price path: the closes of CoinGecko's 15-minute candles for the page's pool, the screen
 * price as the last point, and what selling the whole holding pays per token, when that is a real difference.
 */
import type { Holding, PricePath } from "@/contracts";
import { PRICE_PATH_MIN_CANDLES, PRICE_PATH_SALE_MIN_GAP_PCT } from "@/contracts/rules";
import { iso } from "./sourced";
import type { CgCandles } from "./sources/coingecko";

const DAY_MS = 24 * 3_600_000;

/**
 * The full sale's price per token: the screen price times If sold now over On screen, for the whole holding. Null
 * with no full-sale quote (no route, a failed quote, nothing held) or within PRICE_PATH_SALE_MIN_GAP_PCT of the screen.
 */
export function fullSalePriceOf(h: Pick<Holding, "quote" | "onScreenUsd" | "sellNowUsd">, nowUsd: number) {
  const onScreen = h.onScreenUsd.value;
  const sold = h.sellNowUsd.value;
  if (h.quote.kind !== "quoted" || onScreen === null || onScreen <= 0 || sold === null || sold <= 0) return null;
  const ratio = sold / onScreen;
  // The small allowance keeps exactly 1% (495 of 500) inside the line despite floating point.
  return Math.abs(ratio - 1) * 100 <= PRICE_PATH_SALE_MIN_GAP_PCT + 1e-9 ? null : nowUsd * ratio;
}

/** The path for the page, or null: no candles, fewer than PRICE_PATH_MIN_CANDLES in 24 hours, or no screen price. */
export function pricePathOf(
  read: CgCandles | null,
  h: Pick<Holding, "quote" | "onScreenUsd" | "sellNowUsd" | "priceUsd">,
  now: number,
): PricePath | null {
  const nowUsd = h.priceUsd.value;
  if (!read || nowUsd === null || nowUsd <= 0) return null;
  const closes = read.candles
    .filter((c) => c.t >= now - DAY_MS && c.t <= now)
    .map((c) => ({ t: iso(c.t), usd: c.close }));
  if (closes.length < PRICE_PATH_MIN_CANDLES) return null;
  return { source: "coingecko", at: iso(read.at), closes, nowUsd, fullSaleUsd: fullSalePriceOf(h, nowUsd) };
}
