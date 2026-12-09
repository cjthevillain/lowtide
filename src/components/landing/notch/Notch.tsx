/**
 * The notch: a small glass bar that drops in at the top of the landing once its own nav has scrolled away. From 768 a
 * pill slides to the link for the section being read, with a 2 px line filling as you read through it; on phones it
 * is an island naming the section (NotchIsland.tsx), tapped for the links. Every link scrolls within the landing. The
 * page's own nav is untouched. While hidden it is inert and hidden from screen readers. Styles: notch.css.
 */
import { useCallback, useLayoutEffect, useRef, type MouseEvent, type RefObject } from "react";
import { NavConnect } from "../NavConnect";
import { SeaMark } from "../SeaParts";
import { NOTCH_LINKS, ZONES } from "./notch-map";
import { NotchIsland } from "./NotchIsland";
import { useNotchSpy } from "./useNotchSpy";

export function Notch() {
  const barLine = useRef<HTMLElement>(null);
  const islandLine = useRef<HTMLElement>(null);
  const menuLine = useRef<HTMLElement | null>(null);
  const lines = useCallback(
    () => [barLine.current, islandLine.current, menuLine.current].filter((e): e is HTMLElement => !!e),
    [],
  );
  const { on, zone, go, redraw } = useNotchSpy(lines);
  const z = ZONES[zone];
  const link = z?.link ?? null;
  const hasLine = !!z?.line;

  // A link scrolls in the page and the pill goes straight there.
  const onLink = (e: MouseEvent, i: number) => {
    if (go(i, NOTCH_LINKS[i]!.hash)) e.preventDefault();
  };

  return (
    <div className="nt" data-on={on ? "" : undefined} inert={!on} aria-hidden={on ? undefined : true}>
      <Bar link={link} hasLine={hasLine} lineRef={barLine} onLink={onLink} />
      <NotchIsland
        zone={zone}
        link={link}
        lineRef={islandLine}
        menuLineRef={menuLine}
        onLink={onLink}
        onMenu={redraw}
        shown={on}
      />
    </div>
  );
}

function Bar({
  link,
  hasLine,
  lineRef,
  onLink,
}: {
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

  return (
    <nav className="nt-bar nt-glass" aria-label="Sections">
      <a className="nt-mark" href="#main" aria-label="Back to top">
        <SeaMark size={24} />
      </a>
      <div className="nt-links">
        <span className="nt-pill" ref={pill} data-off="" aria-hidden="true">
          <span className="nt-prog" data-off={hasLine ? undefined : ""}>
            <i ref={lineRef} />
          </span>
        </span>
        {NOTCH_LINKS.map((l, i) => (
          <a
            key={l.label}
            ref={(el) => void (links.current[i] = el)}
            href={l.hash}
            aria-current={i === link ? "location" : undefined}
            onClick={(e) => onLink(e, i)}
          >
            {l.label}
          </a>
        ))}
      </div>
      <NavConnect className="sg-btn sg-btn-line nt-cta" testId="notch-connect" />
    </nav>
  );
}
