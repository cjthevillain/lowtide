/**
 * S4 "The app": a browser window that shows the example basket in the app's own formats, live from the snapshot.
 *
 * The tab row over it is switched off (S4_TABS in landing-flags.ts): the window shows
 * the Wallet view only (summary and holdings), and its Share button opens the example's share page. With the tabs on,
 * only the views the snapshot can fill are shipped: Wallet and Share (the share card from the % real); Token, Check
 * and Watch need data the landing does not load, so their tabs are left out.
 *
 * Tab switch (motion on): the white pill slides to the new tab (transform and width, 280 ms), the old view fades out
 * (120 ms), then the new one fades in and rises 8 (200 ms). Under reduced motion the tabs switch instantly. Without
 * JavaScript the selected tab draws its own pill.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS, GAP_LABEL, NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { networkFeePerSale, networkFeePerSaleUsd, networkFeeWords } from "@/components/app/data/report";
import { formatLoss, moneyShown } from "@/lib/format";
import { SourceLine } from "./CreditLine";
import { quotesIn, useLive, useLiveBusy, type Live } from "./live";
import { NoScriptLine, NoScriptSwap } from "./NoScript";
import { wholePct } from "./pct";
import { GaugeCard, SummaryHead } from "./SeaHero";
import { Kicker, Logo, SeaPill, money } from "./SeaParts";
import { ShareCard, sharePct } from "./ShareCard";
import { pillOf, quotedAt, tableRows } from "./sea-view";
import { shareHref } from "./share-pct";
import { utcDay, utcTime } from "./format-time";
import { S4_TABS } from "./landing-flags";
import { motionOn } from "./sea-motion";

const landing = getRouteApi("/");

type Tab = "wallet" | "share";
const TABS: { id: Tab; label: string }[] = [
  { id: "wallet", label: "Wallet" },
  { id: "share", label: "Share" },
];

function WalletIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <rect x="2" y="4" width="12" height="9" rx="2.5" />
      <path d="M10.5 8.5h1.5" />
    </svg>
  );
}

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
 * loads the fee is not missing, only on its way, so a placeholder stands in for it.
 */
function FeeLine({ report }: { report: Live<WalletReport> }) {
  const r = report.state === "ready" ? report.data : null;
  const fee = r ? networkFeeWords(networkFeePerSale(r), networkFeePerSaleUsd(r)) : null;
  return (
    <p className="sg-fee sg-only-m" data-testid="s4-fee">
      Network fee on top:{" "}
      {report.state === "loading" ? (
        <span className="sg-skel" style={{ width: 150 }} />
      ) : (
        <>{fee === null ? NOT_AVAILABLE : `${fee} per sale`}.</>
      )}
    </p>
  );
}

