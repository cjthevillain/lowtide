/**
 * "What you keep as you sell more": the exit-door curve from the snapshot's sampled quotes. x = sale size (on-screen
 * USD), y = share of the screen price that comes back. The shaded area is the exit door (sizes that keep about 95%).
 *
 * Scrubbing (touch drag, mouse move, or arrow keys on the focused chart) snaps to the measured points only; nothing
 * between two quotes is shown as a number. The line between points is drawn smooth for reading, nothing more. A failed
 * quote is a gap in the line, never a drop to 0. Screen readers get every point in a table.
 */
import { useRef, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { CurvePoint, ExitDoor } from "@/contracts/client";
import { formatUsdWhole } from "@/lib/format";
import { chartSvgBox, useMeasure } from "../ui/useMeasure";

const H = 196;
const TOP = 16;
const BOTTOM = 160;
const PAD_L = 24;
/** The least room right of the grid (the % labels sit there); wider labels ("102.5%") get more, see axisPadRight. */
const PAD_R = 40;
/** The same room in the wide card (the token page from 1024 to 1279 px): a 48 px gutter for the % labels. */
const PAD_R_WIDE = 48;
const AXIS_GAP_WIDE = 12;
/** Between the grid's right end and its % labels. */
const AXIS_GAP = 6;
/** Between two x-axis labels. */
const X_LABEL_GAP = 8;
const Y_LABEL_SIZE = 12;
const X_LABEL_SIZE = 13;

/**
 * About how wide a label draws in Geist (tabular figures: every digit the same width), in px. A little generous (by a
 * few px on "102.5%"), so a label is never placed where it would run past the edge of the chart.
 */
export function labelWidth(text: string, size: number): number {
  let em = 0;
  for (const ch of text) em += ch === "." || ch === "," ? 0.26 : ch === "%" ? 0.86 : ch === "$" ? 0.66 : 0.62;
  return em * size;
}

/** An axis label for a share: "100%", "97.5%". */
export const axisPct = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)}%`;

/**
 * Room right of the grid for the % labels: the gap and the widest label, never less than `least` (40 px; 48 in the
 * wide card, whose labels sit 12 px from the grid).
 */
export function axisPadRight(labels: string[], least = PAD_R, gap = AXIS_GAP): number {
  const widest = Math.max(0, ...labels.map((l) => labelWidth(l, Y_LABEL_SIZE)));
  return Math.max(least, Math.ceil(gap + widest + 1));
}

/**
 * The x-axis labels that fit: "$0" at the start, the whole bag at the end (centred under the last point, moved in so
 * it stays inside the chart) and the round sizes between, each only where it touches neither its neighbours nor the
 * two ends. Positions are the label centres.
 */
export function xAxisLabels(
  ticks: { v: number; at: number }[],
  end: { v: number; at: number },
  width: number,
  padL = PAD_L,
): { ticks: { v: number; at: number }[]; endAt: number } {
  const half = (v: number) => labelWidth(formatUsdWhole(v), X_LABEL_SIZE) / 2;
  const endAt = Math.min(end.at, width - 2 - half(end.v));
  const kept: { v: number; at: number }[] = [];
  let leftEdge = padL + labelWidth(formatUsdWhole(0), X_LABEL_SIZE) + X_LABEL_GAP;
  for (const t of ticks) {
    const h = half(t.v);
    if (t.at - h < leftEdge || t.at + h + X_LABEL_GAP > endAt - half(end.v)) continue;
    kept.push(t);
    leftEdge = t.at + h + X_LABEL_GAP;
  }
  return { ticks: kept, endAt };
}

/** One decimal, rounded down, so a share is never overstated ("keep 96.1%"). */
export const keepPct = (p: number) =>
  `${(Math.floor(p * 10) / 10).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

/** What one point says in words: "Sell $725, keep 96.1%". */
export function pointWords(p: CurvePoint): { size: string; result: string } {
  const size = formatUsdWhole(p.sizeUsd);
  if (p.outcome === "no_route") return { size, result: "no buyers" };
  if (p.outcome === "error" || p.pctReceived === null) return { size, result: "not available" };
  return { size, result: `keep ${keepPct(p.pctReceived)}` };
}

/** Five grid lines with a round step. The top is 100% unless a quote beat the screen price (then above). */
function yRange(points: CurvePoint[]): { lo: number; hi: number; step: number } {
  const vals = points.map((p) => p.pctReceived).filter((v): v is number => v !== null);
  const min = vals.length ? Math.min(...vals) : 0;
  const max = vals.length ? Math.max(...vals) : 100;
  for (const step of [0.5, 1, 2, 2.5, 5, 10, 20, 25]) {
    const hi = Math.max(100, Math.ceil(max / step) * step);
    if (hi - 4 * step <= min) return { lo: hi - 4 * step, hi, step };
  }
  const hi = Math.max(100, Math.ceil(max / 25) * 25);
  return { lo: hi - 100, hi, step: 25 };
}

/** Two or three round sizes between $0 and the whole bag (the end is labelled on its own). */
function xTicks(max: number): number[] {
  if (!(max > 0)) return [];
  const raw = max / 3;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a));
  const out: number[] = [];
  for (let v = step; v < max * 0.86; v += step) out.push(v);
  return out;
}

