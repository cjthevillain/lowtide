/**
 * The notch on phones (under 768, landing only): an island naming the section being read ("On this page" in the
 * hero), with the same reading line. The whole island is one button; it opens a menu with the four links, the theme
 * button and Connect wallet. The menu takes the focus (the current row), keeps Tab inside, and closes on Esc, its
 * close button or a tap on the scrim, handing the focus back to the island. It is only in the page while open, so
 * its buttons never double the nav's.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from "react";
import { Link } from "@tanstack/react-router";
import { NavConnect } from "../NavConnect";
import { SeaMark } from "../SeaParts";
import { ThemeButton } from "../ThemeButton";
import { NOTCH_LINKS, NO_ZONE, ZONES, islandWidth } from "./notch-map";

const CLOSE_MS = 240;
const SWAP_MS = 200;
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Chevron() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

type Label = { id: number; text: string; phase: "idle" | "in" | "out" };

/**
 * The label, swapped with a short move: the old one up and out, the new one in from below. A quick run of changes
 * (a jump across several sections) cancels the frames of the swaps it overtakes, so only the newest label settles.
 */
function useLabels(text: string) {
  const [labels, setLabels] = useState<Label[]>([{ id: 0, text, phase: "idle" }]);
  const last = useRef({ id: 0, text });
  useEffect(() => {
    if (last.current.text === text) return;
    const id = last.current.id + 1;
    last.current = { id, text };
    const frames: number[] = [];
    const frame = (f: () => void) => frames.push(requestAnimationFrame(f));
    frame(() => {
      setLabels((ls) => [...ls.map((l) => ({ ...l, phase: "out" as const })), { id, text, phase: "in" }]);
      frame(() =>
        frame(() => setLabels((ls) => ls.map((l) => (l.id === id && l.phase === "in" ? { ...l, phase: "idle" } : l)))),
      );
    });
    const t = setTimeout(() => setLabels((ls) => ls.filter((l) => l.phase !== "out")), SWAP_MS + 32);
    return () => {
      frames.forEach(cancelAnimationFrame);
      clearTimeout(t);
    };
  }, [text]);
  return labels;
}

export function NotchIsland({
  zone,
  link,
  lineRef,
  menuLineRef,
  onLink,
  onMenu,
  shown,
}: {
  zone: number;
  link: number | null;
  lineRef: RefObject<HTMLElement | null>;
  menuLineRef: RefObject<HTMLElement | null>;
  onLink: (e: MouseEvent, i: number) => void;
  /** The menu is in the page: its row's line needs drawing. */
  onMenu: () => void;
  shown: boolean;
}) {
  const z = ZONES[zone] ?? NO_ZONE;
  const labels = useLabels(z.label);
  const island = useRef<HTMLButtonElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Open: in the page, then in view (next frame), the focus on the current row. Close: out of view, then, once its
  // move is over, out of the page.
  const [open, setOpen] = useState(false);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const shut = () => {
    setOpen(false);
    setEntered(false);
    setClosing(true);
  };
  // The notch hides (scrolled back to the top): the menu goes too.
  const [wasShown, setWasShown] = useState(shown);
  if (shown !== wasShown) {
    setWasShown(shown);
    if (!shown && open) shut();
  }

  // The island's width follows its label.
  useLayoutEffect(() => {
    const m = measure.current;
    if (m) island.current?.style.setProperty("--iw", `${islandWidth(m.getBoundingClientRect().width)}px`);
  }, [z.label]);

  useEffect(() => {
    if (!open) return;
    onMenu();
    const raf = requestAnimationFrame(() => {
      setEntered(true);
      const m = menu.current;
      (m?.querySelector<HTMLElement>('[aria-current="location"]') ?? m?.querySelector<HTMLElement>("a"))?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [open, onMenu]);
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(() => setClosing(false), reduced() ? 120 : CLOSE_MS);
    return () => clearTimeout(t);
  }, [closing]);

  const close = (refocus = true) => {
    shut();
    if (refocus) island.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") return close();
    if (e.key !== "Tab") return;
    const all = [...(menu.current?.querySelectorAll<HTMLElement>("a, button") ?? [])];
    const first = all[0];
    const last = all[all.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
  };

  return (
    <>
      <button
        ref={island}
        type="button"
        className="nt-isl nt-glass"
        aria-expanded={open}
        aria-controls="nt-menu"
        aria-label={`On this page: ${z.label}`}
        onClick={() => {
          setClosing(false);
          setOpen(true);
        }}
      >
        <SeaMark size={22} />
        <span className="nt-lab" aria-hidden="true">
          {labels.map((l) => (
            <span key={l.id} data-phase={l.phase}>
              {l.text}
            </span>
          ))}
        </span>
        <span className="nt-measure" ref={measure} aria-hidden="true">
          {z.label}
        </span>
        <span className="nt-chev">
          <Chevron />
        </span>
        <span className="nt-prog" data-off={z.line ? undefined : ""} aria-hidden="true">
          <i ref={lineRef} />
        </span>
      </button>
      {open || closing ? (
        <>
          <div className="nt-scrim" data-on={entered ? "" : undefined} onClick={() => close()} aria-hidden="true" />
          <div
            ref={menu}
            id="nt-menu"
            className="nt-menu nt-glass"
            data-on={entered ? "" : undefined}
            role="dialog"
            aria-modal="true"
            aria-label="On this page"
            onKeyDown={onKey}
          >
            <div className="nt-menu-head">
              <SeaMark size={22} />
              <b>On this page</b>
              <button type="button" className="nt-x" aria-label="Close" onClick={() => close()}>
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <nav className="nt-rows" aria-label="Sections">
              {NOTCH_LINKS.map((l, i) => {
                const here = i === link;
                const line = here ? (
                  <span className="nt-prog" aria-hidden="true">
                    <i ref={menuLineRef} />
                  </span>
                ) : null;
                return "hash" in l ? (
                  <a
                    key={l.label}
                    href={l.hash}
                    aria-current={here ? "location" : undefined}
                    onClick={(e) => {
                      close(false);
                      onLink(e, i);
                    }}
                  >
                    {l.label}
                    {line}
                  </a>
                ) : (
                  <Link key={l.label} to={l.page} aria-current={here ? "location" : undefined}>
                    {l.label}
                    {line}
                  </Link>
                );
              })}
            </nav>
            <div className="nt-menu-end">
              <ThemeButton />
              <NavConnect className="sg-btn sg-btn-ink" testId="notch-menu-connect" />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
