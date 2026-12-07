import { describe, expect, it } from "vitest";
import { formatUtc } from "@/lib/format";
import { curveNote } from "./curve-note";

const AT = "2026-12-07T05:35:00.000Z";
const of = (...outcomes: ("quoted" | "no_route" | "error")[]) => outcomes.map((outcome) => ({ outcome }));

describe("the token page's quote line", () => {
  it("counts the quotes when any size found a route", () => {
    expect(curveNote(of("quoted", "quoted", "no_route"), AT)).toBe(`3\u00a0quotes, ${formatUtc(AT)}`);
  });

  it("says no size found a route when every one came back without one", () => {
    const points = Array.from({ length: 17 }, () => ({ outcome: "no_route" as const }));
    expect(curveNote(points, AT)).toBe(`No route at any of 17\u00a0sale sizes, ${formatUtc(AT)}`);
    expect(formatUtc(AT)).toBe("7 Dec 2026, 05:35 UTC");
  });

  it("keeps counting when a size failed rather than finding no route", () => {
    expect(curveNote(of("no_route", "error", "no_route"), AT)).toBe(`3\u00a0quotes, ${formatUtc(AT)}`);
  });
});
