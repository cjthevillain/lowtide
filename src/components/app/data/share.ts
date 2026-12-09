/**
 * Words and the link for the share card. The payload itself is the server's (`WalletReport.share`): the percentage
 * (rounded down), a token count and, when one token is most of the gap, the biggest leak, signed. Percentages and at
 * most one public token symbol: no amounts, no address. It is null while the report is partial or % real is unknown,
 * and the screens then offer no Share. `named` is the sheet's switch: off, nothing of the leak is shared.
 */
import { pctRealLabel, type ShareFacts, shareHrefShaped, type SharePayload, shareSentences } from "@/contracts/client";

/** "72%" or "≈100%". */
export const sharePct = (s: SharePayload) => `${pctRealLabel(s.pctReal, s.priceLag)}%`;

/** The facts a share link and its card carry: the number, the example mark, "≈100" and, when named, the leak. */
export const shareFacts = (s: SharePayload, named = true): ShareFacts => ({
  pct: s.pctReal,
  example: s.example,
  about: s.priceLag,
  leak: named && !s.priceLag ? (s.leak ?? null) : null,
});

/** The sentence on the card and in the shared text (with the leak, when named). */
export const shareSentence = (s: SharePayload, named = true) => shareSentences(shareFacts(s, named));

/** The page the shared link opens ("/s/72", "/s/33?example=1", "/s/75?…&t=TED&g=90&k=d&r=0&s=…"). */
export const shareLinkPath = (s: SharePayload, named = true, square = false) =>
  shareHrefShaped(shareFacts(s, named), square);
