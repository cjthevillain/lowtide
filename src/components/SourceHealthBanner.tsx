/**
 * Source-health banner: one line about the worst source when any source is not ok, e.g.
 * "Sell quotes are slow right now · showing the last quote from 40s ago" with a Retry button.
 * The app shell renders it from SourceHealthContext; pages publish their payload's `sourceHealth` with
 * usePublishSourceHealth. Renders nothing while every source is ok (or nothing was published), but its status region
 * stays in the page, so a screen reader announces the line when it appears.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { SOURCE_NOUN, worstSource, type SourceHealth } from "@/contracts/client";
import { formatAgo } from "@/lib/format";
import { buttonClass } from "./app/ui/primitives";

type Shown = { sources: SourceHealth[]; onRetry: (() => void) | null };
type Publish = { setSources: (s: SourceHealth[]) => void; setOnRetry: (f: (() => void) | null) => void };

/** What the slot shows; changes whenever a page publishes. */
const ShownContext = createContext<Shown | null>(null);
/** How pages publish; the same object for the provider's whole life, so publishing never re-runs itself. */
const PublishContext = createContext<Publish | null>(null);

export function SourceHealthProvider({ children }: { children: ReactNode }) {
  const [sources, setSources] = useState<SourceHealth[]>([]);
  const [onRetry, setRetry] = useState<(() => void) | null>(null);
  const setOnRetry = useCallback((f: (() => void) | null) => setRetry(() => f), []);
  const publish = useMemo<Publish>(() => ({ setSources, setOnRetry }), [setOnRetry]);
  const shown = useMemo<Shown>(() => ({ sources, onRetry }), [sources, onRetry]);
  return (
    <PublishContext.Provider value={publish}>
      <ShownContext.Provider value={shown}>{children}</ShownContext.Provider>
    </PublishContext.Provider>
  );
}

/** Pages call this with their payload's sourceHealth (and a retry). Cleared when the page unmounts. */
export function usePublishSourceHealth(sources: SourceHealth[], onRetry?: () => void) {
  const publish = useContext(PublishContext);
  useEffect(() => {
    if (!publish) return;
    publish.setSources(sources);
    publish.setOnRetry(onRetry ?? null);
    return () => {
      publish.setSources([]);
      publish.setOnRetry(null);
    };
  }, [publish, sources, onRetry]);
}

/** The banner's words for one source, as one line (the Sources sheet's problem line says the same). */
export function healthWords(h: SourceHealth, now = Date.now()): string {
  const said = h.message ?? `${SOURCE_NOUN[h.source]} are having trouble right now`;
  return h.showingCachedFrom ? `${said} · showing the last value from ${formatAgo(h.showingCachedFrom, now)}` : said;
}

/** Whether the banner shows for these sources (a page then leaves the retrying to the banner's Retry). */
export function bannerShown(sources: SourceHealth[]): boolean {
  const worst = worstSource(sources);
  return !!worst && worst.status !== "unknown";
}

export function SourceHealthBanner({ sources, onRetry }: { sources: SourceHealth[]; onRetry?: (() => void) | null }) {
  const worst = worstSource(sources);
  if (!worst || !bannerShown(sources)) return null;
  const tone = worst.status === "slow" ? "bg-warn-tint text-warn" : "bg-down-tint text-down";
  return (
    <div
      className={`flex min-h-chip items-center gap-3 rounded-tile px-4 py-3 text-callout ${tone}`}
      data-testid="source-health-banner"
    >
      {/* The dot sits on the first line's middle ((20 - 6) / 2), however many lines the words take. */}
      <span className="flex flex-1 items-start gap-3">
        <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-pill bg-current" />
        <p className="flex-1 text-balance">{healthWords(worst)}</p>
      </span>
      {onRetry ? (
        <button type="button" onClick={onRetry} className={buttonClass("secondary", "chip")}>
          Retry
        </button>
      ) : null}
    </div>
  );
}

/**
 * The slot in the app shell: a status region that is always there (it takes no room of its own) with the banner inside
 * it when there is something to say.
 */
export function SourceHealthSlot() {
  const shown = useContext(ShownContext);
  if (!shown) return null;
  return (
    <div role="status" className="contents" data-testid="source-health">
      <SourceHealthBanner sources={shown.sources} onRetry={shown.onRetry} />
    </div>
  );
}
