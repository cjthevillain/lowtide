/**
 * The tide's figures, slots and clock, on the recorded example basket (fixtures/example-basket.json). The partial
 * variants mark recorded rows as still checking and total the rest, as the engine does for a partial report: they
 * are test inputs, not market data.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WalletReport, type Holding } from "@/contracts";
import { moneyShown, toCents } from "@/lib/format";
import { gapRows, lossOf } from "../data/insights";
import { ebb, glide, settle } from "../ui/curves";
import { forgetRested, rest, restedAt } from "../ui/motion";
import { levelY, surfacePaths, vesselGeometry } from "../ui/Vessel";
import { heroSize, onScreenStart, tideRows, tideTarget } from "./tide";
import { TIDE, Tide } from "./useTide";
import { partialTotalsOf } from "@/engine/report-totals";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../fixtures/example-basket.json");
const example = (): WalletReport => WalletReport.parse(JSON.parse(fs.readFileSync(FIXTURE, "utf8")));

/** The basket with only the `done` biggest rows on screen quoted; the rest still checking, totals over the quoted. */
function partial(done: number): WalletReport {
  const r = example();
  const order = [...r.holdings].filter((h) => h.inTotals).sort((a, b) => b.onScreenUsd.value! - a.onScreenUsd.value!);
  for (const h of order.slice(done)) {
    h.quote = { kind: "not_quoted", reason: "pending" };
    h.status = "checking";
    h.sellNowUsd = { value: null, reason: "pending", source: "jupiter" };
    h.pctReal = { value: null, reason: "pending" };
    h.lostUsd = { value: null, reason: "pending" };
    h.inTotals = false;
    h.notInTotalsReason = "not_quoted";
  }
  r.partialTotals = partialTotalsOf(r.holdings, r.snapshotAt, "example");
  const q = r.holdings.filter((h) => h.inTotals);
  const none = { value: null, reason: "pending" as const };
  const sum = (f: (h: Holding) => number) => q.reduce((a, h) => a + f(h), 0);
  const at = r.snapshotAt;
  const d = (value: number) => ({ value, source: "lowtide" as const, from: ["coingecko" as const], at });
  r.totals = q.length
    ? {
        ...r.totals,
        onScreenUsd: d(sum((h) => h.onScreenUsd.value!)),
        ifSoldNowUsd: d(sum((h) => h.sellNowUsd.value!)),
        gap: {
          totalUsd: d(sum(lossOf)),
          priceSlipsUsd: d(sum((h) => (h.quote.kind === "quoted" ? lossOf(h) : 0))),
          noBuyersUsd: d(sum((h) => (h.quote.kind === "no_route" ? h.onScreenUsd.value! : 0))),
        },
      }
    : {
        ...r.totals,
        onScreenUsd: none,
        ifSoldNowUsd: none,
        pctReal: none,
        gap: { totalUsd: none, priceSlipsUsd: none, noBuyersUsd: none },
      };
  r.progress = { ...r.progress, complete: false, rowsDone: q.length, rowsToQuote: order.length, pollAfterMs: 1000 };
  return r;
}

