/**
 * Words and the link for the share card. The payload itself is the server's (`WalletReport.share`): the percentage
 * only (rounded down), up to three public logos and a token count, no amounts, no address. It is null while the
 * report is partial or % real is unknown, and the screens then offer no Share.
 */
import type { SharePayload } from "@/contracts/client";
import { shareHref } from "@/components/landing/share-pct";

/** "72%" or "≈100%". */
export const sharePct = (s: SharePayload) => (s.priceLag ? "≈100%" : `${s.pctReal}%`);

/** The sentence on the card and in the shared text. */
export const shareSentence = (s: SharePayload) =>
  s.example ? `This example basket is ${sharePct(s)} real.` : `My wallet is ${sharePct(s)} real.`;

/** "and 8 more tokens" (the tokens beyond the logos), or null. */
export function moreTokensText(s: SharePayload): string | null {
  const more = s.tokenCount - s.logos.length;
  if (more <= 0) return null;
  return `and ${more} more ${more === 1 ? "token" : "tokens"}`;
}

/** The page the shared link opens ("/s/72", "/s/33?example=1", "/s/100?about=1"): the same three facts, nothing else. */
export const shareLinkPath = (s: SharePayload) => shareHref({ pct: s.pctReal, example: s.example, about: s.priceLag });
