import { describe, expect, it } from "vitest";
import { formatUtc } from "@/lib/format";
import { curveCount, curveNoteOf } from "./curve-note";

const AT = "2026-12-07T05:35:00.000Z";
const of = (...outcomes: ("quoted" | "no_route" | "error")[]) => outcomes.map((outcome) => ({ outcome }));

describe("the token page's quote line", () => {
  it("counts the quotes when any size found a buyer", () => {
    expect(curveCount(of("quoted", "quoted", "no_route"))).toBe("3\u00a0quotes");
  });

  it("says no size found a buyer when every one came back without one", () => {
    const points = Array.from({ length: 17 }, () => ({ outcome: "no_route" as const }));
    expect(curveCount(points)).toBe("No buyer at any of 17\u00a0sale sizes");
  });

  it("keeps counting when a size failed rather than finding no buyer", () => {
    expect(curveCount(of("no_route", "error", "no_route"))).toBe("3\u00a0quotes");
  });

  it("the landing's card keeps its own line, in UTC", () => {
    expect(curveNoteOf(17, true, AT)).toBe(`No buyer at any of 17\u00a0sale sizes, ${formatUtc(AT)}`);
    expect(curveNoteOf(3, false, AT)).toBe(`3\u00a0quotes, ${formatUtc(AT)}`);
    expect(formatUtc(AT)).toBe("7 Dec 2026, 05:35 UTC");
  });
});
