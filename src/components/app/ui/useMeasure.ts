import { useCallback, useState } from "react";

/**
 * The width of an element, kept up to date (charts draw at real pixels so their labels stay sharp).
 *
 * The element is read as soon as it is attached, before the first paint (a state update from a ref callback is
 * applied before the browser paints), and again on every resize. Whole pixels, rounded down, so a drawing never ends
 * up a fraction wider than its box.
 *
 * Charts draw into an SVG whose CSS box is always 100% of the measured element (`chartSvgBox`); only the viewBox follows
 * this width. The box must never take its size from the SVG: a width attribute on an outer <svg> is its CSS width, so
 * it lags behind the viewBox (reduced motion turns every change into a 0.01 ms transition, the drawing then sits
 * centred in a box of the old width) and it holds its parents open.
 */
export function useMeasure<T extends HTMLElement>(
  fallback: number,
): [(el: T | null) => (() => void) | undefined, number] {
  const [width, setWidth] = useState(fallback);
  const ref = useCallback((el: T | null) => {
    if (!el) return;
    const read = (w: number) => {
      const v = Math.floor(w);
      if (v > 0) setWidth(v);
    };
    read(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => read(entry?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/**
 * The props that size a chart's SVG: the box is the measured element's full width and `height` tall; the drawing is
 * `width` x `height` user units, pinned to the top left (if the width is one frame behind a resize, the drawing is
 * scaled to fit, never moved or drawn past the box).
 */
export const chartSvgBox = (width: number, height: number) =>
  ({
    viewBox: `0 0 ${width} ${height}`,
    preserveAspectRatio: "xMinYMin meet",
    style: { width: "100%", height },
  }) as const;
