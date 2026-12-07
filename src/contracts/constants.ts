/** Contract constants with no runtime dependencies (safe to import from browser code; no zod). */

/** The largest raw on-chain token amount (u64). */
export const U64_MAX = (1n << 64n) - 1n;

/** Wrapped SOL (native SOL trades as this mint), and the two dollar coins most pools trade against. */
export const WSOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

export const SOURCE_IDS = ["coingecko", "jupiter", "solana_rpc", "lowtide", "example"] as const;

/** The placeholder "address" of the labelled example basket. It is clearly not a wallet and never validates as one. */
export const EXAMPLE_ADDRESS = "example-basket" as const;
/** The second labelled example: real tokens picked so that one basket shows every status. Not a wallet either. */
export const EXAMPLE_MESSY_ADDRESS = "example-messy" as const;
/** Every example placeholder, the simple basket first. */
export const EXAMPLE_ADDRESSES = [EXAMPLE_ADDRESS, EXAMPLE_MESSY_ADDRESS] as const;
export type ExampleAddress = (typeof EXAMPLE_ADDRESSES)[number];

/** Whether an "address" is one of the labelled example baskets (never a wallet: not counted as anyone's address). */
export const isExampleAddress = (s: string | null | undefined): s is ExampleAddress =>
  (EXAMPLE_ADDRESSES as readonly (string | null | undefined)[]).includes(s);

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
