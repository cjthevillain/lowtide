/** Address checks with no zod, for browser code (the zod schemas use the same functions). */
import bs58 from "bs58";
import { isExampleAddress } from "./constants";

/** A base58 Solana public key (32 bytes): a wallet or a token mint. */
export function isSolanaAddress(s: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false;
  try {
    return bs58.decode(s).length === 32;
  } catch {
    return false;
  }
}

/** A wallet report can be for a real address or for an example basket placeholder. */
export function isWalletAddress(s: string): boolean {
  return isExampleAddress(s) || isSolanaAddress(s);
}
