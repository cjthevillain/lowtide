/**
 * One ring from the live dot when fresh quotes land: the moment the person waited for after Refresh. A refresh notes
 * the snapshot it started from (and the page); when the label next shows live on that page with a newer snapshot, the
 * dot sends out one ring (details.css, .lt-ripple). Never on a first load, a recorded example, in light mode (the dot
 * does not breathe there either) or under reduced motion (the last two in CSS).
 *
 * The note lives outside the label: while a wallet refreshes, the label gives way to the progress line and comes back
 * as a new one once every quote is in.
 */
import { useEffect, useRef } from "react";

let refreshFrom: { path: string; at: string } | null = null;

export function useFreshRipple(at: string, live: boolean, refreshing: boolean) {
  const ring = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (refreshing) refreshFrom = { path: window.location.pathname, at };
  }, [refreshing, at]);
  useEffect(() => {
    const from = refreshFrom;
    const el = ring.current;
    if (refreshing || !live || !el || !from || from.path !== window.location.pathname) return;
    // The page may hold a second label for another layout, hidden: the one on screen plays the ring.
    if (!el.getClientRects().length) return;
    if (!(Date.parse(at) > Date.parse(from.at))) return;
    refreshFrom = null;
    el.setAttribute("data-ripple", at);
    el.classList.remove("lt-ripple-run");
    void el.offsetWidth; // a ring still running starts again
    el.classList.add("lt-ripple-run");
  }, [at, live, refreshing]);
  return ring;
}
