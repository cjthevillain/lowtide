/**
 * Wallet report: "If sold now", % real, the gap, the holdings and clean-up. Data: GET /api/wallet/$address.
 * Phones: hero, gauge card, the first five rows ("See all"), clean-up. Desktop: hero and history cards, then the table.
 */
import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { EmptyState } from "@/components/EmptyState";
import { SourceHealthSlot } from "@/components/SourceHealthBanner";
import { shortAddress, formatUtcRange } from "@/lib/format";
import { useHistory } from "@/components/app/data/session";
import { sharePayloadOf } from "@/components/app/data/share";
import { listRows } from "@/components/app/data/report";
import { FreshnessLabel } from "@/components/app/report/Freshness";
import { HoldingsList, HoldingsTable, OutOfTotals } from "@/components/app/report/Holdings";
import { CleanupCard } from "@/components/app/report/CleanupCard";
import { HistoryCard } from "@/components/app/report/HistoryCard";
import { LoadErrorState, ReportSkeleton } from "@/components/app/report/States";
import { ProgressLabel, Summary } from "@/components/app/report/Summary";
import { RefreshError, ReportFooter, ReportHeader, ShareButton, reportTitle, useWalletReport } from "@/components/app/report/ReportParts";
import { ShareSheet } from "@/components/app/sheets/ShareSheet";
import { CleanupSheet } from "@/components/app/sheets/CleanupSheet";
import { useIsDesktop } from "@/components/app/ui/motion";

export const Route = createFileRoute("/_app/w/$address/")({
  head: ({ params }) => ({
    meta: [{ title: `${params.address === EXAMPLE_ADDRESS ? "Example basket" : `Wallet ${shortAddress(params.address)}`} · Lowtide` }],
  }),
  component: WalletReportPage,
});

const PHONE_ROWS = 5;

function WalletReportPage() {
  const { address } = Route.useParams();
  const res = useWalletReport(address);
  const history = useHistory(address);
  const desktop = useIsDesktop();
  const [sheet, setSheet] = useState<"share" | "cleanup" | null>(null);
  const report = res.data;
  const title = reportTitle(address);

  // While quotes fill in, the progress takes the freshness label's place.
  const freshness = !report ? null : report.progress.complete ? (
    <FreshnessLabel at={report.snapshotAt} freshness={report.freshness} example={report.example} refreshing={res.refreshing} onRefresh={res.reload} />
  ) : res.error ? null : (
    <ProgressLabel report={report} />
  );

  let body;
  if (!report) {
    body =
      res.status === "error" && res.error ? (
        <LoadErrorState
          error={res.error}
          what={address === EXAMPLE_ADDRESS ? "the example basket" : "this wallet"}
          onRetry={res.reload}
          offerExample={address !== EXAMPLE_ADDRESS}
        />
      ) : (
        <ReportSkeleton />
      );
  } else if (!report.holdings.length) {
    body = (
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
        <CleanupCard cleanup={report.cleanup} onOpen={() => setSheet("cleanup")} />
      </>
    );
  } else {
    const rows = listRows(report);
    const meta = [
      `${rows.length} ${rows.length === 1 ? "token" : "tokens"}`,
      report.quotedFrom && report.quotedTo ? `Quoted ${formatUtcRange(report.quotedFrom, report.quotedTo)}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    body = (
      <>
        {res.error ? <RefreshError error={res.error} onRetry={res.reload} partial={!report.progress.complete} /> : null}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)]">
          <Summary report={report} freshness={freshness} onShare={() => setSheet("share")} />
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
        <CleanupCard cleanup={report.cleanup} onOpen={() => setSheet("cleanup")} />
      </>
    );
  }

  return (
    <>
      <ReportHeader
        address={address}
        title={title}
        freshness={freshness}
        trailing={report ? <ShareButton report={report} onClick={() => setSheet("share")} /> : null}
      />
      <SourceHealthSlot />
      {body}
      <ReportFooter report={report} />
      {report ? (
        <>
          <ShareSheet open={sheet === "share"} onClose={() => setSheet(null)} payload={sharePayloadOf(report)} />
          <CleanupSheet
            open={sheet === "cleanup"}
            onClose={() => setSheet(null)}
            cleanup={report.cleanup}
            address={address}
            noBuyerTokens={report.totals.counts.byStatus.no_buyers}
          />
        </>
      ) : null}
    </>
  );
}
