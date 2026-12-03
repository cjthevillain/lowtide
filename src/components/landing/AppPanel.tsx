/**
 * "The app, in a lit panel" (motion spec 5): the wallet screen drawn live from the example-basket snapshot. Desktop
 * shows the app window with the phone in front; phones show the phone. Every number is from the one snapshot; while
 * it loads, or when it cannot be read, the frames stay empty and say why. Never a stored or invented figure.
 */
import type { ReactNode } from "react";
import {
  EXIT_DOOR_LABEL,
  GAP_LABEL,
  STATUS_LABEL,
  STATUS_TONE,
  type ExitDoor,
  type Holding,
  type StatusPill,
  type WalletReport,
} from "@/contracts/client";
import { Icon, type IconName } from "@/components/Icon";
import { formatPct, formatRawAmount, formatUsd, splitUsd } from "@/lib/format";
import { utcTime } from "./format-time";
import { Gauge } from "./Gauge";
import { quotesIn, useLive } from "./live";
import { wholePct } from "./pct";

const STATUS_ORDER: StatusPill[] = ["sells_in_full", "price_slips", "no_buyers", "dead", "lookalike", "unavailable", "checking", "not_checked"];
const TONE_COLOR = { up: "var(--lt-up)", warn: "var(--lt-warn)", down: "var(--lt-down)", neutral: "var(--lt-fg-2)" } as const;
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function exitDoorText(d: ExitDoor): string {
  if (d.kind === "part_of_bag" && d.measured) return formatUsd(d.measured.usd);
  return d.kind === "unknown" ? EXIT_DOOR_LABEL.unknown : EXIT_DOOR_LABEL[d.kind];
}

/** A row whose quote is on its way says Checking; one we chose not to quote says Not checked; else Not available. */
function missing(h: Holding): string {
  return h.status === "checking" || h.status === "not_checked" ? STATUS_LABEL[h.status] : "Not available";
}

function pctText(h: Holding): string {
  const p = h.pctReal;
  if (p.value === null) return missing(h);
  return "priceLag" in p && p.priceLag ? "≈100%" : formatPct(p.value, 0);
}

/** "2.8M TED": the raw amount stays a BigInt until this last display step. */
function shortAmount(h: Holding): string {
  const whole = Number(formatRawAmount(h.amount.raw, h.amount.decimals, 2).replace(/,/g, ""));
  return `${compact.format(whole)} ${h.token.symbol}`;
}

function money(m: { value: number | null }): string {
  return m.value === null ? "Not available" : formatUsd(m.value);
}

function Tag({ status }: { status: StatusPill }) {
  return (
    <span className="lt-tag" data-tone={STATUS_TONE[status]}>
      {STATUS_LABEL[status]}
    </span>
  );
}

function TokenLogo({ h }: { h: Holding }) {
  return (
    <span className="lt-logo-i" style={{ position: "relative" }} aria-hidden="true">
      {h.token.symbol.slice(0, 1)}
      {h.token.logoUrl ? (
        <img
          src={h.token.logoUrl}
          alt=""
          width={20}
          height={20}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
          onError={(e) => (e.currentTarget.style.display = "none")}
        />
      ) : null}
    </span>
  );
}

function HeroValue({ r, size }: { r: WalletReport; size?: "phone" }) {
  const v = r.totals.ifSoldNowUsd.value;
  const s = v === null ? null : splitUsd(v);
  const gap = r.totals.gap.totalUsd.value;
  return (
    <>
      <div className="lt-hero-val lt-num" style={size === "phone" ? undefined : undefined}>
        {s ? (
          <>
            {s.whole}
            <span className="dec">{s.decimals}</span>
          </>
        ) : (
          "Not available"
        )}
      </div>
      <div className="lt-hero-sub lt-num">
        On screen {money(r.totals.onScreenUsd)}
        {gap !== null && gap > 0 ? (
          <>
            {" · "}
            <span style={{ color: "var(--lt-down)" }}>{formatUsd(-gap)}</span>
          </>
        ) : null}
      </div>
    </>
  );
}

function GapBar({ r }: { r: WalletReport }) {
  const on = r.totals.onScreenUsd.value ?? 0;
  const sell = r.totals.ifSoldNowUsd.value ?? 0;
  const slips = Math.max(0, r.totals.gap.priceSlipsUsd.value ?? 0);
  const none = r.totals.gap.noBuyersUsd.value ?? 0;
  if (on <= 0) return <div className="lt-gapbar" />;
  const w = (x: number) => `${(x / on) * 100}%`;
  return (
    <div className="lt-gapbar" aria-hidden="true">
      <i style={{ width: w(Math.min(sell, on)), background: "var(--lt-accent)" }} />
      {slips > 0 ? <i style={{ width: w(slips), background: "var(--lt-warn)" }} /> : null}
      {none > 0 ? <i style={{ width: w(none), background: "var(--lt-down)" }} /> : null}
    </div>
  );
}

