/**
 * The history strip's words and spark (1024 to 1279 px, two or more checks in this tab): the latest values, the change
 * since the first check, and two lines over time on one shared scale. Pure, so the rules are tested without a browser.
 */
import { formatClockUtc, formatDayMonthUtc, formatUsdWhole } from "@/lib/format";
import type { HistoryPoint } from "./session";

/** The spark shows at most this many checks (the latest ones). */
export const SPARK_MAX_CHECKS = 20;

const utcDay = (iso: string) => new Date(iso).toISOString().slice(0, 10);

/** "Today · 3 checks"; "Since 2 Dec · 25 checks" when the checks span midnight UTC. */
export function stripSub(points: HistoryPoint[]): string {
  const n = points.length;
  const first = points[0];
  const last = points[n - 1];
  const when = first && last && utcDay(first.at) !== utcDay(last.at) ? `Since ${formatDayMonthUtc(first.at)}` : "Today";
  return `${when} · ${n} ${n === 1 ? "check" : "checks"}`;
}

export type ChangeLine = { text: string; tone: "up" | "down" | "none" };

/** "−$92 since 19:35" against the first check of the history; under $1 either way: "No change since 19:35". */
export function changeSince(latest: number, first: number, firstAt: string): ChangeLine {
  const d = latest - first;
  const at = formatClockUtc(firstAt);
  if (!(Math.abs(d) >= 1)) return { text: `No change since ${at}`, tone: "none" };
  return { text: `${d < 0 ? formatUsdWhole(d) : `+${formatUsdWhole(d)}`} since ${at}`, tone: d < 0 ? "down" : "up" };
}

/** "19:35 → 20:28 UTC": the first and last check the spark shows. */
export function sparkCaption(shown: HistoryPoint[]): string {
  return `${formatClockUtc(shown[0]!.at)} → ${formatClockUtc(shown[shown.length - 1]!.at)} UTC`;
}

export type Spark = { onScreen: [number, number][]; ifSoldNow: [number, number][]; band: string };

/**
 * The two lines in a `width` x `height` box with `pad` inside: x spaced by time (evenly when every check has the same
 * time), y on one scale from the lowest to the highest value of both lines (a flat history sits in the middle). The
 * band is the area between the two lines.
 */
export function sparkOf(shown: HistoryPoint[], width: number, height: number, pad = 4): Spark {
  const t = shown.map((p) => Date.parse(p.at));
  const t0 = t[0] ?? 0;
  const span = (t[t.length - 1] ?? 0) - t0;
  const x = (i: number) =>
    shown.length === 1 ? width / 2 : pad + (span > 0 ? (t[i]! - t0) / span : i / (shown.length - 1)) * (width - 2 * pad);
  const vals = shown.flatMap((p) => [p.onScreenUsd, p.ifSoldNowUsd]);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const y = (v: number) => (hi > lo ? pad + ((hi - v) / (hi - lo)) * (height - 2 * pad) : height / 2);
  const r = (n: number) => Math.round(n * 10) / 10;
  const onScreen = shown.map((p, i): [number, number] => [r(x(i)), r(y(p.onScreenUsd))]);
  const ifSoldNow = shown.map((p, i): [number, number] => [r(x(i)), r(y(p.ifSoldNowUsd))]);
  const band = [...onScreen, ...[...ifSoldNow].reverse()].map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join(" ") + " Z";
  return { onScreen, ifSoldNow, band };
}

export const pathOf = (pts: [number, number][]) => pts.map(([px, py], i) => `${i ? "L" : "M"}${px} ${py}`).join(" ");
