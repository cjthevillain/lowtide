/**
 * Watch: alerts when the pools of a watched wallet change.
 * Until push alerts are wired, the screen shows the wallet in view and its % real now, the tokens it would watch, the
 * rules (off, and saying so) and one clearly labelled example alert. Nothing on it pretends to be live.
 */
import { Link, createFileRoute } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS, NOT_AVAILABLE } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { SourceHealthSlot } from "@/components/SourceHealthBanner";
import { shortAddress } from "@/lib/format";
import { useSession } from "@/components/app/data/session";
import { useWalletResource } from "@/components/app/data/wallet";
import { ReportHeader } from "@/components/app/report/ReportParts";
import { LoadErrorState } from "@/components/app/report/States";
import { ProgressLabel, pctWord } from "@/components/app/report/Summary";
import { ExampleAlertRow, RuleRow, usePushSupport } from "@/components/app/watch/WatchParts";
import { Gauge } from "@/components/app/ui/Gauge";
import { Skeleton, StatusPill, TokenLogo, Toggle, buttonClass } from "@/components/app/ui/primitives";

export const Route = createFileRoute("/_app/watch")({
  head: () => ({ meta: [{ title: "Watch · Lowtide" }] }),
  component: WatchPage,
});

const SOON = "Alerts on this device open soon. These switches turn on then.";

function WatchPage() {
  const inView = useSession((s) => s.walletInView);
  const res = useWalletResource(inView);
  const push = usePushSupport();
  const credit = <Attribution note="Times in UTC" className="text-center" />;

  if (!inView) {
    return (
      <>
        <header className="flex min-h-14 flex-col justify-center gap-1 px-2 lg:px-0">
          <h1 className="text-title text-fg-1">Watch</h1>
          <p className="text-callout text-fg-2">We tell you when a pool you hold empties, drops or gets buyers again.</p>
        </header>
        <EmptyState
          icon="watch"
          title="No wallet watched yet"
          body="Open a wallet first. Then you can watch it from here."
          action={
            <Link to="/w" className={buttonClass("secondary")}>
              Check a wallet
            </Link>
          }
        />
        <footer className="mt-auto pt-6">{credit}</footer>
      </>
    );
  }

  const report = res.data;
  // The % real "right now" only once every quote is in; until then, the progress.
  const partial = report !== null && !report.progress.complete;
  const word = report && !partial ? pctWord(report) : null;
  const name = inView === EXAMPLE_ADDRESS ? "the example basket" : shortAddress(inView);

  return (
    <>
      <ReportHeader address={inView} title="Watch" />
      <SourceHealthSlot />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div className="flex flex-col gap-6">
          <section aria-labelledby="watching-h" className="flex flex-col gap-4 rounded-card bg-surface-1 p-6" data-testid="watch-card">
            <div className="flex flex-col items-center gap-4 text-center lg:flex-row lg:text-left">
              {report && !partial ? (
                <Gauge
                  value={report.totals.pctReal.value}
                  priceLag={report.totals.pctReal.value !== null && report.totals.pctReal.priceLag}
                  size={96}
                  numberClass="text-title"
                  label={word ? `${word} real` : `% real: ${NOT_AVAILABLE}`}
                />
              ) : res.status === "error" && !report ? null : (
                <Skeleton className="size-24 rounded-pill" />
              )}
              <div className="flex flex-col gap-1">
                <h2 id="watching-h" className="text-body font-medium text-fg-1">
                  Watching {name}
                </h2>
                <p className="text-callout text-fg-2">
                  {word ? `${word} real right now. We tell you when that changes.` : "We tell you when its % real changes."}
                </p>
                {partial && !res.error ? <ProgressLabel report={report} className="justify-center lg:justify-start" /> : null}
              </div>
            </div>
            <div className="flex items-center justify-between gap-4 border-t border-hairline pt-4">
              <div className="flex flex-col">
                <span className="text-body font-medium text-fg-1">Watch this wallet</span>
                <span className="text-footnote text-fg-2">{SOON}</span>
              </div>
              <Toggle checked={false} onChange={() => {}} label="Watch this wallet" disabled />
            </div>
          </section>

          {res.status === "error" && res.error && !report ? (
            <LoadErrorState error={res.error} what={name} onRetry={res.reload} offerExample={inView !== EXAMPLE_ADDRESS} />
          ) : null}

          <section aria-labelledby="alerts-h" className="flex flex-col rounded-card bg-surface-1 px-6 pb-2 pt-4" data-testid="alerts">
            <div className="flex min-h-chip items-center justify-between gap-4 border-b border-hairline pb-3">
              <h2 id="alerts-h" className="text-headline text-fg-1">
                Recent alerts
              </h2>
              <span className="text-footnote text-fg-2">None yet</span>
            </div>
            <p className="pt-4 text-callout text-fg-2">Pool changes we see while you watch show here. This is what one looks like:</p>
            <ul>
              <ExampleAlertRow />
            </ul>
          </section>

          {report && report.holdings.length ? (
            <section aria-labelledby="watched-h" className="flex flex-col rounded-card bg-surface-1 px-6 pb-2 pt-4" data-testid="watched-tokens">
              <div className="flex min-h-chip items-center justify-between gap-4 border-b border-hairline pb-3">
                <h2 id="watched-h" className="text-headline text-fg-1">
                  Tokens we would watch
                </h2>
                <span className="text-footnote text-fg-2">{report.holdings.length}</span>
              </div>
              <ul>
                {report.holdings.map((h, i) => (
                  <li key={h.token.mint} className={i ? "border-t border-hairline" : ""}>
                    <Link
                      to="/w/$address/t/$mint"
                      params={{ address: inView, mint: h.token.mint }}
                      className="-mx-3 flex min-h-14 items-center gap-3 rounded-tile px-3 hover:bg-surface-2"
                    >
                      <TokenLogo token={h.token} size={32} />
                      <span className="min-w-0 flex-1 truncate text-callout font-medium text-fg-1">{h.token.name}</span>
                      <StatusPill status={h.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <section aria-labelledby="rules-h" className="flex flex-col rounded-card bg-surface-1 px-6 pb-4 pt-4" data-testid="rules">
          <div className="flex min-h-chip items-center justify-between gap-4">
            <h2 id="rules-h" className="text-headline text-fg-1">
              Alert me when
            </h2>
            <span className="rounded-pill bg-surface-3 px-2 py-1 text-footnote font-medium text-fg-1">Coming soon</span>
          </div>
          <ul>
            <RuleRow label="No buyers for a token I hold" />
            <RuleRow label="Pool drops by half" />
            <RuleRow label="My % real falls below 60%" />
            <RuleRow label="Quiet hours" sub="22:00 to 07:00 UTC" />
          </ul>
          <h3 className="pt-4 text-headline text-fg-1">Where</h3>
          <ul>
            <RuleRow
              label="Notifications on this device"
              sub={push === "unsupported" ? "This browser cannot show alerts. On iPhone, add Lowtide to the home screen first." : "Sent by your browser"}
              first
            />
          </ul>
          <p className="pt-2 text-footnote text-fg-2">{SOON}</p>
        </section>
      </div>
      <footer className="mt-auto pt-6">{credit}</footer>
    </>
  );
}
