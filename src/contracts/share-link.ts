/**
 * A share link holds one whole number from 0 to 100, at most two yes/no marks (`example=1` when it is the labelled
 * example basket, the page then says so; `about=1` when the quote beat the screen price, only with 100, shown as
 * "≈100"), and, when the sharer leaves it on, the biggest leak, signed by the server (t, g, k, r, s:
 * "TED is 90% of the missing 25%."). Percentages only, and at most one public token symbol. No amounts, no address,
 * no balances.
 */
import { pctRealLabel } from "./format";
import { leakQuery, leakWords, type SignedLeak } from "./share-leak";

/** `leak` is only ever one the server made or checked; a link's unchecked leak never reaches a card. */
export type ShareFacts = { pct: number; example: boolean; about: boolean; leak?: SignedLeak | null };

/** A share link's percentage: digits only, a whole number from 0 to 100 ("072" is not accepted). Else null. */
export function parseSharePct(raw: string | undefined): number | null {
  if (!raw || !/^(?:100|[1-9]?[0-9])$/.test(raw)) return null;
  return Number(raw);
}

/**
 * The two marks from a query: only the exact value "1" (or true) counts; "about" only goes with 100. A raw query may
 * also carry `%221%22` (`"1"` with its quotes): an earlier share page wrote its search back that way, so a
 * link copied from the address bar then still has it.
 */
export function parseShareMarks(pct: number, q: Record<string, unknown>): { example: boolean; about: boolean } {
  const on = (v: unknown) => v === "1" || v === '"1"' || v === 1 || v === true;
  return { example: on(q.example), about: pct === 100 && on(q.about) };
}

/** "/s/72", "/s/33?example=1", "/s/100?about=1", "/s/75?example=1&t=TED&g=90&k=d&r=0&s=…". */
export function shareHref(f: ShareFacts, base = "/s/"): string {
  const q = [
    f.example ? "example=1" : null,
    f.about && f.pct === 100 ? "about=1" : null,
    f.leak && !f.about ? leakQuery(f.leak) : null,
  ]
    .filter(Boolean)
    .join("&");
  return `${base}${f.pct}${q ? `?${q}` : ""}`;
}

/**
 * The link with the card shape picked in the share sheet: "sq=1" for the square card (its page then names the square
 * image as the social image, 1080 x 1080); no mark for wide, the page's own image. Not part of the signed facts.
 */
export function shareHrefShaped(f: ShareFacts, square: boolean): string {
  const href = shareHref(f);
  return square ? `${href}${href.includes("?") ? "&" : "?"}sq=1` : href;
}

/** "My wallet is 72% real." or "This example basket is 33% real." */
export const shareHeadline = (f: ShareFacts) =>
  `${f.example ? "This example basket is" : "My wallet is"} ${pctRealLabel(f.pct, f.about)}% real.`;

/** "TED is 90% of the missing 25%.", or null without a leak. */
export const shareLeakSentence = (f: ShareFacts): string | null =>
  f.leak && !f.about ? leakWords(f.leak, f.pct).sentence : null;

/** The headline and the leak sentence, as one line of text: "My wallet is 26% real. One token is 100% of …". */
export const shareSentences = (f: ShareFacts): string =>
  [shareHeadline(f), shareLeakSentence(f)].filter(Boolean).join(" ");

/** The card's two headline lines: "This example basket" / "is 75% real.", or "My wallet is" / "72% real.". */
export function shareHeadlineLines(f: ShareFacts): [string, string] {
  const pct = `${pctRealLabel(f.pct, f.about)}% real.`;
  return f.example ? ["This example basket", `is ${pct}`] : ["My wallet is", pct];
}
