/**
 * S1: the Sea glass nav (rendered by Landing, over the hero) and the hero. The aurora is CSS (radial gradients, sea.css); the peek card under the ask box is
 * the app's summary format, filled from the live example-basket snapshot (live.tsx), never made-up numbers.
 *
 * Motion (sea-motion.ts, sea.css): the hero's load sequence is plain CSS from the first paint. The one move with
 * meaning is the peek's drain: the big number counts down from the on-screen value to If sold now, the gauge empties
 * from 100 to its % real and the losses grow on the bar. It runs only when the visitor has not yet seen the number:
 * the live snapshot came in while the card was still fading in (by 1 s), or the card is still off screen. Then the
 * number first shows the on-screen value and drains at 900 ms (once 30% of the card is in view). Otherwise the real
 * value simply shows, at rest.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { Link } from "@tanstack/react-router";
import { useCountUp } from "@/components/app/ui/motion";
import { EXAMPLE_ADDRESS, NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { formatClockUtc, formatLoss, moneyShown } from "@/lib/format";
import { AskBox } from "./AskBox";
import { Credit } from "./CreditLine";
import { quotesIn, useLive, useLiveBusy, type Live } from "./live";
import { NavConnect } from "./NavConnect";
import { NoScriptLine } from "./NoScript";
import { ThemeButton } from "./ThemeButton";
import { wholePct } from "./pct";
import { ArcGauge, Cents, GapBar, Logo, SeaLockup, SeaPill, money, pctRealWords } from "./SeaParts";
import { barWeights, peekRows, quotedAt, type PeekRow } from "./sea-view";
import { heroOrigin, inView, motionOn, settle, sinceOrigin, watch } from "./sea-motion";
import { listRows } from "@/components/app/data/report";
import { Vessel } from "@/components/app/ui/Vessel";

/**
 * `page`: the page the nav sits on. On the landing its section links are bare hashes; elsewhere they lead back to the
 * landing's sections. On How we calculate that link is the current page; the share page has no theme button, because
 * it stays dark to match the card that was shared.
 */
/** The site nav. `other`: a page of the site outside the three named (the 404), with links back to the landing. */
export function SeaNav({ page = "landing" }: { page?: "landing" | "how" | "share" | "other" }) {
  const home = page === "landing" ? "" : "/";
  return (
    <header className="sg-top">
      <nav className="sg-nav sg-in" aria-label="Site">
        <a href="/" className="sg-logo-link" aria-label="Lowtide home">
          <SeaLockup width={112} intro />
        </a>
        <div className="sg-nav-links">
          <a href={`${home}#how-it-works`}>How it works</a>
          <a href={`${home}#features`}>Features</a>
          <Link to="/how" aria-current={page === "how" ? "page" : undefined}>
            How we calculate
          </Link>
          <a href={`${home}#faq`}>Questions</a>
        </div>
        <div className="sg-nav-end">
          {page === "share" ? null : <ThemeButton />}
          <NavConnect className="sg-btn sg-btn-ink sg-nav-cta" srClass="sg-sr" />
        </div>
      </nav>
    </header>
  );
}

/** "A 6-token basket is 81% real →": the count and the % come from the live snapshot. */
/** The chip's trailing arrow, in a box of its own so it can nudge on hover (details.css). */
const Nudge = () => <span className="lt-nudge">→</span>;

function ExampleChip({ report }: { report: Live<WalletReport> }) {
  const r = report.state === "ready" ? report.data : null;
  const pct = r?.totals.pctReal.value ?? null;
  const about = r && "priceLag" in r.totals.pctReal ? r.totals.pctReal.priceLag : false;
  return (
    <Link to="/w/$address" params={{ address: EXAMPLE_ADDRESS }} className="sg-hchip" data-testid="example-chip">
      <span className="sg-hchip-tag">Example</span>
      {report.state === "loading" ? (
        <span className="sg-hchip-t">
          A <span className="sg-skel sg-skel-in" style={{ width: "1.2ch" }} />
          -token basket is <span className="sg-skel sg-skel-in" style={{ width: "2.4ch" }} />% real <Nudge />
        </span>
      ) : r && pct !== null ? (
        <span className="sg-hchip-t">
          A {listRows(r).length}-token basket is {about ? "≈" : ""}
          {wholePct(pct)}% real <Nudge />
        </span>
      ) : report.state === "unavailable" && report.problem === "key" ? (
        <span className="sg-hchip-t">
          Needs a CoinGecko API key <Nudge />
        </span>
      ) : (
        <span className="sg-hchip-t">
          Example basket: {NOT_AVAILABLE} <Nudge />
        </span>
      )}
    </Link>
  );
}

