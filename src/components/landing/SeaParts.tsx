/**
 * Small parts of the Sea glass landing: status pills with their ring icons, the open-arc gauge, money with dimmed
 * cents, token logos, the logo lockup and a few icons. Colours come from the landing's CSS variables (sea.css), so
 * every part follows the light and dark themes.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NOT_AVAILABLE, type TokenRef } from "@/contracts/client";
import { formatUsd, splitUsd } from "@/lib/format";
import { wholePct } from "./pct";
import { settle, useArmed, type ObserverKey } from "./sea-motion";
import { SEA_TONE, pillText, type PillFacts } from "./sea-view";

export const money = (v: number | null) => (v === null ? NOT_AVAILABLE : formatUsd(v));

/** "$2,170" + dimmed ".38". Unknown prints "Not available". */
export function Cents({ usd }: { usd: number | null }) {
  if (usd === null) return <>{NOT_AVAILABLE}</>;
  const { whole, decimals } = splitUsd(usd);
  return (
    <>
      {whole}
      {decimals ? <span className="sg-cents">{decimals}</span> : null}
    </>
  );
}

export function Kicker({ children, id, ri }: { children: ReactNode; id?: string; ri?: number }) {
  return (
    <p className="sg-kick" id={id} data-ri={ri}>
      {children}
    </p>
  );
}

/** A count-up's text: a plain string, or the whole part and the dimmed cents ("$95", ".84"). */
export type CountText = string | readonly [string, string];

function CountTextView({ t }: { t: CountText }) {
  if (typeof t === "string") return <>{t}</>;
  return (
    <>
      {t[0]}
      <span className="sg-cents">{t[1]}</span>
    </>
  );
}

/** Write a count-up's text into its element (only the parts that changed). */
function drawCount(el: HTMLElement, t: CountText) {
  const [whole, cents] = typeof t === "string" ? [t, null] : t;
  let a = el.firstChild;
  if (!(a instanceof Text)) {
    a = document.createTextNode("");
    el.replaceChildren(a);
  }
  if ((a as Text).data !== whole) (a as Text).data = whole;
  let c = el.querySelector<HTMLElement>(".sg-cents");
  if (cents === null) {
    c?.remove();
    return;
  }
  if (!c) {
    c = document.createElement("span");
    c.className = "sg-cents";
    el.append(c);
  }
  if (c.textContent !== cents) c.textContent = cents;
}

/**
 * A number that counts up once, from 0, when it comes into view (sea-motion useArmed; 1100 ms on --settle). The
 * server and the first render print the real value, and it stays that way when it is on screen at load or under
 * reduced motion. While it counts, an invisible copy of the final value holds the width (tabular figures), so nothing
 * moves, and screen readers get the final value. The moving number is written straight into its element frame by
 * frame (no re-render per frame); at the end React prints the final value again.
 */
