/**
 * The notch's eyes: whether it shows (scrolled past the page's own nav), which zone the reading line is in (one
 * IntersectionObserver whose root is the line 40% down the viewport) and how far through it (written every frame
 * straight to the line elements, as a scaleX: no React render and no layout work per frame).
 *
 * A tapped link wins until the scroll it started ends (scrollend, or 150 ms after the last scroll event), so the pill
 * goes straight to it and the spy ignores the sections it passes. On How we calculate there are no zones: its link is
 * always current and the line follows the whole page.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LINE_MARGIN, WIDE_QUERY, ZONES, pageProgress, progress, showAfter, zoneOfLink } from "./notch-map";

export type NotchPage = "landing" | "how";
const SETTLE_MS = 150;

const sectionsOf = (ids: string[]) =>
  ids.map((id) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)).filter((e): e is HTMLElement => !!e);

export function useNotchSpy(page: NotchPage, lines: () => Iterable<HTMLElement>) {
  const [on, setOn] = useState(false);
  // The zone under the reading line (-1: none yet), and the zone a tapped link is heading for.
  const [seen, setSeen] = useState(-1);
  const [locked, setLocked] = useState<number | null>(null);
  const zone = page === "how" ? -1 : (locked ?? seen);
  const zoneRef = useRef(zone);
  const linesRef = useRef(lines);
  const askRef = useRef(() => {});
  useLayoutEffect(() => {
    zoneRef.current = zone;
    linesRef.current = lines;
  });
  const lockTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Every frame with a scroll: show or hide, and the line.
  useEffect(() => {
    const wide = window.matchMedia(WIDE_QUERY);
    let raf = 0;
    const frame = () => {
      raf = 0;
      const y = window.scrollY;
      setOn(y > showAfter(wide.matches));
      const max = document.documentElement.scrollHeight - window.innerHeight;
      let p = 0;
      if (page === "how") p = pageProgress(y, max);
      else {
        const z = ZONES[zoneRef.current];
        const els = z ? sectionsOf(z.ids) : [];
        if (els.length) {
          const top = els[0]!.getBoundingClientRect().top + y;
          const bottom = els[els.length - 1]!.getBoundingClientRect().bottom + y;
          p = progress(y, window.innerHeight, max, top, bottom);
        }
      }
      for (const el of linesRef.current()) el.style.transform = `scaleX(${p})`;
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    askRef.current = ask;
    ask();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    wide.addEventListener("change", ask);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      wide.removeEventListener("change", ask);
    };
  }, [page]);

  // A new zone redraws its line at once, scroll or not.
  useEffect(() => askRef.current(), [zone]);

  // The zone under the reading line.
  useEffect(() => {
    if (page === "how") return;
    const zoneOf = new Map<Element, number>();
    ZONES.forEach((z, i) => sectionsOf(z.ids).forEach((el) => zoneOf.set(el, i)));
    const crossing = new Set<number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const i = zoneOf.get(e.target)!;
          if (e.isIntersecting) crossing.add(i);
          else crossing.delete(i);
        }
        // Where two touch at the line, the lower one has just come in.
        if (crossing.size) setSeen(Math.max(...crossing));
      },
      { rootMargin: LINE_MARGIN, threshold: 0 },
    );
    zoneOf.forEach((_, el) => io.observe(el));
    return () => io.disconnect();
  }, [page]);

  // A tapped link holds until its scroll settles.
  const unlockLater = useCallback(() => {
    clearTimeout(lockTimer.current);
    lockTimer.current = setTimeout(() => setLocked(null), SETTLE_MS);
  }, []);
  useEffect(() => {
    if (locked === null) return;
    const end = () => {
      clearTimeout(lockTimer.current);
      setLocked(null);
    };
    window.addEventListener("scroll", unlockLater, { passive: true });
    window.addEventListener("scrollend", end);
    return () => {
      window.removeEventListener("scroll", unlockLater);
      window.removeEventListener("scrollend", end);
    };
  }, [locked, unlockLater]);
  useEffect(() => () => clearTimeout(lockTimer.current), []);

  /** Scroll to a link's section: smooth, or a jump under reduced motion. The pill goes straight there. */
  const go = useCallback(
    (link: number, hash: string) => {
      const target = document.querySelector(hash);
      if (!target) return false;
      setLocked(zoneOfLink(link));
      unlockLater();
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
      return true;
    },
    [unlockLater],
  );

  /** Draw the line again now (a line element has just come into the page). */
  const redraw = useCallback(() => askRef.current(), []);

  return { on, zone, go, redraw };
}
