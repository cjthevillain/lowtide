/**
 * The sell slider: one step per quoted sale size of the exit-door curve, spaced equally by index (the small sizes
 * would bunch up on a dollar scale). The thumb follows a finger or mouse 1:1 while it drags and the size under it is
 * the nearest step, live; on release it settles onto that step. Every number it shows is that step's own quote.
 *
 * The thumb and the fill are moved by writing their styles directly while a pointer drags, so a drag costs a React
 * render only when it crosses into another step. Keyboard: arrows one step, PageUp and PageDown four, Home the first
 * size, End all of it.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { CurvePoint, ExitDoor } from "@/contracts/client";
import { useReducedMotion } from "../ui/motion";
import { useMeasure } from "../ui/useMeasure";
import { CLEAN_SALE } from "../data/clean-sale";
import {
  doorStep,
  keepWords,
  nearestStep,
  stepAmount,
  stepForKey,
  stepName,
  stepValueText,
  ticksOf,
  zoneOf,
  type Zone,
} from "./sale-steps";

/** The steps' inset from each side of the box: the thumb's centre reaches both ends. */
const INSET = 14;
/** The rail (and the band and the fill on it) reaches this far past the first and the last step, so the end dots sit
 * inside its round caps instead of on them. Half the rail's height: step 0's dot is centred in the fill's cap. */
const OVERHANG = 3;
/** Where step `frac` (0 to 1) sits on the rail, as a CSS length. */
const onRail = (frac: number) => `calc(${OVERHANG}px + ${frac} * (100% - ${2 * OVERHANG}px))`;
const DOOR_LABEL_HALF = 36;

const CHIP: Record<Zone, string> = {
  in: "bg-accent-tint text-accent",
  out: "bg-warn-tint text-warn",
  none: "bg-down-tint text-down",
  na: "bg-surface-2 text-fg-2",
};

const POP: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.8)" }, { transform: "scale(1)" }];

