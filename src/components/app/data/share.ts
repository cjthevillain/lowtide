/**
 * The share payload for a wallet report: the percentage only (rounded down), up to three public logos and a token
 * count. No amounts, no address, no balances. Built from the report the person is looking at, nothing invented.
 */
import { ATTRIBUTION, type SharePayload, type WalletReport } from "@/contracts/client";
import { pctRealWhole } from "@/lib/format";

export function sharePayloadOf(report: WalletReport): SharePayload | null {
  const p = report.totals.pctReal;
  if (p.value === null) return null;
  const logos = report.holdings
    .filter((h) => h.inTotals && h.token.logoUrl && h.onScreenUsd.value !== null)
    .sort((a, b) => (b.onScreenUsd.value ?? 0) - (a.onScreenUsd.value ?? 0))
    .slice(0, 3)
    .map((h) => h.token.logoUrl!);
  return {
    kind: "share",
    schemaVersion: 1,
    pctReal: p.priceLag ? 100 : pctRealWhole(p.value),
    priceLag: p.priceLag,
    tokenCount: report.holdings.length,
    logos,
    snapshotAt: report.snapshotAt,
    example: report.example !== null,
    attribution: { ...ATTRIBUTION },
  };
}

/** "72%" or "≈100%". */
export const sharePct = (s: SharePayload) => (s.priceLag ? "≈100%" : `${s.pctReal}%`);

/** The sentence on the card and in the shared text. */
export const shareSentence = (s: SharePayload) => (s.example ? `This example basket is ${sharePct(s)} real.` : `My wallet is ${sharePct(s)} real.`);

/** "and 8 more tokens" (the tokens beyond the logos), or null. */
export function moreTokensText(s: SharePayload): string | null {
  const more = s.tokenCount - s.logos.length;
  if (more <= 0) return null;
  return `and ${more} more ${more === 1 ? "token" : "tokens"}`;
}
