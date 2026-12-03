/**
 * "On screen vs if sold now": the checks of this wallet run in this tab, oldest first. Real points only. There is no
 * stored history, so it starts with the first check ("History starts today · 1 check") and never invents earlier ones.
 * The live example basket gets a point per check like any wallet; only a recorded example says it has a single check.
 */
import { formatClockUtc, formatUsdWhole } from "@/lib/format";
import type { HistoryPoint } from "../data/session";
import { useMeasure } from "../ui/useMeasure";

const H = 176;
const BASE = 150;
const TOP = 28;

export function HistoryCard({ points, recorded }: { points: HistoryPoint[]; recorded: boolean }) {
  const [ref, width] = useMeasure<HTMLDivElement>(544);
  const n = points.length;
  const sub = recorded ? "A recorded example has a single check" : `History starts today · ${n} ${n === 1 ? "check" : "checks"}`;
  return (
    <section aria-labelledby="history-h" className="flex min-w-0 flex-col gap-4 rounded-card bg-surface-1 p-6" data-testid="history-card">
      {/* Wraps when the card is narrow (about 176 px wide at 1024 px), so the legend stays inside it. */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <h2 id="history-h" className="text-body font-medium text-fg-1">
            On screen vs if sold now
          </h2>
          <p className="text-footnote text-fg-2">{sub}</p>
        </div>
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
      <div ref={ref} className="mt-auto">
        {n ? <Chart points={points} width={width} /> : <div style={{ height: H }} />}
      </div>
      {/* Clipped by a box: sr-only on a table does not clip its cells. */}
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
    </section>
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
    <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden className="block overflow-visible">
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
