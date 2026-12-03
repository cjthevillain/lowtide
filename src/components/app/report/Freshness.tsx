/**
 * "Live · updated 12s ago": how fresh the numbers on screen are, judged against each source's refresh target as time
 * passes. Recent turns the dot amber; stale adds a Refresh button. A recorded example says when it was recorded.
 */
import type { FreshnessBySource, ExampleInfo } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatAgo, formatUtc } from "@/lib/format";
import { worstFreshness } from "../data/report";
import { useNow } from "../ui/motion";
import { Spinner } from "../ui/primitives";

export function FreshnessLabel({
  at,
  freshness,
  example,
  refreshing,
  onRefresh,
  className = "",
}: {
  /** When the snapshot was put together. */
  at: string;
  freshness: FreshnessBySource;
  example?: ExampleInfo | null;
  refreshing?: boolean;
  onRefresh?: () => void;
  className?: string;
}) {
  const now = useNow();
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
    return (
      <span className={`flex items-center gap-2 text-footnote text-fg-2 ${className}`} data-testid="freshness">
        <span aria-hidden className="size-2 rounded-pill bg-fg-3" />
        Recorded {formatUtc(example.recordedAt)}
      </span>
    );
  }
  const state = worstFreshness(freshness, now);
  const ago = formatAgo(at, now);
  return (
    <span className={`flex items-center gap-2 text-footnote text-fg-2 ${className}`} data-testid="freshness" data-state={state}>
      {state === "live" ? (
        <>
          <span aria-hidden className="lt-live-dot size-2 rounded-pill bg-up" />
          Live · updated {ago}
        </>
      ) : (
        <>
          <span aria-hidden className={`size-2 rounded-pill ${state === "unknown" ? "bg-fg-3" : "bg-warn"}`} />
          Updated {ago}
        </>
      )}
      {(state === "stale" || state === "recent") && onRefresh ? (
        <button
          type="button"
          onClick={onRefresh}
          className="-my-3 ml-1 inline-flex min-h-chip items-center gap-1 rounded-pill px-2 font-semibold text-accent hover:bg-surface-2"
        >
          <Icon name="refresh" size={14} strokeWidth={2} />
          Refresh
        </button>
      ) : null}
    </span>
  );
}
