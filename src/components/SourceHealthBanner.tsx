/**
 * Source-health banner: one line about the worst source when any source is not ok, e.g.
 * "Sell quotes are slow right now · showing the last quote from 40s ago" with a Retry button.
 * The app shell renders it from SourceHealthContext; pages publish their payload's `sourceHealth` with
 * usePublishSourceHealth. Renders nothing while every source is ok (or nothing was published).
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { SOURCE_NOUN, worstSource, type SourceHealth } from "@/contracts/client";

type Ctx = {
  sources: SourceHealth[];
  setSources: (s: SourceHealth[]) => void;
  onRetry: (() => void) | null;
  setOnRetry: (f: (() => void) | null) => void;
};
const SourceHealthContext = createContext<Ctx | null>(null);

export function SourceHealthProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<SourceHealth[]>([]);
  const [onRetry, setRetry] = useState<(() => void) | null>(null);
  const value: Ctx = { sources, setSources, onRetry, setOnRetry: (f) => setRetry(() => f) };
  return <SourceHealthContext.Provider value={value}>{children}</SourceHealthContext.Provider>;
}

/** Pages call this with their payload's sourceHealth (and a retry). Cleared when the page unmounts. */
export function usePublishSourceHealth(sources: SourceHealth[], onRetry?: () => void) {
  const ctx = useContext(SourceHealthContext);
  useEffect(() => {
    if (!ctx) return;
    ctx.setSources(sources);
    ctx.setOnRetry(onRetry ?? null);
    return () => {
      ctx.setSources([]);
      ctx.setOnRetry(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources, onRetry]);
}

/** Seconds since an ISO time, for "from 40s ago". */
function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  return s < 90 ? `${s}s ago` : `${Math.round(s / 60)} min ago`;
}

/** The banner's words for one source, as one line (the Sources sheet's problem line says the same). */
export function healthWords(h: SourceHealth, now = Date.now()): string {
  const said = h.message ?? `${SOURCE_NOUN[h.source]} are having trouble right now`;
  return h.showingCachedFrom ? `${said} · showing the last value from ${ago(h.showingCachedFrom, now)}` : said;
}

export function SourceHealthBanner({ sources, onRetry }: { sources: SourceHealth[]; onRetry?: (() => void) | null }) {
  const worst = worstSource(sources);
  if (!worst || worst.status === "unknown") return null;
  const tone = worst.status === "slow" ? "bg-warn-tint text-warn" : "bg-down-tint text-down";
  const noun = SOURCE_NOUN[worst.source];
  return (
    <div
      role="status"
      className={`flex min-h-chip items-center gap-3 rounded-tile px-4 py-3 text-callout ${tone}`}
      data-testid="source-health-banner"
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-pill bg-current" />
      <p className="flex-1">
        {worst.message ?? `${noun} are having trouble right now`}
        {worst.showingCachedFrom ? <span> · showing the last value from {ago(worst.showingCachedFrom)}</span> : null}
      </p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-chip shrink-0 rounded-pill px-3 font-medium text-fg-1 hover:bg-surface-3"
        >
          Retry
        </button>
      ) : null}
    </div>
  );
}

/** The slot in the app shell. */
export function SourceHealthSlot() {
  const ctx = useContext(SourceHealthContext);
  if (!ctx) return null;
  return <SourceHealthBanner sources={ctx.sources} onRetry={ctx.onRetry} />;
}
