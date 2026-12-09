/**
 * Times in the visitor's own clock: "18:13" today, "2 Dec, 18:13" on another day this year, "2 Dec 2025, 18:13"
 * before that. `timeZone` is for tests; the app leaves it out and gets the browser's zone. UTC stays in the tooltip
 * and in what a screen reader hears (LocalTime.tsx), and on share cards, which have no visitor.
 */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type Parts = { y: number; m: number; d: number; hh: string; mm: string; ss: string };
type Opts = { now?: number; seconds?: boolean; timeZone?: string };

const formats = new Map<string, Intl.DateTimeFormat>();
function partsOf(t: string | number, timeZone?: string): Parts {
  const key = timeZone ?? "";
  let f = formats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formats.set(key, f);
  }
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value;
  return { y: Number(o.year), m: Number(o.month) - 1, d: Number(o.day), hh: o.hour!, mm: o.minute!, ss: o.second! };
}

const clockOf = (p: Parts, seconds?: boolean) => `${p.hh}:${p.mm}${seconds ? `:${p.ss}` : ""}`;
const sameDay = (a: Parts, b: Parts) => a.y === b.y && a.m === b.m && a.d === b.d;

/** "18:13", "2 Dec, 18:13" or "2 Dec 2025, 18:13" (with seconds: "18:13:07"). */
export function localWhen(iso: string, { now = Date.now(), seconds, timeZone }: Opts = {}): string {
  const t = partsOf(iso, timeZone);
  const n = partsOf(now, timeZone);
  const clock = clockOf(t, seconds);
  if (sameDay(t, n)) return clock;
  return `${t.d} ${MONTHS[t.m]}${t.y === n.y ? "" : ` ${t.y}`}, ${clock}`;
}

/** "18:11 to 18:14", "2 Dec, 18:11 to 18:14", or both ends in full across days. */
export function localRange(from: string, to: string, opts: Opts = {}): string {
  const a = partsOf(from, opts.timeZone);
  const b = partsOf(to, opts.timeZone);
  const start = localWhen(from, opts);
  if (!sameDay(a, b)) return `${start} to ${localWhen(to, opts)}`;
  const end = clockOf(b, opts.seconds);
  return end === clockOf(a, opts.seconds) ? start : `${start} to ${end}`;
}

/** The clock alone, "18:13", where the day is said nearby (the history strip's "Today" or "Since 2 Dec"). */
export function localClock(iso: string, { seconds, timeZone }: Opts = {}): string {
  return clockOf(partsOf(iso, timeZone), seconds);
}

/** "2 Dec", the visitor's day. */
export function localDayMonth(iso: string, timeZone?: string): string {
  const p = partsOf(iso, timeZone);
  return `${p.d} ${MONTHS[p.m]}`;
}

/** "2 Dec 2026", the visitor's day with its year, for a stamp that always says its date. */
export function localDate(iso: string, timeZone?: string): string {
  const p = partsOf(iso, timeZone);
  return `${p.d} ${MONTHS[p.m]} ${p.y}`;
}

/** Whether two moments fall on the same day in the visitor's clock. */
export function sameLocalDay(a: string, b: string, timeZone?: string): boolean {
  return sameDay(partsOf(a, timeZone), partsOf(b, timeZone));
}
