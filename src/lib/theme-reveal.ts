/**
 * The theme reveal: a new theme opens as a circle from the control that was pressed (styles.css, ::view-transition-new).
 * Before the transition starts, three custom properties go on <html>: --lt-vt-x and --lt-vt-y, the circle's centre in
 * viewport px, and --lt-vt-r, the radius that reaches the farthest corner.
 *
 * The centre: the control under the last press (a press in the last second, still on the page); with no press, the
 * focused element (a pick made with the keyboard); failing that, the top-right corner.
 */

const CONTROL = 'button, a, input, label, [role="radio"], [role="tab"], [role="switch"]';
const RECENT_MS = 1000;
let press: { el: Element; at: number } | null = null;

/** Remember the last press on the page (the capture phase, so every press counts). Returns the function that stops. */
export function watchPresses(): () => void {
  const onDown = (e: PointerEvent) => {
    if (e.target instanceof Element) press = { el: e.target, at: performance.now() };
  };
  document.addEventListener("pointerdown", onDown, true);
  return () => document.removeEventListener("pointerdown", onDown, true);
}

/** The radius from (x, y) to the farthest corner of a w × h viewport. */
export function revealRadius(x: number, y: number, w: number, h: number): number {
  return Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
}

function originElement(): Element | null {
  if (press && press.el.isConnected && performance.now() - press.at < RECENT_MS) {
    return press.el.closest(CONTROL) ?? press.el;
  }
  const f = document.activeElement;
  return f && f !== document.body && f !== document.documentElement ? f : null;
}

/** Put the reveal's centre and radius on <html>, for the transition about to start. */
export function setRevealOrigin(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  let x = w;
  let y = 0;
  const el = originElement();
  if (el) {
    const r = el.getBoundingClientRect();
    x = r.left + r.width / 2;
    y = r.top + r.height / 2;
  }
  press = null;
  const s = document.documentElement.style;
  s.setProperty("--lt-vt-x", `${Math.round(x)}px`);
  s.setProperty("--lt-vt-y", `${Math.round(y)}px`);
  s.setProperty("--lt-vt-r", `${Math.ceil(revealRadius(x, y, w, h))}px`);
}
