/**
 * "On screen vs if sold now": the checks of this wallet run in this tab, oldest first. Real points only. There is no
 * stored history, so it starts with the first check ("History starts today · 1 check") and never invents earlier ones.
 * The live example basket gets a point per check like any wallet; only a recorded example says it has a single check.
 *
 * Since 4 Dec it is the History option of "Where the gap comes from" (GapCard): from 1280 px the latest values with one
 * check and the line chart with two or more; from 1024 to 1279 px the strip (one check: its values in a row; two or
 * more: the latest values, the change since the first check and a spark of the last 20 checks); on phones the latest
 * values.
 */
import { formatClockUtc, formatUsdWhole } from "@/lib/format";
import { SPARK_MAX_CHECKS, changeSince, pathOf, sparkCaption, sparkOf, stripSub, type ChangeLine } from "../data/history";
import type { HistoryPoint } from "../data/session";
import { chartSvgBox, useMeasure } from "../ui/useMeasure";

const H = 176;
const BASE = 150;
const TOP = 28;

export const historySub = (n: number, recorded: boolean) => (recorded ? "A recorded example has a single check" : `History starts today · ${n} ${n === 1 ? "check" : "checks"}`);

export function HistoryBody({ points, recorded, layout }: { points: HistoryPoint[]; recorded: boolean; layout: "wide" | "strip" | "phone" }) {
  const n = points.length;
  const sub = historySub(n, recorded);
  const last = points[n - 1] ?? null;
  const heading = (
    <div className="flex flex-col gap-1">
      <h3 className="text-callout font-medium text-fg-1">On screen vs if sold now</h3>
      <p className="text-footnote text-fg-3">{sub}</p>
    </div>
  );
  // Only the latest check is on screen as numbers, so with more than one the rest are in a table for screen readers.
  const table = n > 1 ? <ChecksTable points={points} /> : null;

  if (layout === "strip" && n > 1) return <StripMany points={points} />;
  if (layout === "strip") {
    return (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-4" data-testid="history-strip">
        <div className="w-[220px] shrink-0">{heading}</div>
        {last ? (
          <>
            <Values point={last} className="flex min-w-0 flex-1 items-center gap-7 border-l border-hairline pl-6" />
            <p className="shrink-0 text-footnote text-fg-3">{formatClockUtc(last.at)} UTC</p>
          </>
        ) : null}
        {table}
      </div>
    );
  }

  if (layout === "wide" && n > 1) return <ChartBody points={points} heading={heading} />;

  return (
    <div className="flex min-w-0 flex-col items-start gap-5 pt-4" data-testid="history-card">
      {heading}
      {last ? (
        <>
          <Values point={last} className={layout === "phone" ? "flex flex-wrap gap-x-8 gap-y-4" : "flex flex-col gap-4"} />
          <p className="text-footnote text-fg-3">{formatClockUtc(last.at)} UTC</p>
        </>
      ) : null}
      {table}
    </div>
  );
}

const CHANGE_TONE: Record<ChangeLine["tone"], string> = { up: "text-up", down: "text-down", none: "text-fg-3" };

