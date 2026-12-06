/**
 * The ask box's address rules (AskBox.tsx): checked in the browser (base58, 32 bytes) before it opens the wallet
 * report at /w/<address>. A pasted explorer link works too: the first valid address inside it is used.
 */
import { isSolanaAddress } from "@/contracts/client";

export const EMPTY = "Paste a Solana address first.";
export const INVALID = "That is not a Solana address. Check it and paste again.";

/** The address in what was pasted: the whole text, or the first 32 to 44 character base58 run that decodes to 32 bytes. */
export function addressFrom(text: string): string | null {
  const t = text.trim();
  if (isSolanaAddress(t)) return t;
  for (const m of t.matchAll(/[1-9A-HJ-NP-Za-km-z]{32,44}/g)) if (isSolanaAddress(m[0])) return m[0];
  return null;
}
