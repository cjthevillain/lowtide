// Shared rules for spotting Solana addresses: used by the address check and by the fixture recorder.
import bs58 from "bs58";

/** A base58 run that is not part of a longer word or a base64 blob (so "solana_<address>" ids still match). */
export const ADDR = /(?<![A-Za-z0-9+/=])[1-9A-HJ-NP-Za-km-z]{32,44}(?![A-Za-z0-9+/=])/g;

export const isAddress = (s) => {
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
};

/**
 * Field names that hold token, pool, route or program addresses in CoinGecko, Jupiter and our own contracts (`mints`:
 * the token mints an insight names).
 * Person-type fields (owner, authority, developer_address, creator, free text) are deliberately not here.
 * `blockhash` (Solana RPC getLatestBlockhash) is a 32-byte hash of a recent block, not an account: it is base58 like
 * an address but names nobody, and the recorded fee replay needs it.
 */
export const PUBLIC_KEYS =
  /^(mint|inMint|outMint|inputMint|outputMint|feeMint|ammKey|address|id|pool|poolAddress|programId|tokenProgram|base_token_address|quote_token_address|token_address|migrated_destination_pool_address|additionalIntermediateTokens|lookalikeOf|mints|blockhash)$/;

/** The last string key on a JSON path (array indexes skipped). */
export const fieldOf = (keyPath) => String(keyPath.findLast((k) => typeof k === "string") ?? "");
