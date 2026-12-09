/**
 * S4 "The app": a browser window that shows the example basket in the app's own formats, live from the snapshot.
 *
 * The window shows the Wallet view (summary and holdings); its Share button opens the example's share page.
 */
import type { ReactNode } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import {
  EXAMPLE_ADDRESS,
  GAP_LABEL,
  NOT_AVAILABLE,
  shareHref,
  sharePctOf,
  type WalletReport,
} from "@/contracts/client";
import { networkFeePerSale, networkFeeWords } from "@/components/app/data/report";
import { formatLoss, moneyShown, pctRealLabel } from "@/lib/format";
import { LocalTime } from "@/components/app/ui/LocalTime";
import { SourceLine } from "./CreditLine";
import { quotesIn, useLive, useLiveBusy, type Live } from "./live";
import { NoScriptLine, NoScriptSwap } from "./NoScript";
import { GaugeCard, SummaryHead } from "./SeaSummary";
import { Logo, SeaPill, money } from "./SeaParts";
import { sharePct } from "./ShareCard";
import { pillOf, quotedAt, tableRows } from "./sea-view";

const landing = getRouteApi("/");

export function ShareIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 10V2.5M5 5.2L8 2.2l3 3" />
      <path d="M3 9v3.5A1.5 1.5 0 0 0 4.5 14h7a1.5 1.5 0 0 0 1.5-1.5V9" />
    </svg>
  );
}

/**
 * The fee line under the phone summary, as in the app: "Network fee on top: under $0.01 per sale." While the example
 * loads the fee is not missing, only on its way, so a placeholder stands in for it. A recording that did not read the
 * fee says so ("not in this recording") rather than Not available, which would read as a live source failing.
 */
function FeeLine({ report }: { report: Live<WalletReport> }) {
  const r = report.state === "ready" ? report.data : null;
  const fee = r ? networkFeeWords(networkFeePerSale(r)) : null;
  const lamports = r?.totals.fees.networkFeePerSaleLamports;
  const unrecorded = lamports != null && "reason" in lamports && lamports.reason === "not_recorded";
  return (
    <p className="sg-fee sg-only-m" data-testid="s4-fee">
      Network fee on top:{" "}
      {report.state === "loading" ? (
        <span className="sg-skel" style={{ width: 150 }} />
      ) : fee !== null ? (
        <>{fee} per sale.</>
      ) : (
        <>{unrecorded ? "not in this recording" : NOT_AVAILABLE}.</>
      )}
    </p>
  );
}

function Breakdown({ report }: { report: Live<WalletReport> }) {
  // Price slips + No buyers = the gap in the summary above, to the cent as shown.
  const shown = report.state === "ready" ? moneyShown(report.data.totals, report.data.holdings) : null;
  const loss = (v: number | null | undefined) => (v == null ? NOT_AVAILABLE : formatLoss(v));
  return (
    <dl className="sg-brk">
      <div>
        <dt>
          <i className="sg-dot-s" aria-hidden="true" />
          {GAP_LABEL.priceSlips}
        </dt>
        <dd>
          {report.state === "loading" ? <span className="sg-skel" style={{ width: 64 }} /> : loss(shown?.priceSlips)}
        </dd>
      </div>
      <div>
        <dt>
          <i className="sg-dot-n" aria-hidden="true" />
          {GAP_LABEL.noBuyers}
        </dt>
        <dd>
          {report.state === "loading" ? <span className="sg-skel" style={{ width: 64 }} /> : loss(shown?.noBuyers)}
        </dd>
      </div>
    </dl>
  );
}

