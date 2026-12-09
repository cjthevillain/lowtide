/**
 * "Live · updated 12s ago": how fresh the numbers on screen are, judged against each source's refresh target as time
 * passes. Recent turns the dot amber and adds a Refresh button, but only once the server's snapshot has expired
 * (REPORT_TTL_MS), so a press always brings newer quotes: until then the label stays Live, as a refresh couldn't bring
 * anything newer. A recorded example says when it was recorded.
 * When a refresh brings a newer snapshot, the live dot sends out one ring (ripple.ts).
 * With `onSources`, the label (not Refresh) is a button that opens "Where this data came from"; its padding is taken
 * back by a negative margin, so the text stays where it was.
 */
import type { ReactNode } from "react";
import { REPORT_TTL_MS, type FreshnessBySource, type ExampleInfo } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatAgo, formatUtc } from "@/lib/format";
import { localWhen } from "../ui/local-time";
import { shownFreshness, worstFreshness } from "../data/report";
import { useNow } from "../ui/motion";
import { Spinner } from "../ui/primitives";
import { useFreshRipple } from "./ripple";

export function FreshnessLabel({
  at,
  freshness,
  example,
  refreshing,
  onRefresh,
  onSources,
  className = "",
}: {
  /** When the snapshot was put together. */
  at: string;
  freshness: FreshnessBySource;
  example?: ExampleInfo | null;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Open "Where this data came from". */
  onSources?: () => void;
  className?: string;
}) {
  const now = useNow();
  const live =
    !!now && !refreshing && !example?.recordedAt && shownFreshness(worstFreshness(freshness, now), at, now) === "live";
  const ring = useFreshRipple(at, live, !!refreshing);
  if (!now) return null;
  if (refreshing) {
    return (
      <span className={`flex items-center gap-2 text-footnote text-fg-2 ${className}`} role="status">
        <Spinner size={12} className="text-accent" />
        Getting fresh quotes
      </span>
    );
  }
  if (example?.recordedAt) {
    // Shown only after mount (now is set then), so the visitor’s own clock from the first paint; UTC in the name.
    const utc = formatUtc(example.recordedAt);
    const text = `Recorded ${localWhen(example.recordedAt, { now })}`;
    return (
      <span className={`flex items-center gap-2 text-footnote text-fg-2 ${className}`} data-testid="freshness">
        <SourcesButton onSources={onSources} name={`${text} (${utc})`}>
          <span aria-hidden className="size-2 rounded-pill bg-fg-3" />
          <time dateTime={example.recordedAt} title={utc}>
            {text}
          </time>
        </SourcesButton>
      </span>
    );
  }
  const state = shownFreshness(worstFreshness(freshness, now), at, now);
  const ago = formatAgo(at, now);
  const text = state === "live" ? `Live · updated ${ago}` : `Updated ${ago}`;
  return (
    <span
      className={`flex items-center gap-2 text-footnote text-fg-2 ${className}`}
      data-testid="freshness"
      data-state={state}
    >
      <SourcesButton onSources={onSources} name={text.replace(" · ", ", ")}>
        {state === "live" ? (
          <span aria-hidden className="lt-live-dot relative size-2 rounded-pill bg-up">
            <span ref={ring} className="lt-ripple" data-testid="ripple" />
          </span>
        ) : (
          <span aria-hidden className={`size-2 rounded-pill ${state === "unknown" ? "bg-fg-3" : "bg-warn"}`} />
        )}
        {/* One unit, so "ago" never sits alone; below 420 px "Updated" goes (the line would pass the hero's lane with
            Refresh beside it) and the time says it. */}
        <span className="whitespace-nowrap">
          {state === "live" ? (
            text
          ) : (
            <>
              <span className="max-[420px]:hidden">Updated </span>
              {ago}
            </>
          )}
        </span>
      </SourcesButton>
      {(state === "stale" || state === "recent") && onRefresh && now - Date.parse(at) >= REPORT_TTL_MS ? (
        <button
          type="button"
          onClick={onRefresh}
          className="-my-3 -mr-2 ml-1 inline-flex min-h-chip items-center gap-1 rounded-pill px-2 font-semibold text-accent hover:bg-surface-2"
        >
          <Icon name="refresh" size={14} strokeWidth={2} />
          Refresh
        </button>
      ) : null}
    </span>
  );
}

/** The label's dot and words; with `onSources`, as the button that opens "Where this data came from". */
function SourcesButton({ onSources, name, children }: { onSources?: () => void; name: string; children: ReactNode }) {
  if (!onSources) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={onSources}
      aria-haspopup="dialog"
      aria-label={`Where this data came from. ${name}.`}
      data-testid="freshness-sources"
      className="-mx-2.5 -my-3.5 inline-flex min-h-chip items-center gap-2 rounded-pill px-2.5 hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-offset-0"
    >
      {children}
      <Icon name="info" size={14} strokeWidth={2} className="shrink-0 text-fg-2" />
    </button>
  );
}
