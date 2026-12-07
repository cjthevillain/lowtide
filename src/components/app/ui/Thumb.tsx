/**
 * The sliding selection of a segmented control or a two-way tab switch: one pill behind the options that slides to
 * the chosen one (240 ms, settle, on transform and width; styles in details.css). It is placed from the checked
 * option (aria-checked or aria-selected) in its track: on a new pick it slides; on first paint, when it first appears
 * and when the layout changes (fonts, a resize) it is simply put there. With nothing chosen there is no thumb. The
 * track must be `relative`, with its options above the thumb (`relative z-[1]`).
 */
import { useLayoutEffect, useRef } from "react";

const CHECKED = ':scope > [aria-checked="true"], :scope > [aria-selected="true"]';

export function Thumb({ at, className }: { at: string | null; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const thumb = ref.current;
    const track = thumb?.parentElement;
    if (!thumb || !track) return;
    place(thumb, track, true);
    // A layout change puts it there; one that comes with a pick (a label turning semibold) keeps the slide going.
    const watch = new ResizeObserver(() => place(thumb, track, thumb.getAnimations().length === 0));
    watch.observe(track);
    for (const el of track.children) if (el !== thumb) watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useLayoutEffect(() => {
    const thumb = ref.current;
    if (thumb?.parentElement) place(thumb, thumb.parentElement, false);
  }, [at]);
  return <span ref={ref} aria-hidden className={`lt-thumb ${className}`} data-testid="thumb" />;
}

/** Put the thumb under the checked option; `still` (or a thumb that was hidden) places it without sliding. */
function place(thumb: HTMLElement, track: HTMLElement, still: boolean) {
  const on = track.querySelector<HTMLElement>(CHECKED);
  if (!on) {
    thumb.removeAttribute("data-on");
    return;
  }
  const x = `translateX(${on.offsetLeft}px)`;
  const w = `${on.offsetWidth}px`;
  if (thumb.style.transform === x && thumb.style.width === w && thumb.hasAttribute("data-on")) return;
  const jump = still || !thumb.hasAttribute("data-on");
  if (jump) thumb.setAttribute("data-still", "");
  thumb.style.transform = x;
  thumb.style.width = w;
  thumb.setAttribute("data-on", "");
  if (jump) {
    void thumb.offsetWidth; // the jump lands with transitions off; the next move slides
    thumb.removeAttribute("data-still");
  }
}
