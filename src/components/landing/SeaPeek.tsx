/**
 * S1's peek card: the live example's summary, gauge and token rows, with the Simple | Messy switch. The drain (the
 * number counting down from the on-screen value to If sold now) runs when the numbers are new to the visitor: on load
 * (see SeaHero.tsx's header) and after each pick on the switch.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { useCountUp } from "@/components/app/ui/motion";
import { moneyShown } from "@/lib/format";
import { EXAMPLE_ADDRESS, EXAMPLE_MESSY_ADDRESS, type ExampleAddress, type WalletReport } from "@/contracts/client";
import { useLiveBusy, useLiveReport, type Live } from "./live";
import { PeekSwitch } from "./PeekSwitch";
import { NoScriptLine } from "./NoScript";
import { Logo, SeaPill, money } from "./SeaParts";
import { peekRows, type PeekRow } from "./sea-view";
import { heroOrigin, inView, motionOn, settle, sinceOrigin, watch } from "./sea-motion";
import { GaugeCard, SummaryHead } from "./SeaSummary";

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
          {money(row.screen)}
          {"\u00a0→ "}
          {row.sold === 0 ? "$0" : money(row.sold)}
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

function PeekRows({ report, retry }: { report: Live<WalletReport>; retry: () => void }) {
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

/** `picked`: the visitor just chose this basket on the switch, so its numbers are new to them wherever the card is. */
function usePeekDrain(
  report: Live<WalletReport>,
  ref: RefObject<HTMLDivElement | null>,
  picked: boolean,
): [Drain, () => void] {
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
    if (late && !unseen && !picked) return;
    setPhase(picked ? "drain" : "hold");
  }, [ready, ref, picked]);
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
  // The figures as the page prints them once at rest (each token rounded first, then added up).
  const atRest = moneyShown(t, report.data.holdings);
  const sold = atRest.ifSoldNow ?? 0;
  const [on] = useState(() => atRest.onScreen ?? sold);
  const pct = t.pctReal.value ?? 100;
  const shown = useCountUp(going ? sold : on, DRAIN_MS, undefined, { from: on, ease: settle });
  const p = on > sold ? Math.min(1, Math.max(0, (on - shown) / (on - sold))) : 1;
  useEffect(() => {
    if (going && shown === sold) onDone();
  }, [going, shown, sold, onDone]);
  return (
    <>
      <SummaryHead report={report} idPrefix="peek" drain={shown} />
      <GaugeCard report={report} drain={{ pct: 100 - (100 - pct) * p, p }} bar={false} />
    </>
  );
}

/**
 * The numbers on the left of the peek card for one basket (keyed by it, so a new pick starts its own drain): the drain
 * when its numbers are new to the visitor, else the numbers at rest.
 */
function PeekNumbers({
  report,
  cardRef,
  picked,
}: {
  report: Live<WalletReport>;
  cardRef: RefObject<HTMLDivElement | null>;
  picked: boolean;
}) {
  const [phase, rest] = usePeekDrain(report, cardRef, picked);
  return phase !== "rest" && report.state === "ready" ? (
    <Draining report={report} going={phase === "drain"} onDone={rest} />
  ) : (
    <>
      <SummaryHead report={report} idPrefix="peek" />
      <GaugeCard report={report} bar={false} />
    </>
  );
}

/**
 * The hero's peek card: the simple example (the page's live snapshot), or the messy one once picked on the switch.
 * The messy snapshot is asked for on the first pick only, then kept; the hero chip and the ask box stay on Simple.
 */
export function PeekCard({ report: simple, retry }: { report: Live<WalletReport>; retry: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [which, setWhich] = useState<ExampleAddress>(EXAMPLE_ADDRESS);
  const [asked, setAsked] = useState(false);
  const messy = useLiveReport(asked ? EXAMPLE_MESSY_ADDRESS : null, { recorded: true });
  const pick = useCallback((a: ExampleAddress) => {
    if (a === EXAMPLE_MESSY_ADDRESS) setAsked(true);
    setWhich(a);
  }, []);
  const onMessy = which === EXAMPLE_MESSY_ADDRESS;
  const report = onMessy ? messy.report : simple;
  const busy = useLiveBusy(report);
  const recorded = report.state === "ready" && report.recorded === true;
  return (
    <div
      className="sg-peek sg-live"
      data-testid="peek"
      data-example={which}
      aria-busy={busy}
      role="group"
      aria-label={recorded ? "Example basket, recorded" : "Example basket, live"}
      ref={ref}
    >
      <div className="sg-peek-l">
        {/* The switch stays outside the keyed numbers: re-mounting it with them would drop the keyboard focus that
            just picked the other basket, and again when the drain ends. */}
        <PeekSwitch value={which} onPick={pick} />
        <PeekNumbers key={which} report={report} cardRef={ref} picked={onMessy || asked} />
      </div>
      <PeekRows report={report} retry={onMessy ? messy.reload : retry} />
      <NoScriptLine />
    </div>
  );
}