export function SaleSlider({
  points,
  door,
  value,
  symbol,
  decimals,
  ring,
  onPreview,
  onCommit,
  onDrag,
}: {
  points: CurvePoint[];
  door: ExitDoor;
  /** The step shown (the committed size, or the one under a dragging finger or the chart's scrub). */
  value: number;
  symbol: string;
  decimals: number;
  /** The colour of the surface the thumb sits on (its 4 px ring). */
  ring: string;
  /** The step under a dragging pointer, live; null when the drag ends. */
  onPreview: (i: number | null) => void;
  /** Keep a step (release, tap, key). */
  onCommit: (i: number) => void;
  onDrag: (dragging: boolean) => void;
}) {
  const reduce = useReducedMotion();
  const [measure, width] = useMeasure<HTMLDivElement>(358);
  const box = useRef<HTMLDivElement | null>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const dots = useRef<(HTMLSpanElement | null)[]>([]);
  const drag = useRef<{ at: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  // Nothing glides into place: on arrival and on a resize, the thumb and the fill are placed with their transitions
  // off (still until the width they were placed at has been drawn), and the transitions come back the frame after.
  const [drawnAt, setDrawnAt] = useState<number | null>(null);
  const still = drawnAt !== width;
  useLayoutEffect(() => {
    let next = 0;
    const first = requestAnimationFrame(() => {
      next = requestAnimationFrame(() => setDrawnAt(width));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(next);
    };
  }, [width]);

  const last = points.length - 1;
  const track = Math.max(0, width - 2 * INSET);
  const fracOf = (i: number) => (last > 0 ? i / last : 1);
  const point = points[value]!;
  const zone = zoneOf(point);
  const doorAt = doorStep(points, door);
  // The fill is accent inside the door, warn past it and down where nobody buys; a failed quote keeps the side it is on.
  const fillZone = zone === "none" ? "none" : zone === "in" || (zone === "na" && value <= doorAt) ? "in" : "out";
  const fillColour = fillZone === "in" ? "bg-accent" : fillZone === "out" ? "bg-warn" : "bg-down";

  const place = (frac: number) => {
    if (thumb.current) thumb.current.style.transform = `translateX(${frac * track}px)`;
    if (fill.current) fill.current.style.width = `${frac * track + 2 * OVERHANG}px`;
  };
  // At rest (and on release), the thumb sits on its step; a drag places it itself.
  useLayoutEffect(() => {
    if (!drag.current) place(fracOf(value));
  });

  const fracAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const span = r.width - 2 * INSET;
    return span > 0 ? Math.min(1, Math.max(0, (clientX - r.left - INSET) / span)) : 0;
  };
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const f = fracAt(e.clientX);
    place(f);
    const i = nearestStep(f, points.length);
    if (drag.current && i !== drag.current.at) {
      drag.current.at = i;
      if (!reduce) dots.current[i]?.animate?.(POP, { duration: 160, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      // A detent the hand can feel, on Android only (iOS and desktops have no vibration).
      if (e.pointerType === "touch" && /Android/i.test(navigator.userAgent)) navigator.vibrate?.(4);
      onPreview(i);
    }
    return i;
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { at: -1 };
    setDragging(true);
    onDrag(true);
    follow(e);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) follow(e);
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const i = nearestStep(fracAt(e.clientX), points.length);
    drag.current = null;
    setDragging(false);
    onDrag(false);
    onCommit(i);
    onPreview(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = stepForKey(e.key, value, points.length);
    if (to === null) return;
    e.preventDefault();
    if (to !== value) onCommit(to);
  };

  const doorLabel = doorAt >= 0 && doorAt < last;
  const doorX = INSET + fracOf(Math.max(0, doorAt)) * track;
  const ticks = ticksOf(points, doorAt);
  const name = stepName(points, value);

  return (
    <div className="flex flex-col gap-2" data-testid="sale-slider" data-zone={zone}>
      <div className="flex min-h-7 items-center justify-between gap-3" aria-hidden>
        <span className="min-w-0 truncate text-callout text-fg-2" data-testid="sale-size">
          <span className="font-regular text-fg-1">{name}</span> · {stepAmount(point, decimals, symbol)}
        </span>
        <span
          className={`inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-pill px-2.5 text-footnote font-semibold transition-[background-color,color] duration-[160ms] ${CHIP[zone]}`}
          data-testid="keep-chip"
          data-zone={zone}
        >
          {keepWords(point)}
        </span>
      </div>
      <div
        ref={(el) => {
          box.current = el;
          return measure(el);
        }}
        className="lt-sale-box relative h-[60px] cursor-pointer rounded-tile"
        role="slider"
        tabIndex={0}
        aria-label={`How much of your ${symbol} to sell`}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={value}
        aria-valuetext={stepValueText(points, value, decimals, symbol)}
        data-drag={dragging ? "" : undefined}
        data-still={still ? "" : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={onKeyDown}
      >
        {doorLabel ? (
          <>
            <span
              aria-hidden
              className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-footnote font-regular text-accent"
              style={{ left: Math.min(Math.max(doorX, DOOR_LABEL_HALF), width - DOOR_LABEL_HALF) }}
              data-testid="exit-door-label"
            >
              {CLEAN_SALE}
            </span>
            <span aria-hidden className="absolute top-[18px] h-2 w-px bg-accent-line" style={{ left: doorX }} />
          </>
        ) : null}
        <span
          aria-hidden
          className="absolute inset-x-[11px] top-[34px] h-1.5 rounded-pill bg-surface-3"
          data-testid="sale-rail"
        >
          {doorAt >= 0 ? (
            <span
              className="absolute -top-1 left-0 h-3.5 rounded-pill bg-accent-glow"
              style={{ width: doorAt >= last ? "100%" : onRail(fracOf(doorAt)) }}
              data-testid="exit-door-band"
            />
          ) : null}
          <span
            ref={fill}
            className={`lt-sale-move absolute inset-y-0 left-0 rounded-pill ${fillColour}`}
            data-testid="sale-fill"
          />
          {points.map((p, k) => (
            <span
              key={k}
              ref={(el) => {
                dots.current[k] = el;
              }}
              className={`absolute top-px -ml-0.5 size-1 rounded-pill ${
                p.outcome === "error"
                  ? "bg-transparent shadow-[inset_0_0_0_1px_var(--color-fg-3)]"
                  : k <= value
                    ? "bg-bg opacity-90"
                    : "bg-fg-3 opacity-55"
              }`}
              style={{ left: onRail(fracOf(k)) }}
              data-step={k}
            />
          ))}
        </span>
        <span
          ref={thumb}
          aria-hidden
          className="lt-sale-move absolute left-0 top-[23px] size-7 rounded-pill bg-fg-1"
          style={{ boxShadow: `0 0 0 4px ${ring}, 0 2px 8px rgb(0 0 0 / 0.18)` }}
          data-testid="sale-thumb"
        />
      </div>
      <div aria-hidden className="relative h-4 text-footnote text-fg-3">
        {ticks.map((t, k) => (
          <span
            key={t.at}
            className={`absolute top-0 whitespace-nowrap ${k === 0 ? "left-0" : k === ticks.length - 1 ? "right-0" : "-translate-x-1/2"}`}
            style={k === 0 || k === ticks.length - 1 ? undefined : { left: INSET + fracOf(t.at) * track }}
          >
            {t.text}
          </span>
        ))}
      </div>
    </div>
  );
}