/** 1024 to 1279 px with two or more checks: title, divider, the latest values with their change, and the spark. */
function StripMany({ points }: { points: HistoryPoint[] }) {
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const shown = points.slice(-SPARK_MAX_CHECKS);
  const items: [string, string, string, number, ChangeLine][] = [
    ["On screen", "bg-fg-3", "text-fg-1", last.onScreenUsd, changeSince(last.onScreenUsd, first.onScreenUsd, first.at)],
    ["If sold now", "bg-accent", "text-accent", last.ifSoldNowUsd, changeSince(last.ifSoldNowUsd, first.ifSoldNowUsd, first.at)],
  ];
  return (
    <div className="flex min-h-24 items-center gap-6 pt-4" data-testid="history-strip" data-checks={points.length}>
      <div className="flex w-[196px] shrink-0 flex-col gap-1">
        <h3 className="text-callout font-medium text-fg-1">On screen vs if sold now</h3>
        <p className="text-footnote text-fg-3" data-testid="history-sub">
          {stripSub(points)}
        </p>
      </div>
      <span aria-hidden className="h-12 w-px shrink-0 bg-hairline" />
      <dl className="flex shrink-0 gap-6" data-testid="history-values">
        {items.map(([label, dot, tone, v, change]) => (
          <div key={label} className="flex w-[104px] flex-col gap-0.5">
            <dt className="flex items-center gap-2 text-footnote text-fg-2">
              <span aria-hidden className={`size-1.5 shrink-0 rounded-pill ${dot}`} />
              {label}
            </dt>
            <dd className={`text-[20px] font-semibold leading-6 ${tone}`}>{formatUsdWhole(v)}</dd>
            <dd className={`whitespace-nowrap text-[12px] leading-4 ${CHANGE_TONE[change.tone]}`} data-testid="history-change">
              {change.text}
            </dd>
          </div>
        ))}
      </dl>
      <div className="flex min-w-[120px] max-w-[240px] flex-1 flex-col gap-1" data-testid="history-spark">
        <Spark points={shown} />
        <p className="whitespace-nowrap text-[12px] leading-4 text-fg-3">{sparkCaption(shown)}</p>
      </div>
      <ChecksTable points={points} />
    </div>
  );
}

const SPARK_H = 40;

/** The two lines on one scale, the gap between them tinted; a dot at each check, a bigger one at the latest. */
function Spark({ points }: { points: HistoryPoint[] }) {
  const [ref, width] = useMeasure<HTMLDivElement>(160);
  const { onScreen, ifSoldNow, band } = sparkOf(points, width, SPARK_H);
  const lastI = points.length - 1;
  return (
    <div ref={ref} className="min-w-0">
      <svg {...chartSvgBox(width, SPARK_H)} aria-hidden className="block">
        <path d={band} fill="var(--color-down)" fillOpacity={0.12} />
        <path d={pathOf(onScreen)} pathLength={1} className="lt-draw" fill="none" stroke="var(--color-fg-3)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        <path d={pathOf(ifSoldNow)} pathLength={1} className="lt-draw" fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {onScreen.map(([cx, cy], i) => (
          <circle key={`s${i}`} cx={cx} cy={cy} r={i === lastI ? 3 : 2} fill="var(--color-fg-3)" />
        ))}
        {ifSoldNow.map(([cx, cy], i) => (
          <circle key={`n${i}`} cx={cx} cy={cy} r={i === lastI ? 3 : 2} fill="var(--color-accent)" />
        ))}
      </svg>
    </div>
  );
}