function Legend({ r }: { r: WalletReport }) {
  const slips = r.totals.gap.priceSlipsUsd.value;
  const none = r.totals.gap.noBuyersUsd.value;
  return (
    <div className="lt-legend lt-num">
      <div>
        <span>
          <i style={{ background: "var(--lt-warn)" }} />
          {GAP_LABEL.priceSlips}
        </span>
        <b>{slips === null ? "Not available" : formatUsd(-slips)}</b>
      </div>
      <div>
        <span>
          <i style={{ background: "var(--lt-down)" }} />
          {GAP_LABEL.noBuyers}
        </span>
        <b>{none === null ? "Not available" : formatUsd(-none)}</b>
      </div>
    </div>
  );
}

function quotedAt(r: WalletReport): string {
  if (!r.progress.complete) return `Checking · ${quotesIn(r)}`;
  return r.quotedTo ? `Live · quoted ${utcTime(r.quotedTo)} UTC` : "Live";
}

const NAV: [IconName, string][] = [
  ["wallet", "Wallet"],
  ["check", "Check"],
  ["watch", "Watch"],
  ["info", "How we calculate"],
];

function DesktopApp({ r }: { r: WalletReport | null }) {
  const pct = r?.totals.pctReal.value ?? null;
  const lag = !!r && "priceLag" in r.totals.pctReal && r.totals.pctReal.priceLag;
  return (
    <div className="lt-app">
      <div className="lt-app-side">
        <img className="lt-app-logo" src="/brand/lockup-flat.svg" alt="" width={77} height={22} style={{ height: 22, width: "auto", marginLeft: 8 }} loading="lazy" decoding="async" />
        <div className="lt-app-nav">
          {NAV.map(([icon, label], i) => (
            <span key={label} aria-current={i === 0 ? "page" : undefined}>
              <Icon name={icon} size={16} />
              {label}
            </span>
          ))}
        </div>
        <div className="lt-app-chip">
          <span className="lt-avatar" style={{ width: 28, height: 28 }} aria-hidden="true" />
          <div>
            Example basket
            <small>Read-only</small>
          </div>
        </div>
      </div>
      <div className="lt-app-main">
        <div className="lt-app-head">
          <h3>
            Wallet
            {r ? (
              <span className="lt-live" data-checking={r.progress.complete ? undefined : ""}>
                <i />
                {quotedAt(r)}
              </span>
            ) : null}
          </h3>
          <span className="lt-chip">
            <Icon name="share" size={14} />
            {pct === null ? "Share" : `Share ${lag ? "≈" : ""}${wholePct(pct)}%`}
          </span>
        </div>
        <div className="lt-app-top">
          <div className="lt-card">
            <div className="lt-hero-row">
              <div style={{ minWidth: 0 }}>
                <div className="lt-card-h">If sold now</div>
                {r ? <HeroValue r={r} /> : <Skel w={200} h={42} />}
              </div>
              <Gauge value={r ? pct : null} lag={lag} size={68} />
            </div>
            {r ? (
              <>
                <GapBar r={r} />
                <Legend r={r} />
              </>
            ) : (
              <Skel w={300} h={40} />
            )}
          </div>
          <div className="lt-card">
            <div className="lt-card-h">Status</div>
            <div className="lt-status-list">
              {r ? (
                STATUS_ORDER.filter((s) => r.totals.counts.byStatus[s] > 0).map((s) => (
                  <div key={s}>
                    <Tag status={s} />
                    <span style={{ color: "var(--lt-fg-2)" }}>
                      {r.totals.counts.byStatus[s]} {r.totals.counts.byStatus[s] === 1 ? "token" : "tokens"}
                    </span>
                  </div>
                ))
              ) : (
                <Skel w={180} h={60} />
              )}
            </div>
          </div>
        </div>
        <div className="lt-card" style={{ paddingBottom: 6 }}>
          <div className="lt-app-head" style={{ marginBottom: 12 }}>
            <span style={{ fontSize: 15, fontWeight: 500 }}>Holdings</span>
            <span className="lt-card-h" style={{ fontSize: 11 }}>
              {r ? `${r.holdings.length} tokens · ` : ""}Powered by CoinGecko API · Sell quotes: Jupiter
            </span>
          </div>
          {r ? <HoldingsTable r={r} /> : <Skel w={600} h={180} />}
        </div>
      </div>
    </div>
  );
}

