/**
 * "The tide goes out": one clock for the wallet report's reveal, so the hero, the on-screen line, the Vessel, the bar,
 * the breakdown and the gap rows move as one.
 *
 *  - The first time a wallet's report shows in this tab, the hero starts at the screen value under "On screen", holds
 *    400 ms, then drains to If sold now over 1600 ms (ebb) while the label swaps, the on-screen line fades in, the
 *    Vessel's water drops to the % real (sloshing, then still), the bar's warn and down parts grow in, and each gap row
 *    fills from 700 ms, 70 ms apart.
 *  - While quotes come in, the number is a running tide (see tide.ts) and each poll with new quotes is a 900 ms step
 *    (ebb) from wherever the figures are on screen. The Vessel sloshes until the last quote is in, then settles.
 *  - A new snapshot of a complete report (a refresh) glides there in 600 ms (settle). Nothing drains again.
 *  - Shown again in this tab (back from a token page, a layout swap) nothing moves. Under reduced motion every value is
 *    final from the first frame.
 *
 * Time only runs while the tab is visible: a hidden tab pauses the clock and the looping CSS motion.
 * Parts of the page read the clock through three snapshots, so each one draws only while it moves: the summary's
 * figures, the Vessel's water and the gap rows.
 */
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { WalletReport } from "@/contracts/client";
import { ebb, settle, unit, type Ease } from "../ui/curves";
import { REST_AMP } from "../ui/Vessel";
import { rest, restedAt, useReducedMotion } from "../ui/motion";
import { onScreenStart, tideRows, tideTarget, type Figures, type TideTarget } from "./tide";
import { tideKey } from "./SharePct";

/** The timings, in ms. */
export const TIDE = {
  hold: 400,
  drain: 1600,
  step: 900,
  glide: 600,
  swapOut: 160,
  swapInAt: 60,
  swapIn: 280,
  line: 240,
  rowsAt: 700,
  rowGap: 70,
  row: 800,
  settle: 400,
} as const;

const SWAP_END = TIDE.swapInAt + TIDE.swapIn;
const TAU = 2 * Math.PI;
/** Wave heights (viewBox units): moving water while quotes come in, and the top of a drain. */
const SLOSH_AMP = 1.6;
const DRAIN_AMP = 3;
/** Cycles a second: the drain's slosh and the water while quotes come in. */
const DRAIN_SPIN = 0.8;
const SLOSH_SPIN = 0.5;

export type Label = "screen" | "sold";

export type SummaryFrame = {
  /** The figures as drawn now. */
  fig: Figures;
  /** The figures are on their way somewhere (the phone score row drops "real" until they settle). */
  moving: boolean;
  label: Label;
  labelFrom: Label;
  /** ms into the label swap; Infinity when there is none. */
  swap: number;
  /** The on-screen line's opacity (it keeps its height while hidden). */
  line: number;
  target: TideTarget;
  /** The last quote came in while this page watched (announce the result once). */
  landed: boolean;
  /** Something is still on its way to rest (not counting the water moving while quotes come in). */
  settling: boolean;
};

export type VesselFrame = { level: number; amp: number; phase: number; moving: boolean };

type Tween = { from: Figures; to: Figures; start: number; dur: number; ease: Ease };
type WaterMode = "still" | "reveal" | "slosh" | "settle";

const lerp = (a: Figures, b: Figures, e: number): Figures => ({
  screen: a.screen + (b.screen - a.screen) * e,
  sold: a.sold + (b.sold - a.sold) * e,
  slips: a.slips + (b.slips - a.slips) * e,
  noBuyers: a.noBuyers + (b.noBuyers - a.noBuyers) * e,
  pct: a.pct + (b.pct - a.pct) * e,
});

const sameFig = (a: Figures, b: Figures) =>
  a.screen === b.screen && a.sold === b.sold && a.slips === b.slips && a.noBuyers === b.noBuyers && a.pct === b.pct;

