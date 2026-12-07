/**
 * The moving parts of the wallet summary, drawn from the tide's frames (useTide.ts): the label that swaps from
 * "On screen" to "If sold now", the hero, the on-screen line, the Vessel, the three-part bar and the breakdown values.
 * Only transform and opacity move, plus the digits (tabular figures, so they never jiggle), the Vessel's water (one
 * SVG path) and the bar's parts inside their fixed 8 px row.
 */
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { formatLoss, formatUsd, pctRealLabel, splitUsd, toCents } from "@/lib/format";
import { glide, settle, unit } from "../ui/curves";
import { heroChars, heroFontSize } from "../ui/hero-size";
import { Vessel } from "../ui/Vessel";
import { useReducedMotion } from "../ui/motion";
import { type TideTarget } from "./tide";
import { TIDE, useTideVessel, type Label, type SummaryFrame, type Tide } from "./useTide";

const WORDS: Record<Label, string> = { screen: "On screen", sold: "If sold now" };

/** Under reduced motion a value that changes fades in over 120 ms instead of moving. */
export function useFadeOnChange<T extends HTMLElement>(value: unknown) {
  const ref = useRef<T>(null);
  const reduce = useReducedMotion();
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduce) ref.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: "linear" });
  }, [value, reduce]);
  return ref;
}

/** Fades an element in over 120 ms (linear) when it first shows, if `on`: the summary and gap card under reduced motion. */
export function useFirstFade<T extends HTMLElement>(on: boolean) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (on) ref.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: "linear" });
    // Only the first time this mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

/**
 * "On screen" → "If sold now": both words stacked in one 20 px grid cell, so nothing moves around them. The old word
 * rises 12 px and fades (160 ms, glide); the new one comes up from 12 px below 60 ms later (280 ms, settle).
 */
export function TideLabel({ frame }: { frame: SummaryFrame }) {
  const style = (word: Label): CSSProperties => {
    const s = frame.swap;
    if (s === Infinity) return word === frame.label ? {} : { opacity: 0 };
    if (word === frame.labelFrom) {
      const out = glide(unit(s / TIDE.swapOut));
      return { opacity: 1 - out, transform: out ? `translateY(${-12 * out}px)` : undefined };
    }
    const p = unit((s - TIDE.swapInAt) / TIDE.swapIn);
    return { opacity: glide(unit(p * 1.4)), transform: p < 1 ? `translateY(${12 * (1 - settle(p))}px)` : undefined };
  };
  // Screen readers read the label it is going to; the other word is only drawn.
  return (
    <span className="inline-grid h-5 overflow-hidden align-top" data-testid="hero-label">
      {(["screen", "sold"] as const).map((w) => (
        <span
          key={w}
          className="col-start-1 row-start-1"
          style={style(w)}
          aria-hidden={w === frame.label ? undefined : true}
        >
          {WORDS[w]}
        </span>
      ))}
    </span>
  );
}

/** The hero: its size is set by the widest number it will show, so it never changes mid-drain, and fits a phone. */
export function TideHero({ frame, exact }: { frame: SummaryFrame; exact: number }) {
  const t = frame.target.fig;
  const size = heroFontSize(heroChars([t.screen, t.sold]));
  const sr = splitUsd(exact);
  const moving = splitUsd(toCents(frame.fig.sold) / 100);
  const fade = useFadeOnChange<HTMLSpanElement>(moving.whole + moving.decimals);
  return (
    <p className="whitespace-nowrap text-display text-fg-1" style={{ fontSize: size }} data-testid="hero-value">
      <span className="sr-only">
        {sr.whole}
        {sr.decimals}
      </span>
      <span aria-hidden ref={fade} data-count>
        {moving.whole}
        <span className="text-fg-dim">{moving.decimals}</span>
      </span>
    </p>
  );
}