/** The Wallet view. Its Share button is a link to the example's share page, shown once the % real is known. */
function WalletView({ report }: { report: Live<WalletReport> }) {
  const r = report.state === "ready" ? report.data : null;
  const pct = sharePct(r);
  const shareLabel = (
    <>
      <ShareIcon />
      <span className="sg-only-d">Share</span>
      <span className="sg-only-m">Share{pct ? ` ${pctRealLabel(pct.pct, pct.about)}%` : ""}</span>
    </>
  );
  const shareBtn = pct ? (
    <a
      className="sg-btn sg-btn-ink sg-share-btn"
      href={shareHref({ pct: sharePctOf(pct.pct, pct.about), example: true, about: pct.about })}
    >
      {shareLabel}
    </a>
  ) : report.state === "loading" ? (
    // Below 390 the Share button has its own row; while the % is on its way a placeholder holds that row.
    <span className="sg-skel sg-share-skel" aria-hidden="true" />
  ) : null;
  return (
    <div className="sg-wv">
      <div className="sg-wv-l">
        <SummaryHead report={report} idPrefix="app" />
        <div className="sg-wv-card">
          <GaugeCard report={report} share={shareBtn} vessel />
          <Breakdown report={report} />
          <FeeLine report={report} />
        </div>
      </div>
      <div className="sg-wv-r sg-only-d">
        <table className="sg-tbl">
          <caption className="sg-sr">Holdings in the example basket</caption>
          <thead>
            <tr>
              <th scope="col">Token</th>
              <th scope="col">On screen</th>
              <th scope="col">If sold now</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {r ? (
              tableRows(r).map((h) => (
                <tr key={h.token.mint}>
                  <th scope="row">
                    <Logo token={h.token} size={32} />
                    <span>
                      <b>{h.token.symbol}</b>
                      <small>{h.token.name}</small>
                    </span>
                  </th>
                  <td>{money(h.onScreenUsd.value)}</td>
                  <td>
                    <b>{money(h.sellNowUsd.value)}</b>
                  </td>
                  <td>
                    <SeaPill facts={pillOf(h)} />
                  </td>
                </tr>
              ))
            ) : (
              <tr className="sg-tbl-note">
                <td colSpan={4}>{report.state === "unavailable" ? report.message : "Asking for live sell quotes…"}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The parts of "Example basket · real tokens, example sizes · quoted 16:37" in the visitor's clock ("recorded 2 Dec,
 * 18:13" for the recorded example), or how far the quotes are. While it loads, "quoted live"; without JavaScript (it
 * never loads), "quotes load with JavaScript" in its place.
 */
function sourceText(report: Live<WalletReport>): ReactNode[] {
  const head = ["Example basket", "real tokens, example sizes"];
  if (report.state === "loading")
    return [...head, <NoScriptSwap key="q" js="quoted live" off="quotes load with JavaScript" />];
  if (report.state === "unavailable") return [...head, NOT_AVAILABLE];
  const r = report.data;
  if (!r.progress.complete) return [...head, quotesIn(r)];
  return [
    ...head,
    <span key="q">
      {report.recorded ? "recorded" : "quoted"} <LocalTime iso={quotedAt(r)} />
    </span>,
  ];
}

export function SeaApp() {
  const { report } = useLive();
  const busy = useLiveBusy();
  const { origin } = landing.useLoaderData();
  const host = origin.replace(/^https?:\/\//, "");
  const path = `/w/${EXAMPLE_ADDRESS}`;

  return (
    <section id="the-app" className="sg-sec sg-app" aria-labelledby="sg-app-title" data-testid="s4">
      <div className="sg-head sg-head-c" data-reveal="group">
        <h2 id="sg-app-title" className="sg-h2" data-ri="0">
          Your whole wallet, at low tide.
        </h2>
        <p className="sg-lead" data-ri="1">
          <span className="sg-only-d">
            What it would pay out if sold now, and the reason behind every token. In your browser, on desktop and phone.
          </span>
          <span className="sg-only-m">What it would pay out if sold now, and the reason behind every token.</span>
        </p>
      </div>
      <div className="sg-win" data-reveal="self">
        <div className="sg-win-bar" aria-hidden="true">
          <span className="sg-win-dots">
            <i />
            <i />
            <i />
          </span>
          <span className="sg-win-url">
            {host}
            {path}
          </span>
          <span className="sg-win-pad" />
        </div>
        <div className="sg-live" data-testid="app-wallet" aria-busy={busy}>
          <WalletView report={report} />
          <NoScriptLine />
        </div>
      </div>
      <div className="sg-app-foot">
        <Link to="/w/$address" params={{ address: EXAMPLE_ADDRESS }} className="sg-btn sg-btn-line sg-btn-lg">
          Open the example basket
        </Link>
        <SourceLine className="sg-src">{sourceText(report)}</SourceLine>
      </div>
    </section>
  );
}
