/**
 * A time on screen in the visitor's clock, with the full UTC time as its tooltip and after it for screen readers.
 * The server's page, and the hydration pass, show the UTC words the server can know ("17:13 UTC"); the local time
 * follows once the page is live. Times that arrive after that (most of them) are local from their first paint.
 */
import { useSyncExternalStore } from "react";
import { formatClockUtc, formatDateUtc, formatDayMonthUtc, formatUtc, formatUtcRange } from "@/lib/format";
import { localClock, localDate, localDayMonth, localRange, localWhen } from "./local-time";

const noSubscribe = () => () => {};
/** False on the server and while React hydrates the server's page; true from then on. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

function Shown({ iso, local, utc, title }: { iso: string; local: string | null; utc: string; title: string }) {
  return (
    <time dateTime={iso} title={title} className="whitespace-nowrap" data-testid="local-time">
      {local ?? utc}
      {local !== null ? <span className="sr-only"> ({title})</span> : null}
    </time>
  );
}

/** One moment: "18:13" (or with the day when not today). `utc` is the server's words; the clock in UTC by default. */
export function LocalTime({ iso, utc, seconds = false }: { iso: string; utc?: string; seconds?: boolean }) {
  const live = useHydrated();
  const fallback = utc ?? `${seconds ? new Date(iso).toISOString().slice(11, 19) : formatClockUtc(iso)} UTC`;
  return <Shown iso={iso} local={live ? localWhen(iso, { seconds }) : null} utc={fallback} title={formatUtc(iso)} />;
}

/** The day alone, "2 Dec", where the clock does not fit. */
export function LocalDay({ iso }: { iso: string }) {
  const live = useHydrated();
  return (
    <Shown iso={iso} local={live ? localDayMonth(iso) : null} utc={formatDayMonthUtc(iso)} title={formatUtc(iso)} />
  );
}

/** The clock alone, "18:13", for a moment that is now or the day is said nearby. */
export function LocalClock({ iso }: { iso: string }) {
  const live = useHydrated();
  return (
    <Shown iso={iso} local={live ? localClock(iso) : null} utc={`${formatClockUtc(iso)} UTC`} title={formatUtc(iso)} />
  );
}

/** A stamp that always says its day, "2 Dec 2026 · 18:13", as a receipt head does. */
export function LocalStamp({ iso }: { iso: string }) {
  const live = useHydrated();
  const utc = `${formatDateUtc(iso)} · ${formatClockUtc(iso)} UTC`;
  const local = live ? `${localDate(iso)} · ${localClock(iso)}` : null;
  return <Shown iso={iso} local={local} utc={utc} title={formatUtc(iso)} />;
}

/** A span of time: "18:11 to 18:14" (with the day when not today). */
export function LocalRange({ from, to }: { from: string; to: string }) {
  const live = useHydrated();
  const utc = formatUtcRange(from, to);
  return <Shown iso={from} local={live ? localRange(from, to) : null} utc={utc} title={utc} />;
}

/** "Quoted 18:11 to 18:14": a report's quote window, or nothing before it has one. */
export function QuotedWindow({ from, to }: { from: string | null | undefined; to: string | null | undefined }) {
  if (!from || !to) return null;
  return (
    <>
      Quoted <LocalRange from={from} to={to} />
    </>
  );
}
