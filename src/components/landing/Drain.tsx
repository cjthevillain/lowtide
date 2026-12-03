/**
 * The tide story (motion spec 4): the research result drawn as water draining out of a tank as you scroll.
 * $9,901 on screen, minus $4,743 because the price slips as you sell, minus $1,837 with no buyers at all: $3,321,
 * 33.5% real. A dated, sourced citation of research note 07, not live data. Rendered at its end state; the scroll
 * engine (scroll-scenes.ts) runs it from full when motion is allowed.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SourceLine } from "./CreditLine";
import { RESEARCH, RESEARCH_USD } from "./research";
import { drainAt } from "./scroll-scenes";

/**
 * The wet sand under the water. Decorative, so it is only asked for when the tank comes near the screen: it never
 * competes with the hero still for the first load.
 */
function Sand() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);
  return (
    <div className="lt-tank-sand" ref={ref}>
      {near ? (
        <picture>
          <source type="image/avif" srcSet="/landing/sand-800.avif 800w, /landing/sand-1600.avif 1600w" sizes="(max-width: 1232px) 100vw, 1200px" />
          <source type="image/webp" srcSet="/landing/sand-800.webp 800w, /landing/sand-1600.webp 1600w" sizes="(max-width: 1232px) 100vw, 1200px" />
          <img src="/landing/sand-800.webp" alt="" width={800} height={452} decoding="async" />
        </picture>
      ) : null}
    </div>
  );
}

const pct = (n: number) => `${((n / RESEARCH_USD.onScreen) * 100).toFixed(3)}%`;

const WAVE_A = "M0 8 Q150 0 300 8 T600 8 T900 8 T1200 8 T1500 8 T1800 8 T2100 8 T2400 8";
const WAVE_B = "M0 7 Q100 13 200 7 T400 7 T600 7 T800 7 T1000 7 T1200 7 T1400 7 T1600 7 T1800 7 T2000 7 T2200 7 T2400 7";

export function Drain() {
  const end = drainAt(1);
  const tankStyle = {
    "--lvl": `${(end.level * 100).toFixed(3)}%`,
    "--lvl-end": `${(end.level * 100).toFixed(3)}%`,
    "--b1h": pct(RESEARCH_USD.priceImpact),
    "--b2h": pct(RESEARCH_USD.noRoute),
  } as CSSProperties;
  return (
    <section id="research" className="lt-drain" data-lt="drain" aria-labelledby="lt-research-title">
      <div className="lt-stage lt-wrap">
        <div className="lt-drain-head">
          <div>
            <p className="lt-kick">What we found</p>
            <h2 id="lt-research-title" className="lt-h2">
              In {RESEARCH.walletsPriced} real wallets, two thirds of the value wasn’t there.
            </h2>
          </div>
          <p className="lt-lead">
            Wallet apps multiply your tokens by the last price. We asked for a real sell quote on every token in {RESEARCH.walletsPriced} wallets, then let
            the tide go out.
          </p>
        </div>

        <p className="lt-sr">
          All {RESEARCH.walletsPriced} wallets added together: {RESEARCH.onScreen} on screen. The price slips as you sell: −{RESEARCH.priceImpact},{" "}
          {RESEARCH.priceImpactShare} of the gap. No buyers at all: −{RESEARCH.noRoute}, {RESEARCH.noRouteShare} of the gap. If sold now:{" "}
          {RESEARCH.ifSoldNow}, {RESEARCH.pctReal} real.
        </p>
        <div className="lt-tank" data-lt="tank" style={tankStyle} aria-hidden="true">
          <Sand />
          <div className="lt-band lt-b1 on" data-lt="b1">
            <div className="lt-was">
              <small>
                <span className="lt-d">On screen, where the water was</span>
                <span className="lt-m">On screen</span>
              </small>
              <div className="big lt-num">{RESEARCH.onScreen}</div>
            </div>
            <div className="r">
              <div className="big lt-num" style={{ color: "var(--lt-warn)" }}>
                −{RESEARCH.priceImpact}
              </div>
              <div className="lab">
                The price slips as you sell<span className="lt-d"> · </span>
                <br className="lt-m" />
                {RESEARCH.priceImpactShare} of the gap
              </div>
            </div>
          </div>
          <div className="lt-band lt-b2 on" data-lt="b2">
            <div className="r">
              <div className="big lt-num" style={{ color: "var(--lt-down)" }}>
                −{RESEARCH.noRoute}
              </div>
              <div className="lab">No buyers at all · {RESEARCH.noRouteShare} of the gap</div>
            </div>
          </div>
          <div className="lt-water">
            <svg className="lt-surf" viewBox="0 0 2400 14" preserveAspectRatio="none">
              <path d={`${WAVE_A} V14 H0Z`} fill="rgba(20,64,78,.93)" />
              <path d={WAVE_A} fill="none" stroke="#62E0FF" strokeWidth="2" />
            </svg>
            <svg className="lt-surf s2" viewBox="0 0 2400 14" preserveAspectRatio="none">
              <path d={WAVE_B} fill="none" stroke="#BDF1FF" strokeWidth="1.5" />
            </svg>
          </div>
          <div className="lt-read">
            <div>
              <div className="lab">
                <span data-lt="l1" style={{ opacity: 0 }}>
                  On screen
                </span>
                <span data-lt="l2">If sold now, what is really there</span>
              </div>
              <div className="val lt-num" data-lt="val">
                {RESEARCH.ifSoldNow}
              </div>
            </div>
            <div className="lt-pct on" data-lt="pct">
              <div className="val lt-num">{RESEARCH.pctReal}</div>
              <div className="lab2">real, all {RESEARCH.walletsPriced} wallets combined</div>
            </div>
          </div>
        </div>
        <SourceLine>
          {RESEARCH.citation} of recent memecoin buyers, added together ({RESEARCH.walletsSampled} sampled, {RESEARCH.walletsPriced} held priced tokens).
          Read-only. The median wallet was {RESEARCH.medianPctReal} real
        </SourceLine>
      </div>
    </section>
  );
}