/** The latest check's two values, each under its dot and label (whole dollars, as on the chart). */
function Values({ point, className }: { point: HistoryPoint; className: string }) {
  const items: [string, string, string, number][] = [
    ["On screen", "bg-fg-3", "text-fg-1", point.onScreenUsd],
    ["If sold now", "bg-accent", "text-accent", point.ifSoldNowUsd],
  ];
  return (
    <dl className={className} data-testid="history-values">
      {items.map(([label, dot, tone, v]) => (
        <div key={label} className="flex flex-col gap-0.5">
          <dt className="flex items-center gap-2 text-footnote text-fg-2">
            <span aria-hidden className={`size-[7px] shrink-0 rounded-pill ${dot}`} />
            {label}
          </dt>
          <dd className={`text-[20px] font-semibold leading-6 ${tone}`}>{formatUsdWhole(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Two or more checks, from 1280 px: the two lines over time. */
function ChartBody({ points, heading }: { points: HistoryPoint[]; heading: React.ReactNode }) {
  const [ref, width] = useMeasure<HTMLDivElement>(432);
  return (
    <div className="flex min-w-0 flex-col gap-4 pt-4" data-testid="history-card">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        {heading}
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-footnote text-fg-2" aria-hidden>
          <li className="flex items-center gap-2">
            <span className="size-2 rounded-pill bg-fg-2" />
            On screen
          </li>
          <li className="flex items-center gap-2">
            <span className="size-2 rounded-pill bg-accent" />
            If sold now
          </li>
        </ul>
      </div>
      <div ref={ref} className="mt-auto min-w-0" data-testid="history-chart">
        <Chart points={points} width={width} />
      </div>
      <ChecksTable points={points} />
    </div>
  );
}

function ChecksTable({ points }: { points: HistoryPoint[] }) {
  return (
    // Clipped by a box: sr-only on a table does not clip its cells.
    <div className="sr-only">
      <table>
        <caption>Checks in this tab</caption>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">On screen</th>
            <th scope="col">If sold now</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.snapshotId}>
              <td>{formatClockUtc(p.at)} UTC</td>
              <td>{formatUsdWhole(p.onScreenUsd)}</td>
              <td>{formatUsdWhole(p.ifSoldNowUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Chart({ points, width }: { points: HistoryPoint[]; width: number }) {
  const left = 60;
  const right = width - 60;
  const vals = points.flatMap((p) => [p.onScreenUsd, p.ifSoldNowUsd]);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || Math.max(1, hi * 0.1);
  const y = (v: number) => BASE - 22 - ((v - lo) / span) * (BASE - 22 - TOP);
  const x = (i: number) => (points.length === 1 ? (left + right) / 2 : left + (i / (points.length - 1)) * (right - left));
  const line = (key: "onScreenUsd" | "ifSoldNowUsd") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(" ");
  const area =
    points.length > 1
      ? `${line("onScreenUsd")} ${points
          .map((p, i) => [x(i), y(p.ifSoldNowUsd)] as const)
          .reverse()
          .map(([px, py]) => `L${px.toFixed(1)} ${py.toFixed(1)}`)
          .join(" ")} Z`
      : null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const labelled = points.length === 1 ? [0] : [0, points.length - 1];
  return (
    <svg {...chartSvgBox(width, H)} aria-hidden className="block">
      <line x1={0} x2={width} y1={BASE} y2={BASE} stroke="var(--color-hairline)" />
      {area ? <path d={area} fill="#FF858514" /> : null}
      <path d={line("onScreenUsd")} fill="none" stroke="var(--color-fg-2)" strokeWidth={2} strokeLinejoin="round" />
      <path d={line("ifSoldNowUsd")} fill="none" stroke="var(--color-accent)" strokeWidth={2} strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={p.snapshotId}>
          <circle cx={x(i)} cy={y(p.onScreenUsd)} r={4} fill="var(--color-fg-2)" />
          <circle cx={x(i)} cy={y(p.ifSoldNowUsd)} r={4} fill="var(--color-accent)" />
        </g>
      ))}
      {labelled.map((i) => {
        const p = points[i]!;
        const atEnd = points.length > 1 && i === points.length - 1;
        const anchor = atEnd ? "start" : points.length === 1 ? "start" : "end";
        const dx = atEnd || points.length === 1 ? 10 : -10;
        return (
          <g key={`l${i}`} fontSize={13}>
            <text x={x(i) + dx} y={y(p.onScreenUsd) + 4} textAnchor={anchor} fill="var(--color-fg-2)">
              {formatUsdWhole(p.onScreenUsd)}
            </text>
            <text x={x(i) + dx} y={y(p.ifSoldNowUsd) + 4} textAnchor={anchor} fill="var(--color-accent)">
              {formatUsdWhole(p.ifSoldNowUsd)}
            </text>
          </g>
        );
      })}
      <text x={x(0)} y={BASE + 20} textAnchor="middle" fontSize={13} fill="var(--color-fg-3)">
        {formatClockUtc(first.at)} UTC
      </text>
      {points.length > 1 ? (
        <text x={x(points.length - 1)} y={BASE + 20} textAnchor="middle" fontSize={13} fill="var(--color-fg-3)">
          {formatClockUtc(last.at)} UTC
        </text>
      ) : null}
    </svg>
  );
}