function Breakdown({ report }: { report: Live<WalletReport> }) {
  // Price slips + No buyers = the gap in the summary above, to the cent as shown.
  const shown = report.state === "ready" ? moneyShown(report.data.totals) : null;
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

/**
 * The Wallet view. With the tabs on, its Share button opens the Share tab (`onShare`); without them it is a link to the
 * example's share page, shown once the % real is known.
 */
function WalletView({ report, onShare }: { report: Live<WalletReport>; onShare?: () => void }) {
  const r = report.state === "ready" ? report.data : null;
  const pct = sharePct(r);
  const shareLabel = (
    <>
      <ShareIcon />
      <span className="sg-only-d">Share</span>
      <span className="sg-only-m">Share{pct ? ` ${pct.about ? "≈" : ""}${wholePct(pct.pct)}%` : ""}</span>
    </>
  );
  const shareBtn = onShare ? (
    <button type="button" className="sg-btn sg-btn-ink sg-share-btn" onClick={onShare}>
      {shareLabel}
    </button>
  ) : pct ? (
    <a
      className="sg-btn sg-btn-ink sg-share-btn"
      href={shareHref({ pct: wholePct(pct.pct), example: true, about: pct.about })}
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

function ShareView({ report }: { report: Live<WalletReport> }) {
  const r = report.state === "ready" ? report.data : null;
  return (
    <div className="sg-sv">
      <ShareCard pct={sharePct(r)} variant="wide" />
    </div>
  );
}

/**
 * "Example basket · real tokens, example sizes · quoted 3 Dec 16:37 UTC" (or how far the quotes are). While it loads,
 * "quoted live"; without JavaScript (it never loads), "quotes load with JavaScript" in its place.
 */
function sourceText(report: Live<WalletReport>): ReactNode {
  const head = "Example basket · real tokens, example sizes";
  if (report.state === "loading")
    return (
      <>
        {head} · <NoScriptSwap js="quoted live" off="quotes load with JavaScript" />
      </>
    );
  if (report.state === "unavailable") return `${head} · ${NOT_AVAILABLE}`;
  const r = report.data;
  if (!r.progress.complete) return `${head} · ${quotesIn(r)}`;
  const at = quotedAt(r);
  return `${head} · quoted ${utcDay(at).replace(/ \d{4}$/, "")} ${utcTime(at)} UTC`;
}

export function SeaApp() {
  const { report } = useLive();
  const busy = useLiveBusy();
  const { origin } = landing.useLoaderData();
  const [tab, setTab] = useState<Tab>("wallet");
  // The view on show: it follows the selected tab after the old one has faded out (at once without motion).
  const [view, setView] = useState<Tab>("wallet");
  const [leaving, setLeaving] = useState(false);
  const [switched, setSwitched] = useState(false);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const refs = useRef<Record<Tab, HTMLButtonElement | null>>({ wallet: null, share: null });

  const swap = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(swap.current), []);

  // The sliding pill sits under the selected tab (measured; again when the tabs change size).
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const place = () => {
      const on = refs.current[tab];
      if (!on) return;
      // In fractional pixels (offsetLeft and offsetWidth round). The list only ever moves, never scales, as it comes in.
      const box = el.getBoundingClientRect();
      const r = on.getBoundingClientRect();
      setPill({ x: r.left - box.left - el.clientLeft, w: r.width });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tab]);
  const r = report.state === "ready" ? report.data : null;
  const pct = sharePct(r);
  const host = origin.replace(/^https?:\/\//, "");
  const path =
    tab === "wallet"
      ? `/w/${EXAMPLE_ADDRESS}`
      : pct
        ? shareHref({ pct: wholePct(pct.pct), example: true, about: pct.about })
        : "/s/";

  const panelClass = (t: Tab) =>
    `sg-panel${view === t && leaving ? " is-out" : ""}${view === t && switched ? " is-in" : ""}`;
  const pick = (t: Tab, focus = false) => {
    setTab(t);
    if (focus) refs.current[t]?.focus();
    clearTimeout(swap.current);
    if (t === view) {
      setLeaving(false);
      return;
    }
    if (!motionOn()) {
      setView(t);
      return;
    }
    setLeaving(true);
    swap.current = setTimeout(() => {
      setSwitched(true);
      setView(t);
      setLeaving(false);
    }, 120);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % TABS.length
        : e.key === "ArrowLeft"
          ? (i - 1 + TABS.length) % TABS.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? TABS.length - 1
              : -1;
    const to = TABS[next];
    if (!to) return;
    e.preventDefault();
    pick(to.id, true);
  };

  return (
    <section id="the-app" className="sg-sec sg-app" aria-labelledby="sg-app-title" data-testid="s4">
      <div className="sg-aurora sg-aurora-app" aria-hidden="true" />
      <div className="sg-head sg-head-c" data-reveal="group">
        <Kicker ri={0}>The app</Kicker>
        <h2 id="sg-app-title" className="sg-h2" data-ri="1">
          Your whole wallet, at low tide.
        </h2>
        <p className="sg-lead" data-ri="2">
          <span className="sg-only-d">
            What it would pay out if sold now, and the reason behind every token. In your browser, on desktop and phone.
          </span>
          <span className="sg-only-m">What it would pay out if sold now, and the reason behind every token.</span>
        </p>
      </div>
      {S4_TABS ? (
        <div
          className="sg-tabs"
          role="tablist"
          aria-label="App views"
          data-reveal="self"
          ref={list}
          data-pill={pill ? "" : undefined}
          style={pill ? ({ "--px": `${pill.x}px`, "--pw": `${pill.w}px` } as CSSProperties) : undefined}
        >
          <span className="sg-tab-pill" aria-hidden="true" />
          {TABS.map((t) => {
            const on = t.id === tab;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  refs.current[t.id] = el;
                }}
                type="button"
                role="tab"
                id={`sg-tab-${t.id}`}
                aria-selected={on}
                aria-controls={`sg-panel-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => pick(t.id)}
                onKeyDown={onKey}
                className="sg-tab"
              >
                {on ? t.id === "wallet" ? <WalletIcon /> : <ShareIcon size={16} /> : null}
                {t.label}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="sg-win" data-tab={tab} data-reveal="self">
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
        {S4_TABS ? (
          <>
            <div
              role="tabpanel"
              id="sg-panel-wallet"
              aria-labelledby="sg-tab-wallet"
              hidden={view !== "wallet"}
              className={`${panelClass("wallet")} sg-live`}
              aria-busy={busy}
            >
              <WalletView report={report} onShare={() => pick("share", true)} />
              <NoScriptLine />
            </div>
            <div
              role="tabpanel"
              id="sg-panel-share"
              aria-labelledby="sg-tab-share"
              hidden={view !== "share"}
              className={panelClass("share")}
            >
              <ShareView report={report} />
            </div>
          </>
        ) : (
          <div className="sg-panel sg-live" data-testid="app-wallet" aria-busy={busy}>
            <WalletView report={report} />
            <NoScriptLine />
          </div>
        )}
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
