/**
 * The token page's quote line under the credit: how many sale sizes were asked and when. When not one size found a
 * route, it says so instead of counting quotes that never came back. The landing's token card uses the same line.
 */
import { formatUtc } from "@/lib/format";

type NotePoint = { outcome: "quoted" | "no_route" | "error" };

/** The line from a count of sale sizes and whether every one came back without a route. */
export function curveNoteOf(sizes: number, noRoute: boolean, at: string): string {
  return noRoute && sizes > 0
    ? `No route at any of ${sizes}\u00a0sale sizes, ${formatUtc(at)}`
    : `${sizes}\u00a0quotes, ${formatUtc(at)}`;
}

export function curveNote(points: readonly NotePoint[], at: string): string {
  return curveNoteOf(points.length, points.length > 0 && points.every((p) => p.outcome === "no_route"), at);
}