export function SeaHero() {
  const { report } = useLive();
  return (
    <section className="sg-hero" aria-labelledby="sg-title" data-testid="s1">
      <div className="sg-aurora sg-aurora-hero" aria-hidden="true">
        {/* Three blobs, bottom to top as in the mock-ups (teal, lilac, peach), so each can drift on its own. */}
        <i className="sg-blob sg-b1" />
        <i className="sg-blob sg-b2" />
        <i className="sg-blob sg-b3" />
      </div>
      <div className="sg-hero-copy">
        <ExampleChip report={report} />
        <h1 id="sg-title" className="sg-h1">
          <span className="sg-h1-l">What’s your wallet</span> <span className="sg-h1-l">really worth?</span>
        </h1>
        <p className="sg-sub">
          <span className="sg-sub-lead">A price isn’t a payout.</span> See what each token would really sell for.
        </p>
        <AskBox id="sg-ask-hero" />
        <p className="sg-hcredit">
          <span className="sg-hcredit-a">Read-only · Nothing to sign · No account</span>
          <span className="sg-hcredit-dot"> · </span>
          <span className="sg-hcredit-b">
            <Credit />
          </span>
        </p>
      </div>
      <PeekCard report={report} />
    </section>
  );
}

// ---------------------------------------------------------------- the peek card

/** The loading words under 390, where the long ones would push "If sold now" onto two lines. */
const META_LOADING_SHORT = "Example · Getting quotes…";

/** "Example · quoted 16:37 UTC", "Example · 4 of 6 quotes in", or what is going on. */
export function quoteMeta(report: Live<WalletReport>): string {
  if (report.state === "loading") return "Example · Asking for live sell quotes…";
  if (report.state === "unavailable") return `Example · ${NOT_AVAILABLE}`;
  const r = report.data;
  if (!r.progress.complete) return `Example · ${quotesIn(r)}`;
  return `Example · quoted ${formatClockUtc(quotedAt(r))} UTC`;
}

/**
 * The summary block shared by the hero peek and the app window: "If sold now", the big number, on screen and gap.
 * `drain` is the number to draw while the peek drains; screen readers get the real value.
 */
export function SummaryHead({
  report,
  idPrefix,
  drain,
}: {
  report: Live<WalletReport>;
  idPrefix: string;
  drain?: number;
}) {
  const r = report.state === "ready" ? report.data : null;
  const t = r?.totals;
  // On screen − If sold now = the gap, to the cent as shown.
  const shown = t ? moneyShown(t) : null;
  const loading = report.state === "loading";
  return (
    <div className="sg-sum-head">
      <div className="sg-sum-top">
        <span className="sg-sum-label" id={`${idPrefix}-label`}>
          If sold now
        </span>
        <span
          className="sg-sum-meta"
          data-state={report.state === "ready" ? (r?.progress.complete ? "live" : "filling") : report.state}
        >
          <i aria-hidden="true" />
          {/* One line: below 390 it ends in an ellipsis where it does not fit, and the loading words are shorter. */}
          {loading ? (
            <>
              <span className="sg-sum-meta-t sg-meta-long">{quoteMeta(report)}</span>
              <span className="sg-sum-meta-t sg-meta-short">{META_LOADING_SHORT}</span>
            </>
          ) : (
            <span className="sg-sum-meta-t">{quoteMeta(report)}</span>
          )}
        </span>
      </div>
      <p
        className={`sg-sum-big${t && t.ifSoldNowUsd.value !== null ? "" : " is-na"}`}
        data-testid={`${idPrefix}-value`}
      >
        {loading ? (
          <span className="sg-skel sg-skel-big" />
        ) : drain !== undefined ? (
          <>
            <span aria-hidden="true">
              <Cents usd={drain} />
            </span>
            <span className="sg-sr">
              <Cents usd={t?.ifSoldNowUsd.value ?? null} />
            </span>
          </>
        ) : (
          <Cents usd={t?.ifSoldNowUsd.value ?? null} />
        )}
      </p>
      <p className="sg-sum-line">
        {loading ? (
          <span className="sg-skel" style={{ width: 200 }} />
        ) : (
          <>
            On screen {money(shown?.onScreen ?? null)} ·{" "}
            <b className="sg-gap">{shown?.gap == null ? NOT_AVAILABLE : formatLoss(shown.gap)}</b>
          </>
        )}
      </p>
    </div>
  );
}

/**
 * The inner card: gauge, "81% real", "of the screen price" (and the Share button in the app window), and the bar.
 * While the peek drains, `drain` holds the % real to draw (100 down to the real one) and how far along it is (0 to 1).
 * The app window (`vessel`) shows the app's own % real Vessel, at rest; the hero's peek keeps the arc.
 */
