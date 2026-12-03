/**
 * A share link holds one whole number from 0 to 100 and, at most, two yes/no marks: `example=1` when it is the
 * labelled example basket (the page then says so), and `about=1` when the quote beat the screen price (only with 100;
 * shown as "≈100"). Nothing else: no amounts, no address, no token names.
 */
export type ShareFacts = { pct: number; example: boolean; about: boolean };

/** A share link's percentage: digits only, a whole number from 0 to 100 ("072" is not accepted). Else null. */
export function parseSharePct(raw: string | undefined): number | null {
  if (!raw || !/^(?:100|[1-9]?[0-9])$/.test(raw)) return null;
  return Number(raw);
}

/**
 * The two marks from a query: only the exact value "1" (or true) counts; "about" only goes with 100. A raw query may
 * also carry the router's own form of "1", `%221%22` (`"1"` with its quotes): the share page writes its search back
 * that way, so a link copied from the address bar has it.
 */
export function parseShareMarks(pct: number, q: Record<string, unknown>): { example: boolean; about: boolean } {
  const on = (v: unknown) => v === "1" || v === '"1"' || v === 1 || v === true;
  return { example: on(q.example), about: pct === 100 && on(q.about) };
}

/** "/s/72", "/s/33?example=1", "/s/100?about=1". */
export function shareHref(f: ShareFacts, base = "/s/"): string {
  const q = [f.example ? "example=1" : null, f.about && f.pct === 100 ? "about=1" : null].filter(Boolean).join("&");
  return `${base}${f.pct}${q ? `?${q}` : ""}`;
}

/** "72", or "≈100" when the quote beat the screen price. */
export const sharePctLabel = (f: Pick<ShareFacts, "pct" | "about">) => (f.about ? `≈${f.pct}` : String(f.pct));

/** "My wallet is 72% real." or "This example basket is 33% real." */
export const shareHeadline = (f: ShareFacts) => `${f.example ? "This example basket is" : "My wallet is"} ${sharePctLabel(f)}% real.`;
