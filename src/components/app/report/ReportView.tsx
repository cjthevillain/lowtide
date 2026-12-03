/**
 * The wallet report once it is here (partial or whole): the hero and gauge, history (desktop), the holdings, what is
 * out of the totals and clean-up; or the empty wallet. Loaded on its own (the page preloads it as soon as it mounts),
 * so the page's first load carries only the frame and the loading state.
 */
import { Link } from "@tanstack/react-router";
import type { WalletReport } from "@/contracts/client";
import { EmptyState } from "@/components/EmptyState";
import { formatUtcRange } from "@/lib/format";
import type { HistoryPoint } from "../data/session";
import type { LoadError } from "../data/api";
import { listRows } from "../data/report";
import { FreshnessLabel } from "./Freshness";
import { HoldingsList, HoldingsTable, OutOfTotals } from "./Holdings";
import { CleanupCard } from "./CleanupCard";
import { HistoryCard } from "./HistoryCard";
import { ProgressLabel, Summary } from "./Summary";
import { RefreshError } from "./ReportParts";

const PHONE_ROWS = 5;

/** The freshness label, or the progress while quotes fill in (nothing while a poll has failed). */
export function ReportFreshness({ report, refreshing, error, onRefresh }: { report: WalletReport; refreshing: boolean; error: LoadError | null; onRefresh: () => void }) {
  return report.progress.complete ? (
    <FreshnessLabel at={report.snapshotAt} freshness={report.freshness} example={report.example} refreshing={refreshing} onRefresh={onRefresh} />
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
}) {
  const freshness = <ReportFreshness report={report} refreshing={refreshing} error={error} onRefresh={onRetry} />;
  if (!report.holdings.length) {
    return (
      <>
        <EmptyState
          icon="wallet"
          title="No tokens here yet"
          body="This wallet holds no tokens we can price. Check another wallet, or try the example basket."
          action={
            <Link to="/w" className="text-callout font-semibold text-accent">
              Check another wallet
            </Link>
          }
        />
        <CleanupCard cleanup={report.cleanup} onOpen={onCleanup} />
      </>
    );
  }
  const rows = listRows(report);
  const meta = [
    `${rows.length} ${rows.length === 1 ? "token" : "tokens"}`,
    report.quotedFrom && report.quotedTo ? `Quoted ${formatUtcRange(report.quotedFrom, report.quotedTo)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      {error ? <RefreshError error={error} onRetry={onRetry} partial={!report.progress.complete} /> : null}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)]">
        <Summary report={report} freshness={freshness} onShare={onShare} />
        {desktop ? <HistoryCard points={history} recorded={Boolean(report.example?.recordedAt)} /> : null}
      </div>
      {desktop ? (
        <HoldingsTable report={report} meta={meta} />
      ) : rows.length ? (
        <section aria-labelledby="holdings-h" className="flex flex-col gap-2">
          <div className="flex min-h-chip items-center justify-between px-2">
            <h2 id="holdings-h" className="text-headline text-fg-1">
              Holdings
            </h2>
            {rows.length > PHONE_ROWS ? (
              <Link
                to="/w/$address/holdings"
                params={{ address }}
                className="-mr-3 inline-flex min-h-chip items-center rounded-pill px-3 text-callout font-semibold text-accent hover:bg-surface-1"
              >
                See all {rows.length}
              </Link>
            ) : null}
          </div>
          <HoldingsList report={report} limit={PHONE_ROWS} />
        </section>
      ) : null}
      <OutOfTotals report={report} />
      <CleanupCard cleanup={report.cleanup} onOpen={onCleanup} />
    </>
  );
}