const sameTarget = (a: TideTarget, b: TideTarget) =>
  a.available === b.available &&
  a.complete === b.complete &&
  a.done === b.done &&
  a.total === b.total &&
  a.priceLag === b.priceLag &&
  sameFig(a.fig, b.fig);

/** "If sold now" once any quote is in; "On screen" before. */
const labelFor = (t: TideTarget): Label => (t.complete || t.done > 0 ? "sold" : "screen");

let hiddenListeners = 0;
function markHidden() {
  document.documentElement.toggleAttribute("data-tab-hidden", document.hidden);
}

export class Tide {
  private now = 0;
  private last = 0;
  private raf = 0;
  private tween: Tween | null = null;
  private drawn: Figures;
  private target: TideTarget;
  private label: Label;
  private labelFrom: Label;
  private swapAt: number | null = null;
  private lineOn: boolean;
  private lineAt: number | null = null;
  private water: WaterMode = "still";
  private revealEnd = 0;
  private settleAt = 0;
  private settleFrom = REST_AMP;
  private amp = REST_AMP;
  private phase = 0;
  private rowAt = new Map<string, number>();
  private rowsEnd = -Infinity;
  private quoted = new Set<string>();
  private landed = false;
  private listeners = new Set<() => void>();
  private summary!: SummaryFrame;
  private vessel!: VesselFrame;
  private rowsClock = 0;
  /** Fade the summary and the gap card in (120 ms) the first time, under reduced motion. */
  readonly fadeIn: boolean;

  constructor(
    report: WalletReport,
    private reduce: boolean,
    private readonly key: string,
  ) {
    const target = tideTarget(report);
    const rows = tideRows(report);
    this.target = target;
    const play = target.available && !reduce && restedAt(key) === undefined;
    this.fadeIn = reduce && restedAt(key) === undefined;
    this.label = labelFor(target);
    this.labelFrom = this.label;
    this.lineOn = this.label === "sold";
    for (const r of rows) if (!r.checking) this.quoted.add(r.key);
    if (!play) {
      this.drawn = target.fig;
      if (target.available && !target.complete && !reduce) this.water = "slosh";
    } else {
      // The tide goes out from the screen value: hold, then drain (complete) or take the first step (quotes coming in).
      const start = onScreenStart(target);
      this.drawn = start;
      if (target.complete) {
        this.water = "reveal";
        this.revealEnd = TIDE.hold + TIDE.drain;
      } else {
        this.water = "slosh";
      }
      if (this.label === "sold") {
        this.tween = {
          from: start,
          to: target.fig,
          start: TIDE.hold,
          dur: target.complete ? TIDE.drain : TIDE.step,
          ease: ebb,
        };
        this.labelFrom = "screen";
        this.swapAt = TIDE.hold;
        this.lineAt = TIDE.hold;
        rows.filter((r) => !r.checking).forEach((r, i) => this.enter(r.key, TIDE.rowsAt + TIDE.rowGap * i));
      }
    }
    this.advance(0);
  }

  // ------------------------------------------------------------ reading

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  getSummary = () => this.summary;
  getVessel = () => this.vessel;
  getRowsClock = () => this.rowsClock;

  /** How far a gap row's entry is (0 to 1); 1 for a row that was already there. */
  rowProgress(key: string): number {
    const at = this.rowAt.get(key);
    return at === undefined ? 1 : unit((this.now - at) / TIDE.row);
  }

  // ------------------------------------------------------------ writing