describe("the tide figures", () => {
  it("a complete report: the summary as it prints it", () => {
    const r = example();
    const t = tideTarget(r);
    const shown = moneyShown(r.totals, r.holdings);
    expect(t.available && t.complete).toBe(true);
    expect(t.fig).toEqual({
      screen: shown.onScreen,
      sold: shown.ifSoldNow,
      slips: shown.priceSlips,
      noBuyers: shown.noBuyers,
      pct: r.totals.pctReal.value,
    });
    expect(onScreenStart(t)).toEqual({ screen: shown.onScreen, sold: shown.onScreen, slips: 0, noBuyers: 0, pct: 100 });
  });

  it("while quotes come in, rows still checking count at their screen price, and the gap so far is the quoted gap", () => {
    const full = tideTarget(example());
    const r = partial(2);
    const t = tideTarget(r);
    expect(t.complete).toBe(false);
    expect(t.done).toBe(2);
    // The screen total is the whole basket's, from the first poll on.
    expect(toCents(t.fig.screen)).toBe(toCents(full.fig.screen));
    expect(toCents(t.fig.screen - t.fig.sold)).toBe(toCents(r.totals.gap.totalUsd.value!));
    // The level is the engine's running % real (from the unrounded figures).
    expect(t.fig.pct).toBe(r.partialTotals!.pctReal.value);
    expect(t.fig.pct).toBeCloseTo((t.fig.sold / t.fig.screen) * 100, 3);
  });

  it("with nothing quoted yet: the screen total, nothing lost, the Vessel full", () => {
    const t = tideTarget(partial(0));
    expect(t.available).toBe(true);
    expect(t.done).toBe(0);
    expect(t.fig.sold).toBe(t.fig.screen);
    expect(t.fig.pct).toBe(100);
    expect([t.fig.slips, t.fig.noBuyers]).toEqual([0, 0]);
  });

  it("sizes the hero by the widest number it will show", () => {
    expect(heroSize([1804.73, 1365.43])).toBeUndefined();
    expect(heroSize([12_345_678.9, 1])).toBe(44); // "$12,345,678.90": 14 characters
    expect(heroSize([1, 79_598_661_000.38])).toBe(36);
  });
});

describe("the gap card slots", () => {
  it("complete: the card rows as always", () => {
    const r = example();
    expect(tideRows(r).map((x) => x.key)).toEqual(gapRows(r).rows.map((x) => x.key));
    expect(tideRows(r).every((x) => !x.checking)).toBe(true);
  });

  it("while quotes come in: one slot per row to quote, at most four, quoted first, the merged row checking", () => {
    for (const done of [0, 1, 2, 3, 4, 5]) {
      const r = partial(done);
      const rows = tideRows(r);
      const total = r.progress.rowsToQuote;
      expect(rows.length, `${done} quoted`).toBe(Math.min(total, 4));
      const firstChecking = rows.findIndex((x) => x.checking);
      if (firstChecking >= 0) expect(rows.slice(firstChecking).every((x) => x.checking)).toBe(true);
      for (const x of rows.filter((y) => y.checking)) {
        expect(x.reason).toBe("At screen price for now");
        expect(x.sharePct).toBeNull();
      }
    }
  });
});

describe("the merged row's title while quotes come in", () => {
  it('three tokens show their symbols; four or more read "Other tokens" (test data)', () => {
    const three = tideRows(partial(2)).at(-1)!;
    expect(three.merged).toBe(true);
    expect(three.tokens).toHaveLength(3);
    expect(three.name).toBe(three.tokens.map((h) => h.token.symbol).join(", "));
    // TEST DATA: a copy of the first holding under another name and a made-up mint, still checking.
    const r = partial(2);
    const h = r.holdings.find((x) => x.status === "checking")!;
    r.holdings.push({ ...structuredClone(h), token: { ...h.token, mint: "test-copy", name: "Copy" } });
    const four = tideRows(r).at(-1)!;
    expect(four.tokens).toHaveLength(4);
    expect(four.name).toBe("Other tokens");
  });
});

describe("the Vessel", () => {
  it("rings and clips at 96 and 64", () => {
    expect(vesselGeometry(96)).toEqual({ stroke: 4, r: 30, rIn: 25 });
    expect(vesselGeometry(64)).toEqual({ stroke: 5, r: 29.5, rIn: 24 });
  });

  it("puts the level linearly in height, 3 units under the top at 100, clamped", () => {
    const rIn = 25;
    expect(levelY(0, rIn)).toBe(57);
    expect(levelY(100, rIn)).toBe(10);
    expect(levelY(75, rIn)).toBeCloseTo(57 - 0.75 * 47, 9);
    expect(levelY(140, rIn)).toBe(10);
    expect(levelY(-5, rIn)).toBe(57);
  });

  it("draws two waves across the clip, closed to the bottom for the body", () => {
    const { line, body } = surfacePaths(50, 0.6, 0, 25);
    expect(line.startsWith("M6 ")).toBe(true);
    expect(body.endsWith("L58 64L6 64Z")).toBe(true);
    // Flat when still: every point at the level.
    const flat = surfacePaths(50, 0, 0, 25)
      .line.match(/ [\d.]+/g)!
      .map(Number);
    expect(new Set(flat)).toEqual(new Set([levelY(50, 25)]));
  });
});

