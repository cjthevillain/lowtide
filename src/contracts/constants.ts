/** Contract constants with no runtime dependencies (safe to import from browser code; no zod). */

export const SOURCE_IDS = ["coingecko", "jupiter", "solana_rpc", "lowtide", "example"] as const;

/** The placeholder "address" of the labelled example basket. It is clearly not a wallet and never validates as one. */
export const EXAMPLE_ADDRESS = "example-basket" as const;

export const COINGECKO_ATTRIBUTION_TEXT = "Powered by CoinGecko API" as const;
export const COINGECKO_API_URL = "https://www.coingecko.com/en/api" as const;
export const ATTRIBUTION = { text: COINGECKO_ATTRIBUTION_TEXT, url: COINGECKO_API_URL, quotes: "Jupiter" } as const;

/**
 * The most rows one wallet report carries (priced tokens, lookalikes, dust and frozen rows). A wallet with more is
 * answered `too_many_accounts`, not a report.
 */
export const WALLET_HOLDINGS_MAX = 500;

/** Round-trip copy always carries this assumption. */
export const ROUND_TRIP_ASSUMPTION_TEXT = "if the price stays the same" as const;

/** The largest amount a round-trip check takes, in USD: GET /api/check?usd=…, a /check link and the amount step. */
export const ROUND_TRIP_MAX_USD = 1_000_000;
