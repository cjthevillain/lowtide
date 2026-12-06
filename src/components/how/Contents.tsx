/**
 * "On this page": a sticky column from 1280 px, a sticky row of chips below. The item for the section in view is the
 * current one (aria-current), worked out from the scroll; when the chips overflow the row, it slides to keep that one
 * in sight and fades at the right edge.
 */
import { useEffect, useRef, useState } from "react";
import { motionOn } from "@/components/landing/sea-motion";

export const SECTIONS: { id: string; title: string; short: string }[] = [
  { id: "example", title: "A worked example", short: "Example" },
  { id: "numbers", title: "What each number means", short: "Numbers" },
  { id: "sources", title: "Where the numbers come from", short: "Sources" },
  { id: "status-words", title: "Status words", short: "Status words" },
  { id: "freshness", title: "Freshness", short: "Freshness" },
  { id: "missing", title: "Missing data and disagreements", short: "Missing data" },
  { id: "limits", title: "Limits", short: "Limits" },
];

/** A section counts as in view once its top is this far down the screen or higher. */
const LINE = 0.35;

function current(): string {
  const H = window.innerHeight;
  const doc = document.documentElement;
  // At the very end the last section is the one in view, even when its top cannot reach the line.
  if (window.scrollY + H >= doc.scrollHeight - 2) return SECTIONS[SECTIONS.length - 1]!.id;
  let on = SECTIONS[0]!.id;
  for (const s of SECTIONS) {
    const el = document.getElementById(s.id);
    if (el && el.getBoundingClientRect().top <= H * LINE) on = s.id;
  }
  return on;
}

export function Contents() {
  const [on, setOn] = useState(SECTIONS[0]!.id);
  const [overflow, setOverflow] = useState(false);
  const row = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setOn(current());
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // Whether the chips run past the row (the column, from 1280 px, never does).
  useEffect(() => {
    const list = row.current;
    if (!list) return;
    const check = () => setOverflow(list.scrollWidth > list.clientWidth + 1);
    check();
    const watch = new ResizeObserver(check);
    watch.observe(list);
    return () => watch.disconnect();
  }, []);

  // The chip row (below 1280 px) slides so the current chip is in sight, with 16 px to spare at the left.
  useEffect(() => {
    const list = row.current;
    if (!list || list.scrollWidth <= list.clientWidth) return;
    const chip = list.querySelector<HTMLElement>(`[data-id="${on}"]`);
    if (!chip) return;
    const left = chip.offsetLeft - 16;
    const right = chip.offsetLeft + chip.offsetWidth + 48 - list.clientWidth;
    const to = list.scrollLeft > left ? left : list.scrollLeft < right ? right : null;
    if (to !== null) list.scrollTo({ left: Math.max(0, to), behavior: motionOn() ? "smooth" : "auto" });
  }, [on]);

  return (
    <nav
      className="hw-toc"
      aria-label="On this page"
      data-testid="how-contents"
      data-overflow={overflow ? "" : undefined}
    >
      <p className="hw-toc-label" aria-hidden="true">
        On this page
      </p>
      <ul ref={row}>
        {SECTIONS.map((s) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              data-id={s.id}
              aria-current={on === s.id ? "location" : undefined}
              onClick={() => setOn(s.id)}
            >
              <span className="hw-toc-long">{s.title}</span>
              <span className="hw-toc-short">{s.short}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
