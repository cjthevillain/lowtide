/**
 * The app's motion curves as functions of time (0 to 1), for motion driven from script, and as CSS strings for the
 * Web Animations API. They match the CSS curves of the same name.
 *  - ebb: starts slowly, like water starting to pull back, then a long settle. Only for the tide going out.
 *  - settle: things arriving (the app's existing curve).
 *  - glide: fades and small moves.
 */

export type Ease = (t: number) => number;

/** A cubic-bezier curve (x1, y1, x2, y2) as an easing function. */
export function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const x = (u: number) => ((ax * u + bx) * u + cx) * u;
  const dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // Newton steps, then halving if the slope is too flat to trust.
    let u = t;
    for (let i = 0; i < 6; i++) {
      const err = x(u) - t;
      if (Math.abs(err) < 1e-6) return ((ay * u + by) * u + cy) * u;
      const d = dx(u);
      if (Math.abs(d) < 1e-6) break;
      u -= err / d;
    }
    let lo = 0;
    let hi = 1;
    u = t;
    for (let i = 0; i < 30; i++) {
      if (x(u) < t) lo = u;
      else hi = u;
      u = (lo + hi) / 2;
    }
    return ((ay * u + by) * u + cy) * u;
  };
}

export const EBB_CSS = "cubic-bezier(0.45, 0, 0.15, 1)";
export const SETTLE_CSS = "cubic-bezier(0.2, 0.8, 0.2, 1)";
export const GLIDE_CSS = "cubic-bezier(0.4, 0, 0.2, 1)";

export const ebb = bezier(0.45, 0, 0.15, 1);
export const settle = bezier(0.2, 0.8, 0.2, 1);
export const glide = bezier(0.4, 0, 0.2, 1);

/** Clamp to 0 to 1. */
export const unit = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
