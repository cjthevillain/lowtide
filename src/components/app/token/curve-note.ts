/**
 * The quote line under the token page's credit: how many sale sizes were asked (and when, in the visitor's clock).
 * When not one size found a buyer, it says so instead of counting quotes that never came back. The landing's token
 * card says the same, from its count and flag.
 */
type NotePoint = { outcome: "quoted" | "no_route" | "error" };

/** The words before the time from a count of sale sizes and whether every one came back without a route. */
export function curveCountOf(sizes: number, noRoute: boolean): string {
  return noRoute && sizes > 0 ? `No buyer at any of ${sizes}\u00a0sale sizes` : `${sizes}\u00a0quotes`;
}

/** The token page's line before its time (LocalTime): "17 quotes", or "No buyer at any of 17 sale sizes". */
export function curveCount(points: readonly NotePoint[]): string {
  return curveCountOf(
    points.length,
    points.every((p) => p.outcome === "no_route"),
  );
}
