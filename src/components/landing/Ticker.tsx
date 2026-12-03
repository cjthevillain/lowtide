/**
 * The live quote strip (motion spec 3): every token in the example basket with its on-screen value and its % real,
 * all from the one live snapshot. Each % counts up once, then never changes; prices are never animated.
 */
import { useEffect, useState } from "react";
import { STATUS_LABEL, type Holding, type WalletReport } from "@/contracts/client";
import { Credit } from "./CreditLine";
import { quoteWindow } from "./format-time";
import { quotesIn, useLive } from "./live";
import { wholeUsd } from "./scroll-scenes";
import { wholePct } from "./pct";

const COUNT_DELAY_MS = 1800;
const COUNT_MS = 1400;

type Item = { key: string; symbol: string; onScreen: string | null; pct: number | null; lag: boolean; tone: string; note: string; missing: string };

/** What a row without a % real says: its quote is on its way, we chose not to ask (dust, frozen), or it failed. */
function missingText(h: Holding): string {
  return h.status === "checking" || h.status === "not_checked" ? STATUS_LABEL[h.status] : "Not available";
}

function toItem(h: Holding): Item {
  const pct = h.pctReal.value === null ? null : h.pctReal.value;
  const bad = h.status === "no_buyers" || h.status === "dead" || h.status === "lookalike";
  const tone = pct === null ? "lt-c3" : bad || pct === 0 ? "lt-cd" : pct >= 90 ? "lt-ca" : "lt-cw";
  const note = bad ? STATUS_LABEL[h.status].toLowerCase() : "";
  return {
    key: h.token.mint,
    symbol: h.token.symbol,
    onScreen: h.onScreenUsd.value === null ? null : wholeUsd(h.onScreenUsd.value),
    pct,
    lag: "priceLag" in h.pctReal && h.pctReal.priceLag,
    tone,
    note,
    missing: missingText(h),
  };
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);

/** 0 to 1: how far the count-up has run. Starts 1.8 s after load (or when the data lands, if later). */
function useCountUp(active: boolean): number {
  const [k, setK] = useState(0);
  useEffect(() => {
    if (!active) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setK(1));
      return () => cancelAnimationFrame(id);
    }
    let raf = 0;
    const wait = Math.max(0, COUNT_DELAY_MS - performance.now());
    const t = window.setTimeout(() => {
      const t0 = performance.now();
      const step = (now: number) => {
        const x = Math.min(1, (now - t0) / COUNT_MS);
        setK(easeOut(x));
        if (x < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, wait);
    return () => {
      window.clearTimeout(t);
      cancelAnimationFrame(raf);
    };
  }, [active]);
  return k;
}

function ItemView({ it, k }: { it: Item; k: number }) {
  const shown = it.pct === null ? it.missing : `${it.lag && k === 1 ? "≈" : ""}${wholePct(it.pct * k)}% real`;
  return (
    <span>
      <b>{it.symbol}</b>
      {it.onScreen ?? "Not available"} on screen
      <em className={`lt-num ${it.tone}`}>
        {shown}
        {k === 1 && it.note ? ` · ${it.note}` : ""}
      </em>
    </span>
  );
}

function Track({ report, k }: { report: WalletReport; k: number }) {
  const items = report.holdings.map(toItem);
  // Enough copies that one set is wider than any screen, twice over for a seamless loop.
  const reps = Math.max(1, Math.ceil(14 / Math.max(1, items.length)));
  const set = (hidden: boolean) => (
    <div className="lt-track-set" aria-hidden={hidden || undefined}>
      {Array.from({ length: reps }, (_, r) =>
        r === 0 && !hidden ? (
          items.map((it) => <ItemView key={it.key} it={it} k={k} />)
        ) : (
          <span key={r} className="lt-rep" style={{ display: "contents" }} aria-hidden="true">
            {items.map((it) => (
              <ItemView key={it.key} it={it} k={k} />
            ))}
          </span>
        ),
      )}
    </div>
  );
  return (
    <div className="lt-track-box">
      <div className="lt-track">
        {set(false)}
        {set(true)}
      </div>
    </div>
  );
}

export function Ticker() {
  const { report, retry } = useLive();
  const k = useCountUp(report.state === "ready");
  const ready = report.state === "ready" ? report : null;
  const window_ = ready && !ready.filling ? quoteWindow(ready.data.quotedFrom, ready.data.quotedTo) : null;
  const label = ready ? (ready.data.example?.label ?? "Example basket") : "Example basket · real tokens, example sizes";
  const progress = ready?.filling ? ` · ${quotesIn(ready.data)}, still checking` : ready?.stalled ? ` · ${quotesIn(ready.data)}, the rest did not come back` : "";
  const tag = ready?.filling ? "filling" : report.state;
  return (
    <div className="lt-strip-wrap">
      <section className="lt-strip" aria-label="Live quotes on the example basket" aria-busy={report.state === "loading" || !!ready?.filling}>
        <div className="lt-strip-tag" data-state={tag}>
          <i aria-hidden="true" />
          {report.state === "ready" ? "Real quotes" : "Live quotes"}
        </div>
        {report.state === "ready" ? (
          <Track report={report.data} k={k} />
        ) : report.state === "loading" ? (
          <div className="lt-track-box" style={{ display: "flex", alignItems: "center", gap: 48 }}>
            <span className="lt-strip-note">Asking for live sell quotes…</span>
            {[150, 190, 170, 210, 160].map((w, i) => (
              <span key={i} className="lt-skel" style={{ width: w }} aria-hidden="true" />
            ))}
          </div>
        ) : (
          <div className="lt-track-box" style={{ display: "flex", alignItems: "center" }}>
            <span className="lt-strip-note is-msg" role="status">
              {report.message}
              {report.problem === "offline" ? null : (
                <>
                  {" "}
                  <button type="button" className="lt-textbtn" onClick={retry}>
                    Try again
                  </button>
                </>
              )}
            </span>
          </div>
        )}
      </section>
      <p className="lt-cap" data-testid="ticker-caption">
        {label}
        {window_ ? ` · quoted ${window_}` : ""}
        {progress}
        {ready?.stalled ? (
          <>
            {" "}
            <button type="button" className="lt-textbtn" onClick={retry}>
              Try again
            </button>
          </>
        ) : null}{" "}
        · <Credit />
      </p>
    </div>
  );
}