  /** A new report (a poll with new quotes, the last quote, a refresh). */
  update(report: WalletReport) {
    const next = tideTarget(report);
    if (sameTarget(next, this.target)) return;
    const prev = this.target;
    this.target = next;
    if (!prev.complete && next.complete) this.landed = true;
    const rows = tideRows(report);
    const fresh = rows.filter((r) => !r.checking && !this.quoted.has(r.key));
    for (const r of rows) if (!r.checking) this.quoted.add(r.key);
    const want = labelFor(next);
    if (this.reduce || !next.available) {
      this.finish(want);
      this.emit();
      return;
    }
    const refresh = prev.complete && next.complete;
    this.tween = {
      from: { ...this.drawn },
      to: next.fig,
      start: this.now,
      dur: refresh ? TIDE.glide : TIDE.step,
      ease: refresh ? settle : ebb,
    };
    if (want !== this.label) {
      this.labelFrom = this.label;
      this.label = want;
      this.swapAt = this.now;
    }
    if (want === "sold" && !this.lineOn) {
      this.lineOn = true;
      this.lineAt = this.now;
    } else if (want === "screen") {
      this.lineOn = false;
      this.lineAt = null;
    }
    if (!next.complete) this.water = "slosh";
    else if (this.water === "slosh" || this.water === "reveal") {
      this.water = "settle";
      this.settleAt = this.now;
      this.settleFrom = this.amp;
    }
    fresh.forEach((r, i) => this.enter(r.key, this.now + TIDE.rowGap * i));
    this.advance(0);
    this.emit();
    this.start();
  }

  /** Reduced motion switched on: everything goes to its final state. */
  setReduce(reduce: boolean) {
    if (reduce === this.reduce) return;
    this.reduce = reduce;
    if (reduce) {
      this.finish(labelFor(this.target));
      this.emit();
    }
  }

  private finish(want: Label) {
    this.tween = null;
    this.drawn = this.target.fig;
    this.label = want;
    this.labelFrom = want;
    this.swapAt = null;
    this.lineOn = want === "sold";
    this.lineAt = null;
    this.water = "still";
    this.amp = REST_AMP;
    this.rowAt.clear();
    this.rowsEnd = -Infinity;
    this.advance(0);
  }

  private enter(key: string, at: number) {
    this.rowAt.set(key, at);
    this.rowsEnd = Math.max(this.rowsEnd, at + TIDE.row);
  }

  // ------------------------------------------------------------ the clock