/** Smooth path through points (monotone cubic, so it never overshoots between two quotes). */
function smooth(pts: [number, number][]): string {
  if (pts.length < 2) return pts.length ? `M${pts[0]![0]} ${pts[0]![1]}` : "";
  const n = pts.length;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1]![0] - pts[i]![0]);
    m.push((pts[i + 1]![1] - pts[i]![1]) / (dx[i] || 1));
  }
  const t: number[] = [m[0]!];
  for (let i = 1; i < n - 1; i++)
    t.push(
      m[i - 1]! * m[i]! <= 0
        ? 0
        : (3 * (dx[i - 1]! + dx[i]!)) / ((2 * dx[i]! + dx[i - 1]!) / m[i - 1]! + (dx[i]! + 2 * dx[i - 1]!) / m[i]!),
    );
  t.push(m[n - 2]!);
  let d = `M${pts[0]![0].toFixed(1)} ${pts[0]![1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    const h = dx[i]! / 3;
    d += ` C${(x0 + h).toFixed(1)} ${(y0 + h * t[i]!).toFixed(1)} ${(x1 - h).toFixed(1)} ${(y1 - h * t[i + 1]!).toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}

export function ExitDoorChart({
  points,
  door,
  selected,
  onSelect,
  onPreview,
  symbol,
  card = "bg-surface-1",
  footer,
  wide = false,
}: {
  points: CurvePoint[];
  door: ExitDoor;
  /** Index of the point the hero shows (the knob sits there). */
  selected: number;
  /** Commit a point (tap, drag end, click, arrow keys). */
  onSelect: (i: number) => void;
  /** Show a point while the finger drags or the mouse hovers; null when it leaves. */
  onPreview: (i: number | null) => void;
  symbol: string;
  /** Card background class. */
  card?: string;
  /** Shown under the chart, inside the card (the route for the size the hero shows). */
  footer?: ReactNode;
  /**
   * The card of the one-column token page (1024 to 1279 px): padded 24 px all round, the plot from the card's padding,
   * a 48 px gutter on its right for the % labels, nothing drawn past the padding.
   */
  wide?: boolean;
}) {
  const [ref, width] = useMeasure<HTMLDivElement>(358);
  const dragging = useRef(false);
  // The engine sends sizes in order; keep that order.
  const sorted = points;
  const maxX = Math.max(...sorted.map((p) => p.sizeUsd), 0);
  const { lo, hi, step } = yRange(sorted);
  const yLabels = [0, 1, 2, 3, 4].map((k) => hi - k * step);
  const padL = wide ? 0 : PAD_L;
  const axisGap = wide ? AXIS_GAP_WIDE : AXIS_GAP;
  const right = width - axisPadRight(yLabels.map(axisPct), wide ? PAD_R_WIDE : PAD_R, axisGap);
  const x = (v: number) => padL + (maxX > 0 ? (v / maxX) * (right - padL) : 0);
  const y = (v: number) => BOTTOM - ((Math.min(v, hi) - lo) / (hi - lo || 1)) * (BOTTOM - TOP);

  // Segments between failed quotes.
  const segments: [number, number][][] = [];
  let cur: [number, number][] = [];
  for (const p of sorted) {
    if (p.pctReceived === null) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else cur.push([x(p.sizeUsd), y(p.pctReceived)]);
  }
  if (cur.length) segments.push(cur);

  const doorX =
    door.kind === "whole_bag" ? right : door.kind === "part_of_bag" && door.measured ? x(door.measured.usd) : null;
  const doorText =
    door.kind === "whole_bag"
      ? "The whole bag"
      : door.kind === "part_of_bag" && door.measured
        ? `Up to about ${formatUsdWhole(door.measured.usd)}`
        : door.kind === "part_of_bag"
          ? "Part of the bag"
          : door.kind === "none"
            ? "None at these sizes"
            : null;
  const sel = sorted[selected];
  const selWords = sel ? pointWords(sel) : null;
  const xAxis = xAxisLabels(
    xTicks(maxX).map((v) => ({ v, at: x(v) })),
    { v: maxX, at: right },
    width,
    padL,
  );

  const nearest = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    // From screen px to the drawing's units (the same unless the width is a frame behind a resize).
    const px = ((clientX - r.left) * width) / (r.width || width);
    let best = 0;
    let bestD = Infinity;
    sorted.forEach((p, i) => {
      const d = Math.abs(x(p.sizeUsd) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };
  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onPreview(nearest(e.clientX, e.currentTarget));
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    // A finger scrubs only while it drags (so the page still scrolls); a mouse previews on hover.
    if (!dragging.current && e.pointerType !== "mouse") return;
    onPreview(nearest(e.clientX, e.currentTarget));
  };
  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    if (!dragging.current) return;
    dragging.current = false;
    onSelect(nearest(e.clientX, e.currentTarget));
    onPreview(null);
  };
  const onPointerEnd = () => {
    dragging.current = false;
    onPreview(null);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const last = sorted.length - 1;
    const next =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? Math.min(last, selected + 1)
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? Math.max(0, selected - 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    onSelect(next);
  };

  // Tooltip: centred over the knob, kept inside the card.
  const tipW = selWords ? 52 + (selWords.size.length + selWords.result.length) * 7.4 : 0;
  const tipX = sel ? Math.max(0, Math.min(width - tipW, x(sel.sizeUsd) - tipW / 2)) : 0;
  const labelY = BOTTOM - 34;

  return (
    <div
      className={`flex min-w-0 flex-col rounded-card ${wide ? "gap-4 p-6" : "gap-2 py-4"} ${card}`}
      data-testid="exit-chart"
    >
      <h2 className={`text-callout font-medium text-fg-1 ${wide ? "" : "px-6"}`} id="exit-chart-h">
        What you keep as you sell more
      </h2>
      <div
        ref={ref}
        className={`relative min-w-0 rounded-tile focus-visible:outline-offset-0 ${wide ? "" : "mx-2"}`}
        role="slider"
        tabIndex={0}
        aria-labelledby="exit-chart-h"
        aria-valuemin={0}
        aria-valuemax={sorted.length - 1}
        aria-valuenow={selected}
        aria-valuetext={selWords ? `Sell ${selWords.size} of your ${symbol}: ${selWords.result}` : undefined}
        onKeyDown={onKey}
      >
        <svg
          {...chartSvgBox(width, H)}
          className="lt-scrub block"
          aria-hidden
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerEnd}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse" && !dragging.current) onPreview(null);
          }}
        >
          <defs>
            <linearGradient id="door-shade" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.16" />
              <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0.04" />
            </linearGradient>
          </defs>
          {yLabels.map((v, k) => (
            <g key={k}>
              <line x1={padL} x2={right} y1={y(v)} y2={y(v)} stroke="var(--color-hairline)" />
              <text x={right + axisGap} y={y(v) + 4} fontSize={Y_LABEL_SIZE} fill="var(--color-fg-3)">
                {axisPct(v)}
              </text>
            </g>
          ))}
          {doorX !== null ? (
            <>
              <rect x={padL} y={TOP} width={Math.max(0, doorX - padL)} height={BOTTOM - TOP} fill="url(#door-shade)" />
              {door.kind === "part_of_bag" ? (
                <line x1={doorX} x2={doorX} y1={TOP} y2={BOTTOM} stroke="var(--color-accent-line)" />
              ) : null}
            </>
          ) : null}
          {doorText ? (
            <text x={padL + 10} y={labelY} fontSize={13}>
              <tspan fill="var(--color-accent)" fontWeight={600}>
                Exit door
              </tspan>
              <tspan x={padL + 10} dy={18} fill="var(--color-fg-2)">
                {doorText}
              </tspan>
            </text>
          ) : null}
          {segments.map((s, i) => (
            <g key={i}>
              <path
                d={smooth(s)}
                fill="none"
                stroke="var(--color-accent-glow)"
                strokeWidth={9}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={smooth(s)}
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          ))}
          {sorted.map((p, i) =>
            p.outcome === "error" ? (
              <circle
                key={i}
                cx={x(p.sizeUsd)}
                cy={BOTTOM}
                r={3}
                fill="none"
                stroke="var(--color-fg-3)"
                strokeDasharray="2 2"
              />
            ) : null,
          )}
          <text x={padL} y={H - 8} fontSize={X_LABEL_SIZE} fill="var(--color-fg-3)">
            {formatUsdWhole(0)}
          </text>
          {xAxis.ticks.map((t) => (
            <text key={t.v} x={t.at} y={H - 8} fontSize={X_LABEL_SIZE} textAnchor="middle" fill="var(--color-fg-3)">
              {formatUsdWhole(t.v)}
            </text>
          ))}
          <text x={xAxis.endAt} y={H - 8} fontSize={X_LABEL_SIZE} textAnchor="middle" fill="var(--color-fg-3)">
            {formatUsdWhole(maxX)}
          </text>
          {sel ? (
            <g>
              {selected !== sorted.length - 1 ? (
                <line x1={x(sel.sizeUsd)} x2={x(sel.sizeUsd)} y1={TOP} y2={BOTTOM} stroke="var(--color-scrub)" />
              ) : null}
              <circle
                cx={x(sel.sizeUsd)}
                cy={sel.pctReceived === null ? BOTTOM : y(sel.pctReceived)}
                r={selected === sorted.length - 1 ? 5 : 7}
                fill="var(--color-fg-1)"
                stroke="var(--color-accent)"
                strokeWidth={selected === sorted.length - 1 ? 0 : 3}
                style={{ filter: "var(--lt-dot-glow)" }}
              />
            </g>
          ) : null}
        </svg>
        {sel && selWords && selected !== sorted.length - 1 ? (
          <span
            aria-hidden
            className="pointer-events-none absolute top-2 inline-flex h-7 items-center whitespace-nowrap rounded-pill bg-fg-1 px-3 text-footnote font-semibold text-on-light"
            style={{ left: tipX }}
          >
            Sell {selWords.size} → {selWords.result}
          </span>
        ) : null}
      </div>
      {footer}
      {/* sr-only on the table itself does not clip its cells (tables ignore overflow), so they widened the page. */}
      <div className="sr-only">
        <table>
          <caption>Sell quotes for your {symbol}, by sale size</caption>
          <thead>
            <tr>
              <th scope="col">Sale size</th>
              <th scope="col">Share of the bag</th>
              <th scope="col">What comes back</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((p, i) => (
              <tr key={i}>
                <td>{formatUsdWhole(p.sizeUsd)}</td>
                <td>{Math.round(p.pctOfBag)}%</td>
                <td>{pointWords(p).result}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
