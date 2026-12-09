/**
 * The wallet report once it is here (partial or whole): the hero and gauge, "Where the gap comes from" (with the
 * tab's history as its other view), "What we see", the holdings, what is out of the totals and clean-up; or the empty
 * wallet. Loaded on its own (the page preloads it as soon as it mounts),
 * so the page's first load carries only the frame and the loading state.
 */
import { useLayoutEffect } from "react";
import { Link } from "@tanstack/react-router";
import type { WalletReport } from "@/contracts/client";
import { EmptyState } from "@/components/EmptyState";
import { bannerShown } from "@/components/SourceHealthBanner";
import { QuotedWindow } from "../ui/LocalTime";
import { takeWalletScroll, type HistoryPoint } from "../data/session";
import type { LoadError } from "../data/api";
import { listRows } from "../data/report";
import { FreshnessLabel } from "./Freshness";
import { CountPills, HoldingsList, HoldingsTable, OutOfTotals } from "./Holdings";
import { CleanupCard } from "./CleanupCard";
import { GapCard } from "./GapCard";
import { WhatWeSeeCard } from "./WhatWeSee";
import { ProgressLabel } from "./Progress";
import { Summary } from "./Summary";
import { useTide } from "./useTide";
import { RefreshError } from "./ReportParts";
import { EmptyWalletActions } from "./States";
import { useIsWide } from "../ui/motion";
import { useLinkedHover } from "./linked-hover";

const PHONE_ROWS = 5;

/** The freshness label, or the progress while quotes fill in (nothing while a poll has failed). */
export function ReportFreshness({
  report,
  refreshing,
  error,
  onRefresh,
  onSources,
}: {
  report: WalletReport;
  refreshing: boolean;
  error: LoadError | null;
  onRefresh: () => void;
  onSources?: () => void;
}) {
  return report.progress.complete ? (
    <FreshnessLabel
      at={report.snapshotAt}
      freshness={report.freshness}
      example={report.example}
      refreshing={refreshing}
      // The source banner's Retry is the one refresh while it shows.
      onRefresh={bannerShown(report.sourceHealth) ? undefined : onRefresh}
      onSources={onSources}
    />
  ) : error ? null : (
    <ProgressLabel report={report} />
  );
}

export function ReportBody({
  report,
  address,
  history,
  desktop,
  refreshing,
  error,
  onRetry,
  onShare,
  onCleanup,
  onSources,
}: {
  report: WalletReport;
  address: string;
  history: HistoryPoint[];
  desktop: boolean;
  refreshing: boolean;
  error: LoadError | null;
  onRetry: () => void;
  onShare: (() => void) | null;
  onCleanup: () => void;
  /** Open "Where this data came from" (from the freshness label). */
  onSources?: () => void;
}) {
  const wide = useIsWide();
  // One clock for the summary and the gap card, so the tide goes out across both as one.
  const tide = useTide(report);
  useLinkedHover();
  // Back from a token page through "All holdings": the same place in the list as when the person left it.
  useLayoutEffect(() => {
    const y = takeWalletScroll(address);
    if (y !== null) window.scrollTo(0, y);
  }, [address]);
  const freshness = (
    <ReportFreshness report={report} refreshing={refreshing} error={error} onRefresh={onRetry} onSources={onSources} />
  );
  if (!report.holdings.length) {
    return (
      <>
        <EmptyState
          icon="wallet"
          title="No tokens to price here"
          body="This address holds no tokens we can price. It may be new, emptied, or mistyped."
          action={<EmptyWalletActions />}
          fullAction
        />
        <CleanupCard cleanup={report.cleanup} onOpen={onCleanup} />
      </>
    );
  }
  const rows = listRows(report);
  const meta = <QuotedWindow from={report.quotedFrom} to={report.quotedTo} />;
  const layout = wide ? "wide" : desktop ? "strip" : "phone";
  return (
    <>
      {error ? <RefreshError error={error} onRetry={onRetry} partial={!report.progress.complete} /> : null}
      {/* From 1280 px the summary (520 px) and the gap card sit side by side; below that the gap card is full width
          under the summary, then What we see, then the holdings. */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[520px_minmax(0,1fr)] xl:items-stretch">
        <Summary report={report} tide={tide} freshness={freshness} onShare={onShare} />
        <GapCard report={report} tide={tide} history={history} layout={layout} />
      </div>
      <WhatWeSeeCard report={report} layout={layout} />
      {desktop ? (
        <HoldingsTable report={report} meta={meta} />
      ) : rows.length ? (
        <section aria-labelledby="holdings-h" className="flex flex-col gap-2">
          <div className="flex flex-col gap-2 px-4 pt-2">
            <div className="flex min-h-chip items-center justify-between">
              <h2 id="holdings-h" className="text-headline text-fg-1">
                Holdings
              </h2>
              {rows.length > PHONE_ROWS ? (
                <Link
                  to="/w/$address/holdings"
                  params={{ address }}
                  className="lt-press -mr-3 inline-flex min-h-chip items-center rounded-pill px-3 text-callout font-semibold text-accent hover:bg-surface-1"
                >
                  See all {rows.length}
                </Link>
              ) : null}
            </div>
            <CountPills report={report} />
          </div>
          <HoldingsList report={report} limit={PHONE_ROWS} />
        </section>
      ) : null}
      <OutOfTotals report={report} />
      <CleanupCard cleanup={report.cleanup} onOpen={onCleanup} />
    </>
  );
}
