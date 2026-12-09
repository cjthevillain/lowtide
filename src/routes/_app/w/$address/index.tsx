/**
 * Wallet report: "If sold now", % real, the gap, the holdings and clean-up. Data: GET /api/wallet/$address.
 * Phones: hero, gauge card, the first five rows ("See all"), clean-up. Desktop: hero and history cards, then the table.
 * Speed: the HTML asks for the report itself, the loading hero is in that HTML, and the sheets load when first opened.
 * The first-visit guide (three tips over the report) shows once per device, and its code loads only then.
 */
import { Suspense, lazy, useEffect, useLayoutEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { isExampleAddress, isWalletAddress } from "@/contracts/client";
import { earlyWalletScript } from "@/components/app/data/api";
import { SourceHealthSlot } from "@/components/SourceHealthBanner";
import { shortAddress } from "@/lib/format";
import { saveWalletScroll, useHistory } from "@/components/app/data/session";
import { useMintRedirect } from "@/components/app/data/mint-redirect";
import { LoadErrorState, ReportSkeleton } from "@/components/app/report/States";
import {
  ReportFooter,
  ReportHeader,
  ShareButton,
  reportTitle,
  useWalletReport,
} from "@/components/app/report/ReportParts";
import { useIsDesktop } from "@/components/app/ui/motion";
import { preloadable, useMountedOnce, whenIdle } from "@/components/app/ui/lazy";
import { useGuide } from "@/components/app/guide/state";
import { useWalletTab } from "@/components/app/ui/tab";
import { exampleTitle } from "@/components/app/example-names";

export const Route = createFileRoute("/_app/w/$address/")({
  head: ({ params }) => ({
    meta: [
      {
        title: `${exampleTitle(params.address) ?? `Wallet ${shortAddress(params.address)}`} · Lowtide`,
      },
    ],
    // Ask for the report from the HTML itself, while the app's code loads (see earlyWalletScript).
    scripts: isWalletAddress(params.address) ? [{ children: earlyWalletScript(params.address) }] : [],
  }),
  component: WalletReportPage,
});

// The report view (hero, holdings, clean-up) loads on its own: the first load carries the frame and loading state.
const loadView = () => import("@/components/app/report/ReportView");
const ReportBody = preloadable(() => loadView().then((m) => m.ReportBody));
const ReportFreshness = preloadable(() => loadView().then((m) => m.ReportFreshness));

// The sheets load when first opened (and, once the report is on screen, while the browser is idle).
const loadShare = () => import("@/components/app/sheets/ShareSheet");
const loadCleanup = () => import("@/components/app/sheets/CleanupSheet");
const ShareSheet = lazy(() => loadShare().then((m) => ({ default: m.ShareSheet })));
const CleanupSheet = lazy(() => loadCleanup().then((m) => ({ default: m.CleanupSheet })));
// "Where this data came from" loads only when it is first opened.
const SourcesSheet = lazy(() =>
  import("@/components/app/sheets/SourcesSheet").then((m) => ({ default: m.SourcesSheet })),
);
// The first-visit guide loads only when it is about to show: a returning visitor never loads it.
const FirstVisitGuide = lazy(() =>
  import("@/components/app/guide/FirstVisitGuide").then((m) => ({ default: m.FirstVisitGuide })),
);

function WalletReportPage() {
  const { address } = Route.useParams();
  const res = useWalletReport(address);
  const history = useHistory(address);
  const desktop = useIsDesktop();
  const [sheet, setSheet] = useState<"share" | "cleanup" | "sources" | null>(null);
  const report = res.data;
  useWalletTab(address, report);
  const title = reportTitle(address);
  const shareMounted = useMountedOnce(sheet === "share");
  const cleanupMounted = useMountedOnce(sheet === "cleanup");
  const sourcesMounted = useMountedOnce(sheet === "sources");
  const openSources = () => setSheet("sources");
  const hasReport = report !== null;
  const guide = useGuide(address, report, res.error !== null);
  // A token address pasted as a wallet goes to Check with that token.
  const toCheck = useMintRedirect(address, res.error);
  useEffect(() => {
    if (!hasReport) return;
    return whenIdle(() => {
      void loadShare();
      void loadCleanup();
    });
  }, [hasReport]);

  // Keep where the page is scrolled to, for "All holdings" on a token page. Read from scroll events, not on the way
  // out: by then the page below may already be gone and the position cut short.
  useLayoutEffect(() => {
    let y = window.scrollY;
    const onScroll = () => {
      y = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      saveWalletScroll(address, y);
    };
  }, [address]);

  // The report view's code starts loading as soon as the page is up (the report itself is already on its way).
  useEffect(() => {
    void ReportBody.preload();
    void ReportFreshness.preload();
  }, []);

  // While quotes fill in, the progress takes the freshness label's place. A wallet with nothing to price has no
  // status and nothing to refresh. While the report loads, an empty slot keeps the label's line (1024 to 1279 px),
  // so the report lands without moving down.
  const freshness = !report ? (
    <span aria-hidden />
  ) : report.holdings.length ? (
    <Suspense fallback={null}>
      <ReportFreshness
        report={report}
        refreshing={res.refreshing}
        error={res.error}
        onRefresh={res.reload}
        onSources={openSources}
      />
    </Suspense>
  ) : null;

  let body;
  // The credit footer comes with what it credits: not under the loading skeleton, where the report landing would push
  // it down the screen (a layout shift); with the report, or with the error that stands in for it.
  if (!report) {
    body =
      res.status === "error" && res.error && !toCheck ? (
        <>
          <LoadErrorState
            error={res.error}
            what={isExampleAddress(address) ? "the example basket" : "this wallet"}
            onRetry={res.reload}
            offerExample={!isExampleAddress(address)}
          />
          <ReportFooter report={null} />
        </>
      ) : (
        <ReportSkeleton example={isExampleAddress(address)} />
      );
  } else {
    body = (
      <Suspense fallback={<ReportSkeleton example={isExampleAddress(address)} />}>
        <ReportBody
          report={report}
          address={address}
          history={history}
          desktop={desktop}
          refreshing={res.refreshing}
          error={res.error}
          onRetry={res.reload}
          onShare={report.share ? () => setSheet("share") : null}
          onCleanup={() => setSheet("cleanup")}
          onSources={openSources}
        />
        <ReportFooter report={report} onSources={openSources} />
      </Suspense>
    );
  }

  return (
    <>
      <ReportHeader
        address={address}
        title={title}
        exampleSwitch
        freshness={freshness}
        trailing={report ? <ShareButton report={report} onClick={() => setSheet("share")} /> : null}
      />
      <SourceHealthSlot />
      {body}
      {report ? (
        <Suspense fallback={null}>
          {shareMounted ? (
            <ShareSheet open={sheet === "share"} onClose={() => setSheet(null)} payload={report.share ?? null} />
          ) : null}
          {cleanupMounted ? (
            <CleanupSheet open={sheet === "cleanup"} onClose={() => setSheet(null)} cleanup={report.cleanup} />
          ) : null}
          {sourcesMounted ? (
            <SourcesSheet
              open={sheet === "sources"}
              onClose={() => setSheet(null)}
              input={{ screen: "wallet", report }}
              onRefresh={res.reload}
              onRetry={res.reload}
            />
          ) : null}
        </Suspense>
      ) : null}
      {guide.open && report ? (
        <Suspense fallback={null}>
          <FirstVisitGuide key={guide.run} report={report} quietFocus={guide.auto} onClose={guide.close} />
        </Suspense>
      ) : null}
    </>
  );
}
