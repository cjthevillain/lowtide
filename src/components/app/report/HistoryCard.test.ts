/**
 * The history inside the gap card against the strip on its own (board C1), rendered to markup. Inside the card the
 * head already names it, so the body is the values and the drawing only; on its own the strip keeps its title block
 * and divider. BOARD is the example basket's three checks as board C1 draws them; the 21 checks are TEST DATA.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HistoryPoint } from "../data/session";
import { HistoryBody, HistoryStrip } from "./HistoryCard";

const pt = (at: string, onScreenUsd: number, ifSoldNowUsd: number, i = 0): HistoryPoint => ({
  snapshotId: `snap_test_${i}`,
  at,
  onScreenUsd,
  ifSoldNowUsd,
});
const BOARD = [
  pt("2026-12-03T19:35:00Z", 2646, 2125, 1),
  pt("2026-12-03T20:03:00Z", 2683, 2169, 2),
  pt("2026-12-03T20:28:00Z", 2554, 2054, 3),
];
const MANY = Array.from({ length: 21 }, (_, i) =>
  pt(new Date(Date.parse("2026-12-03T10:00:00Z") + i * 300_000).toISOString(), 1000 + 3 * i, 800 + 2 * i, i),
);

const body = (points: HistoryPoint[], layout: "wide" | "strip" | "phone") =>
  renderToStaticMarkup(createElement(HistoryBody, { points, layout }));
const strip = (points: HistoryPoint[], recorded = false) =>
  renderToStaticMarkup(createElement(HistoryStrip, { points, recorded }));
/** The words a sighted reader sees: the markup without tags and without the screen-reader table. */
const seen = (html: string) =>
  html
    .replace(/<div class="sr-only">.*?<\/div>/gs, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("history inside the gap card: values and drawing only", () => {
  it("no title block and no divider at any width, with 1, 3 or 21 checks", () => {
    for (const layout of ["wide", "strip", "phone"] as const) {
      for (const points of [BOARD.slice(0, 1), BOARD, MANY]) {
        const html = body(points, layout);
        expect(html, `${layout}, ${points.length}`).not.toContain("On screen vs if sold now");
        expect(html).not.toContain("History starts today");
        expect(html).not.toContain('data-testid="history-sub"');
        expect(html).not.toContain('data-testid="history-divider"');
        expect(html).not.toContain("border-l");
      }
    }
  });

  it("1024 to 1279 px with 3 checks: the two value stacks with their change lines, then the spark and its caption", () => {
    expect(seen(body(BOARD, "strip"))).toBe(
      "On screen $2,554 −$92 since 19:35 If sold now $2,054 −$71 since 19:35 19:35 → 20:28 UTC",
    );
  });

  it("21 checks: the change lines and the caption start at the oldest check the spark shows (10:05)", () => {
    expect(seen(body(MANY, "strip"))).toBe(
      "On screen $1,060 +$57 since 10:05 If sold now $840 +$38 since 10:05 10:05 → 11:40 UTC",
    );
  });

  it("1 check: the values and the time", () => {
    expect(seen(body(BOARD.slice(1, 2), "strip"))).toBe("On screen $2,683 If sold now $2,169 20:03 UTC");
    expect(seen(body(BOARD.slice(1, 2), "phone"))).toBe("On screen $2,683 If sold now $2,169 20:03 UTC");
    expect(seen(body(BOARD.slice(1, 2), "wide"))).toBe("On screen $2,683 If sold now $2,169 20:03 UTC");
  });
});

describe("the strip on its own: board C1, unchanged", () => {
  it("2 or more checks: title block, divider, values with change lines, spark", () => {
    const html = strip(BOARD);
    expect(seen(html)).toBe(
      "On screen vs if sold now Today · 3 checks On screen $2,554 −$92 since 19:35 If sold now $2,054 −$71 since 19:35 19:35 → 20:28 UTC",
    );
    expect(html).toContain("w-[196px]");
    expect(html).toContain('data-testid="history-divider"');
    expect(html).toContain("h-12 w-px");
  });

  it("1 check: title block, then the values after a rule, and the time (as first built)", () => {
    expect(seen(strip(BOARD.slice(1, 2)))).toBe(
      "On screen vs if sold now History starts today · 1 check On screen $2,683 If sold now $2,169 20:03 UTC",
    );
    expect(seen(strip(BOARD.slice(1, 2), true))).toContain("A recorded example has a single check");
    expect(strip(BOARD.slice(1, 2))).toContain("border-l border-hairline pl-6");
  });
});