function HoldingsTable({ r }: { r: WalletReport }) {
  return (
    <table className="lt-table lt-num">
      <thead>
        <tr>
          <th scope="col">Token</th>
          <th scope="col">Amount</th>
          <th scope="col">On screen</th>
          <th scope="col">If sold now</th>
          <th scope="col">% real</th>
          <th scope="col">Exit door</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {r.holdings.slice(0, 7).map((h) => (
          <tr key={h.token.mint}>
            <td>
              <span className="lt-tok">
                <TokenLogo h={h} />
                {h.token.name}
              </span>
            </td>
            <td>
              {formatRawAmount(h.amount.raw, h.amount.decimals, 0)} {h.token.symbol}
            </td>
            <td>{money(h.onScreenUsd)}</td>
            <td className="v">{h.sellNowUsd.value === null ? missing(h) : formatUsd(h.sellNowUsd.value)}</td>
            <td style={{ color: TONE_COLOR[STATUS_TONE[h.status]] }}>{pctText(h)}</td>
            <td>{exitDoorText(h.exitDoor)}</td>
            <td>
              <Tag status={h.status} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Phone({ r }: { r: WalletReport | null }) {
  const pct = r?.totals.pctReal.value ?? null;
  const lag = !!r && "priceLag" in r.totals.pctReal && r.totals.pctReal.priceLag;
  return (
    <div className="lt-phone">
      <div className="lt-phone-bar" aria-hidden="true">
        <span>9:41</span>
        <i className="lt-batt" />
      </div>
      <div className="lt-phone-head">
        <span className="lt-chip">
          <span className="lt-avatar" style={{ width: 18, height: 18 }} aria-hidden="true" />
          Example basket
        </span>
        <span className="lt-chip" style={{ width: 30, padding: 0, justifyContent: "center" }} aria-hidden="true">
          <Icon name="share" size={14} />
        </span>
      </div>
      <div className="lt-phone-body">
        <div>
          <div className="lt-app-head">
            <span className="lt-card-h">If sold now</span>
            {r ? (
              <span className="lt-live" data-checking={r.progress.complete ? undefined : ""}>
                <i />
                {quotedAt(r)}
              </span>
            ) : null}
          </div>
          {r ? <HeroValue r={r} size="phone" /> : <Skel w={190} h={40} />}
        </div>
        <div className="lt-card" style={{ padding: 14 }}>
          <div className="lt-hero-row" style={{ alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Gauge value={r ? pct : null} lag={lag} size={46} stroke={8} label="" />
              <div>
                <div style={{ fontWeight: 500 }}>{pct === null ? "% real" : `${lag ? "≈" : ""}${wholePct(pct)}% real`}</div>
                <div style={{ color: "var(--lt-fg-2)", fontSize: 11 }}>of the screen price</div>
              </div>
            </div>
            <span className="lt-chip" style={{ background: "var(--lt-surface-3)" }}>
              {pct === null ? "Share" : `Share ${wholePct(pct)}%`}
            </span>
          </div>
          {r ? (
            <>
              <GapBar r={r} />
              <Legend r={r} />
            </>
          ) : null}
        </div>
        <div>
          <div className="lt-app-head">
            <span style={{ fontWeight: 600, fontSize: 14 }}>Holdings</span>
            <span style={{ color: "var(--lt-accent)", fontSize: 12, fontWeight: 500 }}>{r ? `See all ${r.holdings.length}` : "See all"}</span>
          </div>
          <div style={{ marginTop: 4 }}>
            {r
              ? r.holdings.slice(0, 4).map((h) => (
                  <div className="lt-prow lt-num" key={h.token.mint}>
                    <TokenLogo h={h} />
                    <div className="nm">
                      <b>{h.token.name}</b>
                      <small>{shortAmount(h)}</small>
                    </div>
                    <div className="vl">
                      {h.sellNowUsd.value === null ? missing(h) : formatUsd(h.sellNowUsd.value)}
                      <div>
                        <Tag status={h.status} />
                      </div>
                    </div>
                  </div>
                ))
              : [0, 1, 2].map((i) => (
                  <div className="lt-prow" key={i}>
                    <Skel w={220} h={30} />
                  </div>
                ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Skel({ w, h }: { w: number; h: number }) {
  return <span className="lt-skel" style={{ display: "block", width: "100%", maxWidth: w, height: h, marginTop: 8 }} aria-hidden="true" />;
}

function StateNote({ children }: { children: ReactNode }) {
  return (
    <div className="lt-panel-state">
      <div>{children}</div>
    </div>
  );
}

export function AppPanel() {
  const { report, retry } = useLive();
  const r = report.state === "ready" ? report.data : null;
  const summary = r
    ? `Example basket, live: if sold now ${money(r.totals.ifSoldNowUsd)} of ${money(r.totals.onScreenUsd)} on screen, ${r.totals.pctReal.value === null ? "% real not available" : `${formatPct(r.totals.pctReal.value, 0)} real`}${r.progress.complete ? "" : `, ${quotesIn(r)}, still checking`}.`
    : null;
  return (
    <div className="lt-panel" data-lt="panel" data-state={report.state}>
      {summary ? <p className="lt-sr">{summary}</p> : null}
      <div aria-hidden="true">
        <DesktopApp r={r} />
        <Phone r={r} />
      </div>
      <div className="lt-shine" aria-hidden="true">
        <i />
      </div>
      {report.state === "loading" ? (
        <StateNote>
          <b>Asking for live sell quotes…</b>
          The example basket is quoted live, like any wallet.
        </StateNote>
      ) : report.state === "unavailable" ? (
        <StateNote>
          <b>{report.message}</b>
          {report.problem === "offline" ? null : (
            <>
              Paste an address above to check your own wallet, or{" "}
              <button type="button" className="lt-textbtn" onClick={retry}>
                try again
              </button>
              .
            </>
          )}
        </StateNote>
      ) : null}
    </div>
  );
}