export function Count({
  value,
  format,
  duration = 1100,
  observe = "half",
  end = false,
}: {
  value: number;
  format: (v: number) => CountText;
  duration?: number;
  observe?: ObserverKey;
  end?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef<HTMLSpanElement>(null);
  const [phase, finish] = useArmed(ref, observe);
  // The start value, drawn before the browser paints the armed number.
  useLayoutEffect(() => {
    if (phase === "armed" && shown.current) drawCount(shown.current, format(0));
    // `format` is read when the phase changes; a new function each render must not redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);
  useEffect(() => {
    const el = shown.current;
    if (phase !== "run" || !el) return;
    const begin = performance.now();
    let id = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - begin) / duration);
      drawCount(el, format(p >= 1 ? value : value * settle(p)));
      if (p < 1) id = requestAnimationFrame(tick);
      else finish();
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
    // `format` is read when the count starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, value, duration, finish]);
  if (phase === "rest")
    return (
      <span ref={ref}>
        <CountTextView t={format(value)} />
      </span>
    );
  return (
    <span ref={ref} className={end ? "sg-count sg-count-end" : "sg-count"}>
      <span className="sg-count-g" aria-hidden="true">
        <CountTextView t={format(value)} />
      </span>
      <span className="sg-count-v" aria-hidden="true" ref={shown} />
      <span className="sg-sr">
        <CountTextView t={format(value)} />
      </span>
    </span>
  );
}

// ---------------------------------------------------------------- pills

const C = 37.7; // circumference of the r 6 ring

/** The pill icons: ring with a tick, ring filled to the number, empty ring, slashed ring, a turning arc, a "!" ring. */
export function PillIcon({ facts, size = 16 }: { facts: Pick<PillFacts, "status" | "pct">; size?: number }) {
  const { status, pct } = facts;
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    "aria-hidden": true,
    className: "sg-pill-ic",
  } as const;
  if (status === "sells_in_full")
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="6" fill="none" stroke="var(--ring)" strokeWidth="2.5" />
        <path
          d="M5.2 8.2l1.9 1.9 3.7-3.9"
          fill="none"
          stroke="var(--ring)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  if (status === "price_slips")
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="6" fill="none" stroke="var(--bd)" strokeWidth="2.5" />
        {pct === null ? null : (
          <circle
            cx="8"
            cy="8"
            r="6"
            transform="rotate(-90 8 8)"
            fill="none"
            stroke="var(--ring)"
            strokeWidth="2.5"
            strokeDasharray={`${((C * Math.max(0, Math.min(100, pct))) / 100).toFixed(2)} ${C}`}
          />
        )}
      </svg>
    );
  if (status === "dead")
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="6" fill="none" stroke="var(--ring)" strokeWidth="2" />
        <line x1="3.8" y1="12.2" x2="12.2" y2="3.8" stroke="var(--ring)" strokeWidth="2" />
      </svg>
    );
  if (status === "lookalike")
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="6" fill="none" stroke="var(--ring)" strokeWidth="2" />
        <line x1="8" y1="4.6" x2="8" y2="8.8" stroke="var(--ring)" strokeWidth="2" strokeLinecap="round" />
        <circle cx="8" cy="11.3" r="1.1" fill="var(--ring)" />
      </svg>
    );
  if (status === "checking")
    return (
      <svg {...common}>
        <circle cx="8" cy="8" r="6" fill="none" stroke="var(--bd)" strokeWidth="2.5" />
        <circle
          cx="8"
          cy="8"
          r="6"
          transform="rotate(-90 8 8)"
          fill="none"
          stroke="var(--ring)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={`9.4 ${C}`}
        />
      </svg>
    );
  // no buyers, not available, not checked: the empty ring
  return (
    <svg {...common}>
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--ring)" strokeWidth="2.5" />
    </svg>
  );
}

/** A status pill: tone colours, its icon and its words ("91% · Price slips"). */
export function SeaPill({ facts, className = "" }: { facts: PillFacts; className?: string }) {
  return (
    <span className={`sg-pill ${className}`} data-tone={SEA_TONE[facts.status]} data-status={facts.status}>
      <PillIcon facts={facts} />
      <span>{pillText(facts)}</span>
    </span>
  );
}

// ---------------------------------------------------------------- gauge

const R = 23;
const CIRC = 2 * Math.PI * R; // 144.5
const TRACK = CIRC * 0.75; // 108.4: an open arc of 270 degrees

/**
 * The open-arc gauge from the app's summary card: track 108.4 of 144.5, rotated 135 degrees, filled to the % real.
 * The whole number sits inside; an unknown value draws the track only, with a dash.
 */
