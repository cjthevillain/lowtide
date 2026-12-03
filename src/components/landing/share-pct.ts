/** A share link's percentage: digits only, a whole number from 0 to 100 ("072" is not accepted). Else null. */
export function parseSharePct(raw: string | undefined): number | null {
  if (!raw || !/^(?:100|[1-9]?[0-9])$/.test(raw)) return null;
  return Number(raw);
}
