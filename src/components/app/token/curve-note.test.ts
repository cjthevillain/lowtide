import { describe, expect, it } from "vitest";
import { curveCount, curveCountOf } from "./curve-note";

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

  it("the landing's card says the same from its count and flag", () => {
    expect(curveCountOf(17, true)).toBe("No buyer at any of 17\u00a0sale sizes");
    expect(curveCountOf(3, false)).toBe("3\u00a0quotes");
    expect(curveCountOf(0, true)).toBe("0\u00a0quotes");
  });
});