export function ArcGauge({
  pct,
  about = false,
  size = 56,
  stroke = 5,
  className = "",
}: {
  pct: number | null;
  about?: boolean;
  size?: number;
  stroke?: number;
  className?: string;
}) {
  const w = (stroke * 56) / size;
  const v = pct === null ? 0 : Math.max(0, Math.min(100, pct));
  return (
    <span className={`sg-gauge ${className}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden="true">
        <circle
          cx="28"
          cy="28"
          r={R}
          transform="rotate(135 28 28)"
          fill="none"
          stroke="var(--g-track)"
          strokeWidth={w}
          strokeLinecap="round"
          strokeDasharray={`${TRACK.toFixed(1)} ${CIRC.toFixed(1)}`}
        />
        {pct === null || v === 0 ? null : (
          <circle
            cx="28"
            cy="28"
            r={R}
            transform="rotate(135 28 28)"
            fill="none"
            stroke="var(--g-value)"
            strokeWidth={w}
            strokeLinecap="round"
            strokeDasharray={`${((TRACK * v) / 100).toFixed(2)} ${CIRC.toFixed(1)}`}
          />
        )}
      </svg>
      <span className="sg-gauge-n" aria-hidden="true">
        {pct === null ? "–" : `${about ? "≈" : ""}${wholePct(v)}`}
      </span>
    </span>
  );
}

/** "81% real", "≈100% real" or "Not available". */
export const pctRealWords = (pct: number | null, about = false) =>
  pct === null ? NOT_AVAILABLE : `${about ? "≈" : ""}${wholePct(pct)}% real`;

// ---------------------------------------------------------------- logos

/** A token logo from its public image URL, or its first letter when there is none (or it fails to load). */
export function Logo({
  token,
  size = 28,
  className = "",
}: {
  token: Pick<TokenRef, "logoUrl" | "symbol"> | null;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (!token?.logoUrl || failed) {
    return (
      <span
        aria-hidden="true"
        className={`sg-logo sg-logo-letter ${className}`}
        style={{ ...style, fontSize: Math.round(size * 0.42) }}
      >
        {token?.symbol.trim().charAt(0).toUpperCase() || ""}
      </span>
    );
  }
  return (
    <img
      src={token.logoUrl}
      alt=""
      width={size}
      height={size}
      style={style}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`sg-logo ${className}`}
    />
  );
}

/** The Lowtide lockup in Sea glass colours: the ring, the water and the wordmark (ink in light, near-white in dark). */
const WORD_PATHS: [number, string][] = [
  [0, "M0 -144V-34A34 34 0 0 0 34 0H41V-19H34A15 15 0 0 1 19 -34V-144Z"],
  [51, "M0 -50a52 52 0 1 0 104 0a52 52 0 1 0 -104 0ZM17 -50a35 35 0 1 1 70 0a35 35 0 1 1 -70 0Z"],
  [163, "M0 -100H18.2L49.2 0H31Z"],
  [163, "M62 -100H80.2L49.2 0H31Z"],
  [163, "M62 -100H80.2L111.2 0H93Z"],
  [163, "M124 -100H142.2L111.2 0H93Z"],
  [332.2, "M0 -130V-34A34 34 0 0 0 34 0H41V-19H34A15 15 0 0 1 19 -34V-130Z"],
  [332.2, "M-19 -100H43V-81H-19Z"],
  [392.2, "M0 -100H19V0H0Z"],
  [392.2, "M-2 -131a11.5 11.5 0 1 0 23 0a11.5 11.5 0 1 0 -23 0Z"],
  [435.2, "M0 -50a52 52 0 1 0 104 0a52 52 0 1 0 -104 0ZM17 -50a35 35 0 1 1 70 0a35 35 0 1 1 -70 0Z"],
  [435.2, "M85 -144H104V0H85Z"],
  [
    560.2,
    "M96.44 -23A52 52 0 1 1 103.12 -40.5H18.31A35 35 0 0 0 74.27 -23ZM18.31 -59.5H85.69A35 35 0 0 0 18.31 -59.5Z",
  ],
];

export function SeaMark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className={className}>
      <path
        fill="var(--t1)"
        fillRule="evenodd"
        d="M42 256a214 214 0 1 0 428 0a214 214 0 1 0 -428 0ZM82 256a174 174 0 1 1 348 0a174 174 0 1 1 -348 0Z"
      />
      <path fill="var(--water)" d="M96.31 330H415.69A176 176 0 0 1 96.31 330Z" />
    </svg>
  );
}

/**
 * The lockup. With `intro` (the nav's, once per page: the clip id is fixed) it plays the Vessel logo intro, as built
 * for the logo: the water drains from the on-screen line to the real line and settles, then the wordmark resolves.
 * The keyframes are in sea.css, armed by html.lt-motion; the last frame is the static lockup. The water is then a
 * rectangle cut by the inner circle, which draws the same shape as the static path.
 */
export function SeaLockup({
  width = 112,
  title = "Lowtide",
  intro = false,
}: {
  width?: number;
  title?: string;
  intro?: boolean;
}) {
  return (
    <svg
      className={intro ? "sg-lockup sg-lv" : "sg-lockup"}
      viewBox="0 0 561 160"
      width={width}
      height={(width * 160) / 561}
      role="img"
      aria-label={title}
      focusable="false"
    >
      {intro ? (
        <defs>
          <clipPath id="sg-lv-c">
            <circle cx="256" cy="256" r="176" />
          </clipPath>
        </defs>
      ) : null}
      <g transform="translate(0 16) scale(0.25)">
        <g className="lv-mark">
          <g className="lv-appear">
            <path
              fill="var(--t1)"
              fillRule="evenodd"
              d="M42 256a214 214 0 1 0 428 0a214 214 0 1 0 -428 0ZM82 256a174 174 0 1 1 348 0a174 174 0 1 1 -348 0Z"
            />
            {intro ? (
              <g clipPath="url(#sg-lv-c)">
                <rect className="lv-level" x="0" y="330" width="512" height="200" fill="var(--water)" />
              </g>
            ) : (
              <path fill="var(--water)" d="M96.31 330H415.69A176 176 0 0 1 96.31 330Z" />
            )}
          </g>
        </g>
      </g>
      <g transform="translate(158 110) scale(0.6)" fill="var(--t1)">
        <g className="lv-word">
          {WORD_PATHS.map(([x, d], i) => (
            <path key={i} transform={`translate(${x} 0)`} fillRule="evenodd" d={d} />
          ))}
        </g>
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- icons

export function ArrowIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 8h10M9 4l4 4-4 4" />
    </svg>
  );
}

export function CheckIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="sg-check"
    >
      <path d="M3.5 8.3l2.8 2.8 6.2-6.4" />
    </svg>
  );
}

/**
 * Three-part bar: if sold now, price slips, no buyers (flex weights). Hidden from screen readers: the words carry it.
 * While the hero peek drains (`drain`, 0 to 1), the If sold now part starts over the whole bar and shrinks back to its
 * size (a scale from the left, so only transform moves), which uncovers the losses growing from the right end.
 */
export function GapBar({
  weights,
  className = "",
  drain,
}: {
  weights: { kept: number; slips: number; noBuyers: number } | null;
  className?: string;
  drain?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [cover, setCover] = useState<number | null>(null);
  const draining = drain !== undefined;
  useLayoutEffect(() => {
    if (!draining) return;
    const bar = ref.current;
    const kept = bar?.querySelector<HTMLElement>(".sg-bar-k");
    if (bar && kept && kept.offsetWidth > 0) setCover(bar.clientWidth / kept.offsetWidth);
  }, [draining]);
  if (!weights) return <span className={`sg-bar sg-bar-empty ${className}`} aria-hidden="true" />;
  const k = draining && cover !== null ? 1 + (cover - 1) * (1 - drain) : null;
  return (
    <span className={`sg-bar ${className}`} aria-hidden="true" ref={ref}>
      {weights.kept > 0 ? (
        <i
          className="sg-bar-k"
          style={
            k === null
              ? { flexGrow: weights.kept }
              : {
                  flexGrow: weights.kept,
                  transform: `scaleX(${k})`,
                  transformOrigin: "0 50%",
                  position: "relative",
                  zIndex: 1,
                }
          }
        />
      ) : null}
      {weights.slips > 0 ? <i className="sg-bar-s" style={{ flexGrow: weights.slips }} /> : null}
      {weights.noBuyers > 0 ? <i className="sg-bar-n" style={{ flexGrow: weights.noBuyers }} /> : null}
    </span>
  );
}