describe("the curves", () => {
  it("start at 0, end at 1 and never go back", () => {
    for (const f of [ebb, settle, glide]) {
      expect(f(0)).toBe(0);
      expect(f(1)).toBe(1);
      let prev = 0;
      for (let t = 0.01; t <= 1; t += 0.01) {
        const v = f(t);
        expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
        prev = v;
      }
    }
    // ebb starts slowly; settle starts fast.
    expect(ebb(0.2)).toBeLessThan(0.2);
    expect(settle(0.2)).toBeGreaterThan(0.5);
  });
});

describe("the clock", () => {
  let frames: ((t: number) => void)[] = [];
  let clock = 0;
  const run = (ms: number) => {
    const end = clock + ms;
    while (clock < end && frames.length) {
      clock += 16;
      const due = frames;
      frames = [];
      due.forEach((f) => f(clock));
    }
  };
  beforeEach(() => {
    frames = [];
    clock = 1000;
    vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => frames.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => (frames = []));
    vi.stubGlobal("document", {
      hidden: false,
      addEventListener: () => {},
      removeEventListener: () => {},
      documentElement: { toggleAttribute: () => {}, removeAttribute: () => {} },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    forgetRested();
  });

  it('the first time: starts at the screen value under "On screen", drains, and rests at If sold now', () => {
    const r = example();
    const t = tideTarget(r);
    const tide = new Tide(r, false, "wallet:A:sold-now");
    const first = tide.getSummary();
    expect(first.fig.sold).toBe(t.fig.screen);
    expect(first.labelFrom).toBe("screen");
    expect(first.line).toBe(0);
    expect(tide.getVessel().level).toBe(100);
    const stop = tide.mount();
    run(TIDE.hold + TIDE.drain / 2);
    const mid = tide.getSummary();
    expect(mid.moving).toBe(true);
    expect(mid.fig.sold).toBeLessThan(t.fig.screen);
    expect(mid.fig.sold).toBeGreaterThan(t.fig.sold);
    run(TIDE.drain);
    const end = tide.getSummary();
    expect(end.moving).toBe(false);
    expect(end.fig).toEqual(t.fig);
    expect(end.line).toBe(1);
    expect(tide.getVessel()).toEqual({ level: t.fig.pct, amp: 0.6, phase: 0, moving: false });
    expect(restedAt("wallet:A:sold-now")).toBe(t.fig.sold);
    stop();
  });

  it("shown again in this tab, or under reduced motion: the first frame is the final one", () => {
    const r = example();
    const t = tideTarget(r);
    const reduced = new Tide(r, true, "wallet:A:sold-now");
    expect(reduced.getSummary().fig).toEqual(t.fig);
    expect(reduced.getSummary().swap).toBe(Infinity);
    expect(reduced.fadeIn).toBe(true);
    rest("wallet:B:sold-now", t.fig.sold);
    const back = new Tide(r, false, "wallet:B:sold-now");
    expect(back.getSummary().fig).toEqual(t.fig);
    expect(back.getSummary().line).toBe(1);
    expect(back.fadeIn).toBe(false);
  });

  it("quotes coming in step from where the figures are, and the last one lands once", () => {
    const tide = new Tide(partial(0), false, "wallet:C:sold-now");
    const stop = tide.mount();
    expect(tide.getSummary().label).toBe("screen");
    run(200);
    tide.update(partial(2));
    expect(tide.getSummary().label).toBe("sold");
    run(TIDE.step / 2);
    const mid = tide.getSummary().fig.sold;
    tide.update(partial(4));
    // The next step starts from the value on screen, not from the last target.
    expect(tide.getSummary().fig.sold).toBeCloseTo(mid, 6);
    run(TIDE.step + 50);
    expect(tide.getSummary().fig).toEqual(tideTarget(partial(4)).fig);
    tide.update(example());
    run(TIDE.step + TIDE.settle + 50);
    const end = tide.getSummary();
    expect(end.fig).toEqual(tideTarget(example()).fig);
    expect(end.landed).toBe(true);
    expect(tide.getVessel().amp).toBeCloseTo(0.6, 6);
    stop();
  });
});