export function GaugeCard({
  report,
  share,
  drain,
  vessel = false,
}: {
  report: Live<WalletReport>;
  share?: ReactNode;
  drain?: { pct: number; p: number };
  vessel?: boolean;
}) {
  const r = report.state === "ready" ? report.data : null;
  const p = r?.totals.pctReal;
  const pct = p?.value ?? null;
  const about = p && "priceLag" in p ? p.priceLag : false;
  return (
    <div className="sg-gcard">
      <div className="sg-gcard-row">
        {vessel ? (
          <Vessel size={56} level={pct} text={pct === null ? "–" : `${about ? "≈" : ""}${wholePct(pct)}`} />
        ) : (
          <ArcGauge pct={report.state === "loading" ? null : drain ? drain.pct : pct} about={about} />
        )}
        <div className="sg-gcard-t">
          <b>
            {report.state === "loading" ? (
              <span className="sg-skel" style={{ width: 80 }} />
            ) : drain ? (
              <>
                <span aria-hidden="true">{pctRealWords(drain.pct, about)}</span>
                <span className="sg-sr">{pctRealWords(pct, about)}</span>
              </>
            ) : (
              pctRealWords(pct, about)
            )}
          </b>
          <span>of the screen price</span>
        </div>
        {share}
      </div>
      <GapBar weights={r ? barWeights(r) : null} drain={drain?.p} />
    </div>
  );
}

function PeekLine({ row, delay }: { row: PeekRow; delay: number | null }) {
  const many = row.tokens.length > 1;
  return (
    <li
      className={delay === null ? "sg-prow" : "sg-prow is-in"}
      style={delay === null ? undefined : ({ "--pd": `${Math.round(delay)}ms` } as CSSProperties)}
    >
      <span className={many ? "sg-stack" : "sg-prow-logo"} aria-hidden="true">
        {row.tokens.slice(0, 3).map((t) => (
          <Logo key={t.mint} token={t} size={many ? 28 : 28} />
        ))}
      </span>
      <span className="sg-prow-main">
        <span className="sg-prow-name">{row.name}</span>
        <span className="sg-prow-vals">
          {money(row.screen)} → {row.sold === 0 ? "$0" : money(row.sold)}
        </span>
      </span>
      <SeaPill facts={row.pill} className="sg-prow-pill" />
    </li>
  );
}

const SLOTS = 4;
/** The peek's token rows come in at 1100 ms, 60 ms apart (sea.css animates the placeholders from the first paint). */
const ROWS_AT = 1100;
const ROWS_STEP = 60;

/**
 * The live rows. When they replace the placeholders, a row whose turn has not come yet still comes in at its time;
 * one whose placeholder already showed just appears. Decided when they first show, in the browser (the server never
 * has rows).
 */
function ReadyRows({ report }: { report: WalletReport }) {
  const [arrived] = useState(() => {
    const origin = heroOrigin();
    return origin === null ? null : sinceOrigin(origin);
  });
  const rows = peekRows(report, SLOTS);
  return (
    <ul className="sg-prows" aria-label="Tokens in the example basket">
      {rows.map((row, i) => {
        const slot = ROWS_AT + i * ROWS_STEP;
        return <PeekLine key={row.key} row={row} delay={arrived === null || arrived >= slot ? null : slot - arrived} />;
      })}
      {Array.from({ length: Math.max(0, SLOTS - rows.length) }, (_, i) => (
        <li key={`pad-${i}`} className="sg-prow sg-prow-pad" aria-hidden="true" />
      ))}
    </ul>
  );
}

function PeekRows({ report }: { report: Live<WalletReport> }) {
  const { retry } = useLive();
  if (report.state === "loading") {
    return (
      <ul className="sg-prows" aria-hidden="true">
        {Array.from({ length: SLOTS }, (_, i) => (
          <li key={i} className="sg-prow sg-prow-sk">
            <span className="sg-skel sg-skel-dot" />
            <span className="sg-prow-main">
              <span className="sg-skel" style={{ width: 70 }} />
            </span>
            <span className="sg-skel" style={{ width: 120 }} />
          </li>
        ))}
      </ul>
    );
  }
  if (report.state === "unavailable") {
    return (
      <div className="sg-prows sg-prows-note" role="status">
        <p>{report.message}</p>
        {/* Offline waits for the connection; a key problem waits for the key to be fixed and the server restarted. */}
        {report.problem === "offline" || report.problem === "key" ? null : (
          <button type="button" className="sg-btn sg-btn-line sg-btn-sm" onClick={retry}>
            Try again
          </button>
        )}
      </div>
    );
  }
  return <ReadyRows report={report.data} />;
}

