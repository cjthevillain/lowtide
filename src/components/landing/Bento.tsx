/**
 * "What it does": the feature grid. Market numbers on the tiles come from the one live snapshot (the example basket
 * and one round-trip check on a token from it); the research tiles cite research note 07 with its date.
 */
import { Link } from "@tanstack/react-router";
import { ROUND_TRIP_ASSUMPTION_TEXT, type Holding, type RoundTripCheck, type WalletReport } from "@/contracts/client";
import { formatUsd } from "@/lib/format";
import { exitDoorText } from "./AppPanel";
import { SourceLine } from "./CreditLine";
import { quoteWindow, utcDay, utcTime } from "./format-time";
import { Gauge } from "./Gauge";
import { useLive, type Live } from "./live";
import { EMPTY_ACCOUNT_SHARE, RESEARCH } from "./research";
import { wholeUsd } from "./scroll-scenes";
import { wholePct } from "./pct";

function Skel({ w = "100%", h = 14, mt = 0 }: { w?: number | string; h?: number; mt?: number }) {
  return <span className="lt-skel" style={{ display: "block", width: w, maxWidth: "100%", height: h, marginTop: mt }} aria-hidden="true" />;
}

function Unavailable({ message, offline, onRetry }: { message: string; offline: boolean; onRetry: () => void }) {
  return (
    <p className="lt-src" role="status">
      {message}
      {offline ? null : (
        <>
          {" "}
          <button type="button" className="lt-textbtn" onClick={onRetry}>
            Try again
          </button>
        </>
      )}
    </p>
  );
}

// ---------------------------------------------------------------- Check before you buy