  /** Start the clock (call from an effect); the returned function stops it and remembers where the numbers rest. */
  mount() {
    if (hiddenListeners++ === 0) {
      document.addEventListener("visibilitychange", markHidden);
      markHidden();
    }
    const onVisible = () => {
      if (document.hidden) this.stop();
      else this.start();
    };
    document.addEventListener("visibilitychange", onVisible);
    this.start();
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (--hiddenListeners === 0) {
        document.removeEventListener("visibilitychange", markHidden);
        document.documentElement.removeAttribute("data-tab-hidden");
      }
      this.stop();
      if (this.target.available) rest(this.key, this.target.fig.sold);
    };
  }

  private busy() {
    return (
      this.tween !== null ||
      this.swapAt !== null ||
      this.lineAt !== null ||
      this.water !== "still" ||
      this.now < this.rowsEnd
    );
  }

  private start() {
    if (this.raf || !this.busy() || (typeof document !== "undefined" && document.hidden)) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.last = 0;
  }

  private tick = (ts: number) => {
    // A long gap (the tab was in the background, or a stalled frame) counts as one frame: time pauses, it never jumps.
    const dt = this.last ? Math.min(ts - this.last, 100) : 16;
    this.last = ts;
    this.advance(dt);
    this.emit();
    this.raf = this.busy() ? requestAnimationFrame(this.tick) : 0;
  };

  private advance(dt: number) {
    this.now += dt;
    const now = this.now;
    let stepE = 1;
    if (this.tween) {
      const tw = this.tween;
      const p = unit((now - tw.start) / tw.dur);
      stepE = tw.ease(p);
      if (p >= 1) {
        this.drawn = tw.to;
        this.tween = null;
        if (this.target.complete && this.target.available) rest(this.key, this.target.fig.sold);
      } else {
        this.drawn = lerp(tw.from, tw.to, stepE);
      }
    }
    const swap = this.swapAt === null ? Infinity : now - this.swapAt;
    if (swap >= SWAP_END) this.swapAt = null;
    let line = this.lineOn ? 1 : 0;
    if (this.lineOn && this.lineAt !== null) {
      line = unit((now - this.lineAt) / TIDE.line);
      if (now - this.lineAt >= TIDE.line) this.lineAt = null;
    }

    // The water: a drain sloshes and goes still exactly on a whole wave; quotes coming in keep it moving.
    switch (this.water) {
      case "reveal": {
        const pd = unit((now - TIDE.hold) / TIDE.drain);
        this.amp = REST_AMP + (DRAIN_AMP - REST_AMP) * (1 - ebb(pd));
        this.phase = (TAU * DRAIN_SPIN * (now - this.revealEnd)) / 1000;
        if (now >= this.revealEnd) {
          this.water = "still";
          this.amp = REST_AMP;
          this.phase = 0;
        }
        break;
      }
      case "slosh":
        this.phase = (this.phase + (TAU * SLOSH_SPIN * dt) / 1000) % TAU;
        this.amp = SLOSH_AMP + (DRAIN_AMP - SLOSH_AMP) * (this.tween && this.target.done > 0 ? 1 - stepE : 0);
        break;
      case "settle": {
        const s = unit((now - this.settleAt) / TIDE.settle);
        this.amp = this.settleFrom + (REST_AMP - this.settleFrom) * settle(s);
        this.phase = (this.phase + (TAU * SLOSH_SPIN * (1 - s) * dt) / 1000) % TAU;
        if (s >= 1) this.water = "still";
        break;
      }
      case "still":
        break;
    }

    const moving = this.tween !== null;
    const settling =
      moving ||
      this.swapAt !== null ||
      this.lineAt !== null ||
      now < this.rowsEnd ||
      this.water === "reveal" ||
      this.water === "settle";
    const prevSummary = this.summary;
    if (
      !prevSummary ||
      moving ||
      prevSummary.moving ||
      swap !== prevSummary.swap ||
      line !== prevSummary.line ||
      prevSummary.target !== this.target ||
      prevSummary.label !== this.label ||
      prevSummary.landed !== this.landed ||
      prevSummary.settling !== settling
    ) {
      this.summary = {
        fig: this.drawn,
        moving,
        label: this.label,
        labelFrom: this.labelFrom,
        swap: swap >= SWAP_END ? Infinity : swap,
        line,
        target: this.target,
        landed: this.landed,
        settling,
      };
    }
    const v = this.vessel;
    if (!v || v.level !== this.drawn.pct || v.amp !== this.amp || v.phase !== this.phase || v.moving !== moving) {
      this.vessel = {
        level: this.drawn.pct,
        amp: this.reduce ? REST_AMP : this.amp,
        phase: this.reduce ? 0 : this.phase,
        moving,
      };
    }
    if (now < this.rowsEnd + 32) this.rowsClock = now;
  }

  private emit() {
    this.listeners.forEach((f) => f());
  }
}

/** The tide for a wallet report: made when the report first shows, fed every new report after. */
export function useTide(report: WalletReport): Tide {
  const reduce = useReducedMotion();
  const key = tideKey(report.address);
  const [held, setHeld] = useState(() => ({ key, tide: new Tide(report, reduce, key) }));
  let tide = held.tide;
  if (held.key !== key) {
    // Another wallet in the same view: its own tide.
    tide = new Tide(report, reduce, key);
    setHeld({ key, tide });
  }
  useLayoutEffect(() => tide.update(report), [tide, report]);
  useLayoutEffect(() => tide.setReduce(reduce), [tide, reduce]);
  useEffect(() => tide.mount(), [tide]);
  return tide;
}

export const useTideSummary = (tide: Tide) => useSyncExternalStore(tide.subscribe, tide.getSummary, tide.getSummary);
export const useTideVessel = (tide: Tide) => useSyncExternalStore(tide.subscribe, tide.getVessel, tide.getVessel);
/** Re-renders the gap rows while one of them is coming in. */
export const useTideRows = (tide: Tide) => useSyncExternalStore(tide.subscribe, tide.getRowsClock, tide.getRowsClock);