// ---------------------------------------------------------------- the drain

type Drain = "rest" | "hold" | "drain";
/** The drain starts 900 ms into the hero sequence and runs 1200 ms (--t-count). */
const DRAIN_AT = 900;
const DRAIN_MS = 1200;
/** A snapshot later than this, with the card on screen, is shown at rest: the visitor may have seen the card. */
const DRAIN_LATEST = 1000;
/** On screen this long without reaching 30% in view (a short phone screen), the drain runs anyway. */
const DRAIN_SAFETY = 1000;

function usePeekDrain(report: Live<WalletReport>, ref: RefObject<HTMLDivElement | null>): [Drain, () => void] {
  const [phase, setPhase] = useState<Drain>("rest");
  const origin = useRef<number | null>(null);
  const decided = useRef(false);
  useEffect(() => {
    origin.current = heroOrigin();
  }, []);
  const ready = report.state === "ready" ? report.data : null;
  // Decided once, when the first snapshot arrives, before the browser paints it: hold at the on-screen value, or rest.
  useLayoutEffect(() => {
    if (!ready || decided.current) return;
    decided.current = true;
    const t = ready.totals;
    const on = t.onScreenUsd.value;
    const sold = t.ifSoldNowUsd.value;
    const el = ref.current;
    if (!el || !motionOn() || on === null || sold === null || t.pctReal.value === null || !(sold < on)) return;
    const box = el.getBoundingClientRect();
    const unseen = box.top >= window.innerHeight || box.bottom <= 0;
    const late = origin.current === null || sinceOrigin(origin.current) > DRAIN_LATEST;
    if (late && !unseen) return;
    setPhase("hold");
  }, [ready, ref]);
  // Hold until 900 ms into the sequence and 30% of the card in view (or on screen for a second), then drain.
  useEffect(() => {
    if (phase !== "hold") return;
    const el = ref.current;
    if (!el) return;
    let visible = false;
    let due = false;
    let safety: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      if (visible && due) setPhase("drain");
    };
    const wait = origin.current === null ? 0 : Math.max(0, DRAIN_AT - sinceOrigin(origin.current));
    const timer = setTimeout(() => {
      due = true;
      go();
    }, wait);
    const stopPeek = watch(el, "peek", (e) => {
      visible = visible || inView(e, "peek");
      go();
    });
    const stopEdge = watch(el, "edge", (e) => {
      clearTimeout(safety);
      if (e.isIntersecting)
        safety = setTimeout(() => {
          visible = true;
          go();
        }, DRAIN_SAFETY);
    });
    return () => {
      clearTimeout(timer);
      clearTimeout(safety);
      stopPeek();
      stopEdge();
    };
  }, [phase, ref]);
  const rest = useCallback(() => setPhase("rest"), []);
  return [phase, rest];
}

/** The left of the peek while it holds or drains: the number from the on-screen value down to If sold now. */
function Draining({
  report,
  going,
  onDone,
}: {
  report: Live<WalletReport> & { state: "ready" };
  going: boolean;
  onDone: () => void;
}) {
  const t = report.data.totals;
  const sold = t.ifSoldNowUsd.value ?? 0;
  const [on] = useState(() => t.onScreenUsd.value ?? sold);
  const pct = t.pctReal.value ?? 100;
  const shown = useCountUp(going ? sold : on, DRAIN_MS, undefined, { from: on, ease: settle });
  const p = on > sold ? Math.min(1, Math.max(0, (on - shown) / (on - sold))) : 1;
  useEffect(() => {
    if (going && shown === sold) onDone();
  }, [going, shown, sold, onDone]);
  return (
    <>
      <SummaryHead report={report} idPrefix="peek" drain={shown} />
      <GaugeCard report={report} drain={{ pct: 100 - (100 - pct) * p, p }} />
    </>
  );
}

function PeekCard({ report }: { report: Live<WalletReport> }) {
  const busy = useLiveBusy();
  const ref = useRef<HTMLDivElement>(null);
  const [phase, rest] = usePeekDrain(report, ref);
  return (
    <div
      className="sg-peek sg-live"
      data-testid="peek"
      aria-busy={busy}
      role="group"
      aria-label="Example basket, live"
      ref={ref}
    >
      <div className="sg-peek-l">
        {phase !== "rest" && report.state === "ready" ? (
          <Draining report={report} going={phase === "drain"} onDone={rest} />
        ) : (
          <>
            <SummaryHead report={report} idPrefix="peek" />
            <GaugeCard report={report} />
          </>
        )}
      </div>
      <PeekRows report={report} />
      <NoScriptLine />
    </div>
  );
}