function CheckRows({ check }: { check: RoundTripCheck }) {
  return (
    <div className="lt-check-rows lt-num">
      {check.rows.slice(0, 4).map((row) => {
        const back = row.backOutUsd.value;
        const pct = row.comesBackPct.value;
        const tone = pct === null ? "var(--lt-fg-3)" : pct >= 95 ? "var(--lt-accent)" : "var(--lt-warn)";
        return (
          <div className="lt-check-row" key={row.putInUsd}>
            <span>Put in {wholeUsd(row.putInUsd)}</span>
            <div className="lt-meter" aria-hidden="true">
              <i style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%`, background: tone }} />
            </div>
            <b>{back === null ? "Not available" : `${formatUsd(back)} back`}</b>
          </div>
        );
      })}
    </div>
  );
}

function CheckTile({ check, retry }: { check: Live<RoundTripCheck>; retry: () => void }) {
  return (
    <article className="lt-tile lt-span2 lt-check" aria-labelledby="lt-t-check">
      <div style={{ display: "flex", flexDirection: "column" }}>
        <h3 id="lt-t-check">Check before you buy</h3>
        <p className="d">Type an amount. See what you would get back if you sold it straight away.</p>
        <div className="lt-tile-foot">
          <Link to="/check" className="lt-textbtn" style={{ textDecoration: "none", fontWeight: 600 }}>
            Check a token
          </Link>
          {check.state === "ready" ? (
            <SourceLine className="lt-src">
              {check.data.token.name} · round trips quoted {utcTime(check.data.snapshotAt)} UTC, {utcDay(check.data.snapshotAt)}, {ROUND_TRIP_ASSUMPTION_TEXT}
            </SourceLine>
          ) : null}
        </div>
      </div>
      {check.state === "ready" ? (
        <CheckRows check={check.data} />
      ) : (
        <div className={check.state === "loading" ? "lt-check-rows" : "lt-check-rows lt-check-off"} aria-busy={check.state === "loading"}>
          {[0, 1, 2, 3].map((i) => (
            <div className="lt-check-row" key={i} aria-hidden="true">
              <Skel w={70} />
              <Skel h={4} />
              <Skel w={90} />
            </div>
          ))}
          {check.state === "unavailable" ? (
            <div className="lt-check-msg">
              <Unavailable message={check.message} offline={check.problem === "offline"} onRetry={retry} />
            </div>
          ) : null}
        </div>
      )}
    </article>
  );
}

// ---------------------------------------------------------------- Watch (example alert)

function alertFrom(r: WalletReport): { h: Holding; title: string } | null {
  const none = r.holdings.find((h) => h.status === "no_buyers" && h.onScreenUsd.value !== null);
  if (none) return { h: none, title: `${none.token.symbol} has no buyers right now` };
  const slips = [...r.holdings]
    .filter((h) => h.pctReal.value !== null && h.status === "price_slips")
    .sort((a, b) => (a.pctReal.value ?? 0) - (b.pctReal.value ?? 0))[0];
  if (slips) return { h: slips, title: `${slips.token.symbol} slipped to ${wholePct(slips.pctReal.value ?? 0)}% real` };
  return null;
}

function WatchTile({ report }: { report: Live<WalletReport> }) {
  const a = report.state === "ready" ? alertFrom(report.data) : null;
  const at = a?.h.quote.kind === "quoted" || a?.h.quote.kind === "no_route" ? a.h.quote.at : report.state === "ready" ? report.data.snapshotAt : null;
  return (
    <article className="lt-tile" aria-labelledby="lt-t-watch">
      <div className="lt-notif">
        <div className="lt-notif-top">
          <b>Lowtide</b>
          <span className="lt-ex-badge">Example alert</span>
        </div>
        {report.state === "loading" ? (
          <>
            <Skel w="80%" h={16} mt={10} />
            <Skel w="60%" mt={8} />
          </>
        ) : a ? (
          <>
            <strong>{a.title}</strong>
            <p className="lt-num">
              On screen {a.h.onScreenUsd.value === null ? "Not available" : formatUsd(a.h.onScreenUsd.value)}. If sold now{" "}
              {a.h.sellNowUsd.value === null ? "Not available" : formatUsd(a.h.sellNowUsd.value)}.
            </p>
            {at ? <p className="lt-num" style={{ fontSize: 12, color: "var(--lt-fg-3)" }}>{utcTime(at)} UTC · from the example basket</p> : null}
          </>
        ) : (
          <p>Alerts show here when a token in the basket loses its buyers.</p>
        )}
      </div>
      <div className="lt-tile-foot">
        <h3 id="lt-t-watch">Watch alerts</h3>
        <p className="d">A nudge when buyers leave one of your tokens, or the exit door gets smaller.</p>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------- Exit door

const DOOR_RANK = (h: Holding) => (h.exitDoor.kind === "part_of_bag" ? (h.exitDoor.measured ? 0 : 1) : h.exitDoor.kind === "none" ? 2 : h.exitDoor.kind === "whole_bag" ? 3 : 4);
const DOOR_TONE: Record<string, string> = { "0": "var(--lt-accent)", "1": "var(--lt-warn)", "2": "var(--lt-down)", "3": "var(--lt-up)", "4": "var(--lt-fg-3)" };

function doors(r: WalletReport): Holding[] {
  const picked: Holding[] = [];
  const seen = new Set<number>();
  for (const h of [...r.holdings].sort((a, b) => DOOR_RANK(a) - DOOR_RANK(b))) {
    const k = DOOR_RANK(h);
    if (k === 4 || seen.has(k)) continue;
    seen.add(k);
    picked.push(h);
  }
  for (const h of r.holdings) if (picked.length < 3 && !picked.includes(h) && DOOR_RANK(h) !== 4) picked.push(h);
  return picked.slice(0, 3);
}

function ExitDoorTile({ report }: { report: Live<WalletReport> }) {
  const r = report.state === "ready" ? report.data : null;
  const window_ = r ? quoteWindow(r.quotedFrom, r.quotedTo) : null;
  return (
    <article className="lt-tile" aria-labelledby="lt-t-door">
      <div className="lt-doors lt-num">
        {r
          ? doors(r).map((h) => (
              <div key={h.token.mint}>
                <span>{h.token.name}</span>
                <b style={{ color: DOOR_TONE[String(DOOR_RANK(h))] }}>{exitDoorText(h.exitDoor)}</b>
              </div>
            ))
          : [0, 1, 2].map((i) => (
              <div key={i}>
                <Skel w={90} />
                <Skel w={60} />
              </div>
            ))}
      </div>
      <div className="lt-tile-foot">
        <h3 id="lt-t-door">Exit door</h3>
        <p className="d">How much of each token you can sell before the price slips away.</p>
        {r ? (
          <SourceLine className="lt-src">
            {r.example?.label ?? "Example basket"}
            {window_ ? ` · quoted ${window_}` : ""}
          </SourceLine>
        ) : null}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------- Share

function ShareTile({ report }: { report: Live<WalletReport> }) {
  // The card shows the basket's % real once every quote is in, never a part-way figure.
  const r = report.state === "ready" && report.data.progress.complete ? report.data : null;
  const pct = r?.totals.pctReal.value ?? null;
  const lag = !!r && "priceLag" in r.totals.pctReal && r.totals.pctReal.priceLag;
  const shown = pct === null ? "–" : `${lag ? "≈" : ""}${wholePct(pct)}%`;
  return (
    <article className="lt-tile lt-span3 lt-share" aria-labelledby="lt-t-share">
      <div>
        <h3 id="lt-t-share">Share the percentage, not the amounts.</h3>
        <p className="d" style={{ fontSize: 17, lineHeight: "26px", marginTop: 16 }}>
          Your card shows one number. No balances and no address. As a Blink, friends can check their own wallet right from the post.
        </p>
      </div>
      <div className="lt-post">
        <div className="lt-post-who">
          <span className="lt-avatar" aria-hidden="true" />
          <div>
            Your name
            <small>@yourhandle · Just now</small>
          </div>
        </div>
        <p style={{ fontSize: 16 }}>My wallet is {shown} real. What’s yours?</p>
        <div className="lt-card-share">
          <div className="lt-card-share-in">
            <Gauge value={pct} lag={lag} size={132} stroke={8} />
            <div>
              <img src="/brand/lockup-flat.svg" alt="Lowtide" width={84} height={24} style={{ height: 24, width: "auto" }} loading="lazy" />
              <div className="t">My wallet is {shown} real.</div>
              <p className="lt-src" style={{ marginTop: 10, fontSize: 12 }}>
                Powered by CoinGecko API
              </p>
            </div>
          </div>
          <div className="lt-card-share-foot">
            <div>
              What’s your wallet really worth?
              <small>Lowtide · read-only check</small>
            </div>
            <a href="#check-yours" className="lt-btn lt-btn-acc" style={{ height: 40 }}>
              Check yours
            </a>
          </div>
        </div>
        <p className="lt-src" style={{ fontSize: 12 }}>
          Example card, made from the example basket’s live % real. The handle is a placeholder.
        </p>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------- the grid

export function Bento() {
  const { report, check, retry } = useLive();
  return (
    <section className="lt-section" aria-labelledby="lt-what-title">
      <div className="lt-wrap">
        <div className="lt-reveal">
          <p className="lt-kick">What it does</p>
          <h2 id="lt-what-title" className="lt-h2" style={{ maxWidth: 720 }}>
            Know where the water is, before it moves.
          </h2>
        </div>
        <div className="lt-bento">
          <CheckTile check={check} retry={retry} />
          <article className="lt-tile lt-stat-tile" aria-labelledby="lt-t-median">
            <div className="lt-big-stat lt-num" aria-hidden="true">
              {RESEARCH.medianPctReal.replace("%", "")}
              <em>%</em>
            </div>
            <p className="s" id="lt-t-median">
              <span className="lt-sr">{RESEARCH.medianPctReal} </span>
              real. That was the median wallet out of {RESEARCH.walletsPriced} we checked.
            </p>
            <SourceLine className="lt-src">{RESEARCH.citation}</SourceLine>
          </article>
          <WatchTile report={report} />
          <ExitDoorTile report={report} />
          <article className="lt-tile" aria-labelledby="lt-t-clean">
            <div className="lt-clean-n lt-num">
              {RESEARCH.emptyAccounts}
              <small>of {RESEARCH.tokenAccounts}</small>
            </div>
            <div className="lt-meter" style={{ marginTop: 18, height: 6 }} aria-hidden="true">
              <i style={{ width: `${(EMPTY_ACCOUNT_SHARE * 100).toFixed(1)}%` }} />
            </div>
            <p className="lt-src" style={{ marginTop: 14, fontSize: 13 }}>
              token accounts in our {RESEARCH.walletsSampled} wallet sample were empty. Each one holds a little SOL. {RESEARCH.citationSample}.
            </p>
            <div className="lt-tile-foot">
              <h3 id="lt-t-clean">Clean-up</h3>
              <p className="d">Close empty token accounts and get that SOL back. You sign every step.</p>
            </div>
          </article>
          <ShareTile report={report} />
        </div>
      </div>
    </section>
  );
}
