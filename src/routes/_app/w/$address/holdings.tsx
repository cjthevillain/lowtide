/**
 * All holdings ("See all 11" on phones): every row in the totals, in the table's order, then the rows left out.
 * Data: the same wallet report (cached in the tab, or loaded).
 */
import { Suspense, lazy, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { isExampleAddress, isWalletAddress } from "@/contracts/client";
import { earlyWalletScript } from "@/components/app/data/api";
import { Icon } from "@/components/Icon";
import { SourceHealthSlot } from "@/components/SourceHealthBanner";
import { shortAddress } from "@/lib/format";
import { QuotedWindow } from "@/components/app/ui/LocalTime";
import { listRows } from "@/components/app/data/report";
import { HoldingsList, HoldingsTable, OutOfTotals, sortWords } from "@/components/app/report/Holdings";
import { useTableSort } from "@/components/app/data/session";
import { LoadErrorState, ReportSkeleton } from "@/components/app/report/States";
import { RefreshError, ReportFooter, useWalletReport } from "@/components/app/report/ReportParts";
import { ProgressLabel } from "@/components/app/report/Progress";
import { useIsDesktop } from "@/components/app/ui/motion";
import { exampleTitle } from "@/components/app/example-names";
import { useMountedOnce } from "@/components/app/ui/lazy";

const SourcesSheet = lazy(() =>
  import("@/components/app/sheets/SourcesSheet").then((m) => ({ default: m.SourcesSheet })),
);

export const Route = createFileRoute("/_app/w/$address/holdings")({
  head: ({ params }) => ({
    meta: [
      {
        title: `Holdings · ${exampleTitle(params.address) ?? shortAddress(params.address)} · Lowtide`,
      },
    ],
    scripts: isWalletAddress(params.address) ? [{ children: earlyWalletScript(params.address) }] : [],
  }),
  component: HoldingsPage,
});

function HoldingsPage() {
  const { address } = Route.useParams();
  const res = useWalletReport(address);
  const sort = useTableSort();
  const desktop = useIsDesktop();
  const report = res.data;
  const count = report ? listRows(report).length : null;
  // "Where this data came from", as on the wallet: the credit's Sources opens it.
  const [sources, setSources] = useState(false);
  const sourcesMounted = useMountedOnce(sources);
  return (
    <>
      <header className="relative flex min-h-14 items-center justify-center">
        <Link
          to="/w/$address"
          params={{ address }}
          aria-label="Back to the wallet"
          className="absolute left-0 flex size-11 items-center justify-center rounded-pill bg-surface-2 text-fg-1 hover:bg-surface-3"
        >
          <Icon name="back" size={20} />
        </Link>
        <p className="text-body font-semibold text-fg-1" aria-hidden>
          Holdings
        </p>
      </header>
      <SourceHealthSlot />
      <div className="flex flex-col gap-2 px-4 lg:px-0">
        <h1 className="text-title text-fg-1">
          {count === null ? "Holdings" : `${count} ${count === 1 ? "token" : "tokens"}`}
        </h1>
        <p className="text-callout text-fg-2">Sorted by {sortWords(sort)}. The value is what a sale pays right now.</p>
        {report && !report.progress.complete && !res.error ? <ProgressLabel report={report} /> : null}
      </div>
      {report ? (
        <>
          {res.error ? (
            <RefreshError error={res.error} onRetry={res.reload} partial={!report.progress.complete} />
          ) : null}
          {desktop ? (
            <HoldingsTable report={report} meta={<QuotedWindow from={report.quotedFrom} to={report.quotedTo} />} />
          ) : (
            <HoldingsList report={report} />
          )}
          <OutOfTotals report={report} />
        </>
      ) : res.status === "error" && res.error ? (
        <LoadErrorState
          error={res.error}
          what="this wallet"
          onRetry={res.reload}
          offerExample={!isExampleAddress(address)}
        />
      ) : (
        <ReportSkeleton holdings />
      )}
      {/* The credit comes with the report (or its error), not under the skeleton, where the report would push it. */}
      {report || res.status === "error" ? <ReportFooter report={report} onSources={() => setSources(true)} /> : null}
      {report && sourcesMounted ? (
        <Suspense fallback={null}>
          <SourcesSheet
            open={sources}
            onClose={() => setSources(false)}
            input={{ screen: "wallet", report }}
            onRefresh={res.reload}
            onRetry={res.reload}
          />
        </Suspense>
      ) : null}
    </>
  );
}