/** "On screen $1,804.73 · −$439.30": the gap counts up with the drain, so the two always add up to the screen total. */
export function OnScreenLine({ frame }: { frame: SummaryFrame }) {
  const screen = toCents(frame.fig.screen);
  const gap = (screen - toCents(frame.fig.sold)) / 100;
  const sofar = !frame.target.complete;
  const fade = useFadeOnChange<HTMLParagraphElement>(`${screen}:${gap}`);
  return (
    <p
      ref={fade}
      className="text-callout text-fg-2"
      data-testid="on-screen-line"
      data-guide="on-screen"
      data-count
      style={{ opacity: frame.line < 1 ? frame.line : undefined, visibility: frame.line > 0 ? undefined : "hidden" }}
      aria-hidden={frame.line > 0 ? undefined : true}
    >
      On screen {formatUsd(screen / 100)}
      {" · "}
      <span className={`font-regular ${gap >= 0 ? "text-down" : "text-up"}`}>{formatLoss(gap)}</span>
      {sofar ? <span className="text-fg-2"> so far</span> : null}
    </p>
  );
}

/** The number inside the Vessel: "75", "≈100", or "–" before any quote is in. */
export function vesselText(target: TideTarget, level: number, moving: boolean): string {
  if (!target.available || (!target.complete && target.done === 0)) return "–";
  if (moving) return pctRealLabel(level);
  // At rest a quote that beat the screen reads "≈100"; then fig.pct is 100, as % real is capped there.
  return pctRealLabel(target.complete || target.priceLag ? target.fig.pct : level, target.priceLag);
}

/** The Vessel with the tide's water. */
export function LiveVessel({
  tide,
  target,
  size,
  numberClass,
  label,
}: {
  tide: Tide;
  target: TideTarget;
  size: number;
  numberClass: string;
  label: string;
}) {
  const v = useTideVessel(tide);
  const text = vesselText(target, v.level, v.moving);
  return (
    <Vessel
      size={size}
      level={target.available ? v.level : null}
      amp={v.amp}
      phase={v.phase}
      text={text}
      label={label}
      numberClass={numberClass}
    />
  );
}

/**
 * The three-part bar: kept, price slips, no buyers. While the tide goes out the warn and down parts grow in from the
 * right. Each part is a full-width layer clipped to its place, so the parts move without moving any layout: a part's
 * 8 px minimum and the 4 px before it grow with it from nothing, so nothing jumps when a part appears.
 */
export function TideBar({ frame, label }: { frame: SummaryFrame; label: string }) {
  const f = frame.fig;
  const t = frame.target.fig;
  // A part is drawn when the target has it (kept always).
  const has = [true, t.slips > 0, t.noBuyers > 0];
  const raw = [Math.max(0, Math.min(f.sold, f.screen)), Math.max(0, f.slips), Math.max(0, f.noBuyers)].map((v, i) =>
    has[i] ? v : 0,
  );
  const sum = raw.reduce((a, v) => a + v, 0) || 1;
  const shares = raw.map((v) => v / sum);
  const ramp = (share: number) => unit(share / 0.01);
  const gaps = shares.map((share, i) => (i === 0 ? 0 : 4 * ramp(share)));
  const g = gaps.reduce((a, v) => a + v, 0);
  const width = shares.map(
    (share) => `max(${(8 * ramp(share)).toFixed(3)}px, ${(share * 100).toFixed(4)}% - ${(share * g).toFixed(3)}px)`,
  );
  const tone = ["bg-accent", "bg-warn", "bg-down"];
  let left = "0px";
  return (
    <div className="relative h-2" role="img" aria-label={label} data-testid="tide-bar">
      {shares.map((_, i) => {
        if (!has[i]) return null;
        const from = `${left} + ${gaps[i]!.toFixed(3)}px`;
        const to = `min(100%, ${from} + ${width[i]})`;
        left = `${from} + ${width[i]}`;
        return (
          <span
            key={i}
            className={`lt-bar-part absolute inset-0 rounded-pill ${tone[i]}`}
            style={{ clipPath: `inset(0 calc(100% - ${to}) 0 calc(${from}) round 999px)` }}
          />
        );
      })}
    </div>
  );
}

/** A breakdown value as drawn: "−$37.56", "$0.00". Its box is as wide as the widest it can show, so it never moves. */
export function BreakdownValue({ value, widest }: { value: number; widest: number }) {
  const c = toCents(value) / 100;
  const text = c === 0 ? formatUsd(0) : formatLoss(c);
  const fade = useFadeOnChange<HTMLSpanElement>(text);
  return (
    <span className="lt-steady justify-items-end" data-widest={formatLoss(widest)} data-count>
      <span ref={fade}>{text}</span>
    </span>
  );
}
