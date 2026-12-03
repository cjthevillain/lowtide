/**
 * The % real gauge: an arc that fills to the value, with the number inside. Never a currency symbol. The arc is the
 * system sheet's path (r 26 in a 64 box); the fill animates once and the number counts up with it. With a `countKey`
 * (see useCountUp), a gauge shown again (a resize that swaps the layout, the way back to a page) does not fill again.
 */
import { useEffect, useState } from "react";
import { pctRealWhole } from "@/lib/format";
import { restedAt, useCountUp, useReducedMotion } from "./motion";

const ARC = "M9.5 45A26 26 0 1 1 54.5 45";

export function Gauge({
  value,
  priceLag = false,
  size = 64,
  stroke = 5,
  numberClass = "text-body font-semibold",
  label,
  countKey,
}: {
  /** 0 to 100 (the contract's capped % real). Null draws an empty track. */
  value: number | null;
  priceLag?: boolean;
  size?: number;
  stroke?: number;
  numberClass?: string;
  /** Accessible name, e.g. "85% real". */
  label: string;
  /** Names this gauge's number for this tab ("wallet:<address>:pct"). */
  countKey?: string;
}) {
  const reduce = useReducedMotion();
  const target = value === null ? 0 : Math.max(0, Math.min(100, value));
  // A gauge this tab already filled starts filled; the first one draws the empty arc first.
  const [armed, setArmed] = useState(() => restedAt(countKey) !== undefined);
  useEffect(() => {
    // Draw the empty arc first, then let the transition fill it.
    const id = requestAnimationFrame(() => setArmed(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const shown = useCountUp(value === null ? 0 : pctRealWhole(target), 1100, countKey);
  const fill = armed || reduce ? target : 0;
  return (
    <span role="img" aria-label={label} className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 64 64" className="absolute inset-0" aria-hidden>
        <path d={ARC} fill="none" stroke="var(--color-surface-3)" strokeWidth={stroke} strokeLinecap="round" />
        {value !== null && value > 0 ? (
          <path
            d={ARC}
            pathLength={100}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth={stroke}
            strokeLinecap="round"
            // The gap is longer than the arc, so a value near 0 draws one dot at the start and none at the end.
            strokeDasharray="100 101"
            strokeDashoffset={100 - fill}
            className="lt-gauge-fill"
          />
        ) : null}
      </svg>
      <span aria-hidden className={`relative text-fg-1 ${numberClass}`}>
        {value === null ? "–" : priceLag ? "≈100" : Math.round(shown)}
      </span>
    </span>
  );
}
