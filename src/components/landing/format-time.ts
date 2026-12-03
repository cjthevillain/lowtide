/**
 * Quote times for captions, always in UTC so every visitor reads the same clock as the payload:
 * "quoted 14:01 to 14:04 UTC, 2 Dec 2026".
 */
const hm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "14:01" in UTC. */
export function utcTime(iso: string): string {
  return hm.format(new Date(iso));
}

/** "2 Dec 2026" in UTC. */
export function utcDay(iso: string): string {
  return day.format(new Date(iso));
}

/** "14:01 to 14:04 UTC, 2 Dec 2026", or "14:01 UTC, 2 Dec 2026" when both ends fall in the same minute. */
export function quoteWindow(from: string | null, to: string | null): string | null {
  if (!from && !to) return null;
  const a = from ?? to!;
  const b = to ?? from!;
  const ta = utcTime(a);
  const tb = utcTime(b);
  return ta === tb ? `${ta} UTC, ${utcDay(b)}` : `${ta} to ${tb} UTC, ${utcDay(b)}`;
}
