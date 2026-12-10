/**
 * The % real gauge as the logo's Vessel: a ring, and the water inside it at the % real: one solid line in the accent
 * for the surface over a flat body of the same colour at WATER_OPACITY, so the level reads at a glance (no gradient, no
 * blur: the body is the data, not a glow). The level is linear in height
 * (75% sits at three quarters), and the surface is a sine with two waves across. At rest the wave is small (0.6 units)
 * and still; the wallet summary moves it while the tide goes out or quotes come in, by passing `amp` and `phase`.
 * The number sits on top, in tabular figures. Never a currency symbol. The surface line breaks around the number's
 * glyphs (CLEAR_PX clear of each), so a level near the middle never reads as a strike-through.
 *
 * Also here: the 16 px Vessel of the progress label, the water wash that holds a value's place while its quote is on
 * its way, and the Checking chip.
 */
import { useId } from "react";
import { pctRealWhole } from "@/lib/format";
import { Pill } from "./primitives";

/** The water body's strength under the surface line, the same in light and dark (the number on it stays over 13:1). */
export const WATER_OPACITY = 0.12;

/** The gap between the number's glyphs and the surface line's edge, in px. */
export const CLEAR_PX = 3;

/** The surface line's width, in px at any size. */
export const LINE_PX = 2;

/** The wave at rest, in viewBox units. */
export const REST_AMP = 0.6;

/** Ring stroke, ring radius and the water's clip radius for a Vessel drawn at `size` px (viewBox 64). */
export function vesselGeometry(size: number): { stroke: number; r: number; rIn: number } {
  const stroke = size >= 90 ? 4 : 5;
  const r = 32 - stroke / 2;
  return { stroke, r, rIn: r - stroke / 2 - 3 };
}

/** Where the surface sits for a % (clamped to 0 to 100): at 100 it is 3 units under the top, so the line still shows. */
export function levelY(pct: number, rIn: number): number {
  const p = Math.max(0, Math.min(100, pct));
  return 32 + rIn - (p / 100) * (2 * rIn - 3);
}

/**
 * Whether a Vessel at this level has water to draw. At a shown 0 (under 1%, and below) there is none: the surface line would sit on the
 * bottom of the clip as a short crescent that reads as a little water left. The ring and the "0" say it.
 */
export function hasWater(pct: number | null): pct is number {
  // Under 1% the label reads "0" (it rounds down), so the Vessel matches it: the ring alone.
  return pct !== null && pctRealWhole(pct) > 0;
}

const f = (n: number) => (Math.round(n * 100) / 100).toString();

/**
 * The water's surface line and its body (the line closed down to the bottom) for a level, wave height and phase:
 * y(x) = level + amp · sin(2π · 2 · (x − left) / width + phase), in 1-unit steps across the clip.
 */
export function surfacePaths(pct: number, amp: number, phase: number, rIn: number): { line: string; body: string } {
  const y0 = levelY(pct, rIn);
  const left = 32 - rIn;
  const width = 2 * rIn;
  const from = Math.floor(left) - 1;
  const to = Math.ceil(32 + rIn) + 1;
  let line = "";
  for (let x = from; x <= to; x++) {
    const y = y0 + amp * Math.sin((4 * Math.PI * (x - left)) / width + phase);
    line += `${line ? "L" : "M"}${x} ${f(y)}`;
  }
  return { line, body: `${line}L${to} 64L${from} 64Z` };
}

export function Vessel({
  size,
  level,
  text,
  label,
  amp = REST_AMP,
  phase = 0,
  numberClass = "text-body font-semibold",
  className = "",
}: {
  size: number;
  /** The water's level, 0 to 100; null ("not available") and 0 draw the empty ring. */
  level: number | null;
  /** The number inside: "75", "≈100", "–". */
  text: string;
  /** Accessible name ("75% real"). Without one the Vessel is decoration (words next to it say the same). */
  label?: string;
  amp?: number;
  phase?: number;
  numberClass?: string;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clip = `lt-vessel-${id}`;
  const mask = `lt-vessel-mask-${id}`;
  const num = `lt-vessel-num-${id}`;
  const g = vesselGeometry(size);
  const water = hasWater(level) ? surfacePaths(level, amp, phase, g.rIn) : null;
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`relative inline-flex shrink-0 ${className}`}
      style={{ width: size, height: size }}
      data-testid="vessel"
    >
      <svg width={size} height={size} viewBox="0 0 64 64" className="absolute inset-0" aria-hidden>
        <defs>
          <clipPath id={clip}>
            <circle cx="32" cy="32" r={g.rIn} />
          </clipPath>
          {/* The number itself (drawn once, below), scaled back into this viewBox and stroked, so the surface line
              stops CLEAR_PX short of every glyph. */}
          <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64" data-testid="vessel-line-mask">
            <rect width="64" height="64" fill="white" />
            <use
              href={`#${num}`}
              transform={`scale(${f(64 / size)})`}
              fill="black"
              stroke="black"
              strokeWidth={2 * CLEAR_PX + LINE_PX}
              strokeLinejoin="round"
            />
          </mask>
        </defs>
        <circle cx="32" cy="32" r={g.r} fill="none" stroke="var(--color-surface-3)" strokeWidth={g.stroke} />
        {water ? (
          <g clipPath={`url(#${clip})`}>
            <path d={water.body} fill="var(--color-accent)" fillOpacity={WATER_OPACITY} />
            <path
              d={water.line}
              mask={`url(#${mask})`}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth={(LINE_PX * 64) / size}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        ) : null}
      </svg>
      {/* The number, centred in px, in tabular figures. Its colour comes from the svg, so the mask's copy can be black. */}
      <span aria-hidden className="absolute inset-0 text-fg-1" data-count>
        <svg width={size} height={size} fill="currentColor" className="block overflow-visible">
          <text
            id={num}
            x={size / 2}
            y={size / 2}
            textAnchor="middle"
            dominantBaseline="central"
            className={`tnum ${numberClass}`}
          >
            {text}
          </text>
        </svg>
      </span>
    </span>
  );
}

// One wave (10 units) at y 9.5, drawn two waves long so moving it one wave to the side loops without a seam.
const MINI_LINE = (() => {
  let d = "";
  for (let x = -7; x <= 13; x += 0.5)
    d += `${d ? "L" : "M"}${x} ${f(9.5 + 1.2 * Math.sin(((x - 3) / 10) * 2 * Math.PI))}`;
  return d;
})();

/** The 16 px Vessel beside "Checking sell quotes": its water moves one wave every 1.1 s (still under reduced motion). */
export function MiniVessel({ className = "" }: { className?: string }) {
  const clip = `lt-mini-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className={`shrink-0 ${className}`}>
      <defs>
        <clipPath id={clip}>
          <circle cx="8" cy="8" r="5" />
        </clipPath>
      </defs>
      <circle cx="8" cy="8" r="6.75" fill="none" stroke="var(--color-surface-3)" strokeWidth="1.5" />
      <g clipPath={`url(#${clip})`}>
        <g className="lt-mini-wave">
          <path d={`${MINI_LINE}L13 16L-7 16Z`} fill="var(--color-accent)" fillOpacity={WATER_OPACITY} />
          <path d={MINI_LINE} fill="none" stroke="var(--color-accent)" strokeWidth="1.25" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

/** The water wash: holds a value's place while its quote is on its way (a still track under reduced motion). */
export function Wash({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`lt-wash block rounded-pill ${className}`} />;
}

/** "Checking": the Holdings table's own pill (24 high, with its dot) while a row's quote is on its way. */
export function CheckingChip() {
  return <Pill tone="neutral">Checking</Pill>;
}
