/**
 * The quote line under the token page's credit: how many sale sizes were asked (and when, in the visitor's clock).
 * When not one size found a buyer, it says so instead of counting quotes that never came back. The landing's token
 * card keeps its own line, with the time in UTC.
 */
import { formatUtc } from "@/lib/format";

type NotePoint = { outcome: "quoted" | "no_route" | "error" };

/** The line from a count of sale sizes and whether every one came back without a route (the landing's card). */
export function curveNoteOf(sizes: number, noRoute: boolean, at: string): string {
  return noRoute && sizes > 0
    ? `No buyer at any of ${sizes}\u00a0sale sizes, ${formatUtc(at)}`
    : `${sizes}\u00a0quotes, ${formatUtc(at)}`;
}

/** The token page's line before its time (LocalTime): "17 quotes", or "No buyer at any of 17 sale sizes". */
export function curveCount(points: readonly NotePoint[]): string {
  const n = points.length;
  return n > 0 && points.every((p) => p.outcome === "no_route")
    ? `No buyer at any of ${n}\u00a0sale sizes`
    : `${n}\u00a0quotes`;
}
