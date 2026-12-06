/**
 * The notch: a small glass bar that drops in at the top once the page's own nav has scrolled away (landing and How we
 * calculate). From 768 a pill slides to the link for the section being read, with a 2 px line filling as you read
 * through it; on phones it is an island naming the section (NotchIsland.tsx), tapped for the links. The page's own
 * nav is untouched. While hidden it is inert and hidden from screen readers. Styles: notch.css.
 */
import { useCallback, useLayoutEffect, useRef, type MouseEvent, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { NavConnect } from "../NavConnect";
import { SeaMark } from "../SeaParts";
import { HOW_LINK, NOTCH_LINKS, ZONES } from "./notch-map";
import { NotchIsland } from "./NotchIsland";
import { useNotchSpy, type NotchPage } from "./useNotchSpy";

export function Notch({ page = "landing" }: { page?: NotchPage }) {
  const barLine = useRef<HTMLElement>(null);
  const islandLine = useRef<HTMLElement>(null);
  const menuLine = useRef<HTMLElement | null>(null);
  const lines = useCallback(
    () => [barLine.current, islandLine.current, menuLine.current].filter((e): e is HTMLElement => !!e),
    [],
  );
  const { on, zone, go, redraw } = useNotchSpy(page, lines);
  const z = ZONES[zone];
  const link = page === "how" ? HOW_LINK : (z?.link ?? null);
  const hasLine = page === "how" || !!z?.line;

  // A hash link scrolls in the page (the pill goes straight there); elsewhere it is a plain link to the landing.
  const onLink = (e: MouseEvent, i: number) => {
    const target = NOTCH_LINKS[i]!;
    if (page !== "landing" || !("hash" in target)) return;
    if (go(i, target.hash)) e.preventDefault();
  };

  return (
    <div className="nt" data-on={on ? "" : undefined} inert={!on} aria-hidden={on ? undefined : true}>
      <Bar page={page} link={link} hasLine={hasLine} lineRef={barLine} onLink={onLink} />
      {page === "landing" ? (
        <NotchIsland
          zone={zone}
          link={link}
          lineRef={islandLine}
          menuLineRef={menuLine}
          onLink={onLink}
          onMenu={redraw}
          shown={on}
        />
      ) : null}
    </div>
  );
}

function Bar({
  page,
  link,
  hasLine,
  lineRef,
  onLink,
}: {
  page: NotchPage;
  link: number | null;
  hasLine: boolean;
  lineRef: RefObject<HTMLElement | null>;
  onLink: (e: MouseEvent, i: number) => void;
}) {
  const pill = useRef<HTMLSpanElement>(null);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);

  // The pill takes the current link's own box. Coming back from "none" it is put in place first, with no slide, and
  // then fades and scales in where it is.
  useLayoutEffect(() => {
    const p = pill.current;
    const a = link === null ? null : links.current[link];
    if (!p) return;
    if (!a) {
      p.setAttribute("data-off", "");
      return;
    }
    const place = () => {
      p.style.setProperty("--x", `${a.offsetLeft}px`);
      p.style.setProperty("--w", `${a.offsetWidth}px`);
    };
    if (p.hasAttribute("data-off")) {
      p.setAttribute("data-still", "");
      place();
      void p.offsetWidth;
      p.removeAttribute("data-off");
      requestAnimationFrame(() => p.removeAttribute("data-still"));
    } else place();
    // The links' widths change when the font arrives.
    let live = true;
    void document.fonts?.ready.then(() => live && place());
    return () => {
      live = false;
    };
  }, [link]);

  const current = (i: number) => (i === link ? (page === "how" ? "page" : "location") : undefined);
  return (
    <nav className="nt-bar nt-glass" aria-label="Sections">
      {page === "landing" ? (
        <a className="nt-mark" href="#main" aria-label="Back to top">
          <SeaMark size={24} />
        </a>
      ) : (
        <Link className="nt-mark" to="/" aria-label="Lowtide home">
          <SeaMark size={24} />
        </Link>
      )}
      <div className="nt-links">
        <span className="nt-pill" ref={pill} data-off="" aria-hidden="true">
          <span className="nt-prog" data-off={hasLine ? undefined : ""}>
            <i ref={lineRef} />
          </span>
        </span>
        {NOTCH_LINKS.map((l, i) =>
          "hash" in l ? (
            <a
              key={l.label}
              ref={(el) => void (links.current[i] = el)}
              href={page === "landing" ? l.hash : `/${l.hash}`}
              aria-current={current(i)}
              onClick={(e) => onLink(e, i)}
            >
              {l.label}
            </a>
          ) : (
            <Link key={l.label} ref={(el) => void (links.current[i] = el)} to={l.page} aria-current={current(i)}>
              {l.label}
            </Link>
          ),
        )}
      </div>
      <NavConnect className="sg-btn sg-btn-ink nt-cta" testId="notch-connect" />
    </nav>
  );
}
