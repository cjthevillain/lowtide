/**
 * Focus after a move to another app page, so a keyboard or screen-reader visitor carries on from the new page and not
 * from the top of the document: the page's main heading (the first one on screen in #main: on a token page from
 * 1280 px, the side panel's), or, when the move says which, the holdings row a closed token panel was opened from.
 * Only a change of page counts (Check's steps change the query, not the page), and the landing keeps its own. A move
 * that keeps the focus where it is (a radio group's arrow keys, which open the next page) says so with `keepFocus`.
 */
import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";

declare module "@tanstack/history" {
  interface HistoryState {
    /** The token whose holdings row takes the focus on arrival (a token panel was closed). */
    focusRow?: string;
    /** The focus stays where the move left it. */
    keepFocus?: boolean;
  }
}

/** The app pages whose heading takes the focus on arrival. */
const FOCUSED_PAGES = /^\/(w|check|watch|how)(\/|$)/;
/** How long a page may take to draw its heading (its code or data still loading) before we stop looking. */
const LOOK_FOR_MS = 3000;

const onScreen = (el: Element) => el.getClientRects().length > 0;

function rowFor(mint: string): HTMLElement | null {
  const links = document.querySelectorAll<HTMLElement>(`#main a[href$="/t/${CSS.escape(mint)}"]`);
  return [...links].find(onScreen) ?? null;
}

function heading(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>("#main h1")].find(onScreen) ?? null;
}

/**
 * Focus the row (or else the heading) once it is on the page, looking each frame for up to LOOK_FOR_MS. A heading that
 * is drawn again as its data arrives (the token panel's) takes the focus again, unless the visitor has moved it on.
 */
function focusWhenThere(row: string | null): () => void {
  const until = performance.now() + LOOK_FOR_MS;
  let mine: HTMLElement | null = null;
  let frame = requestAnimationFrame(function look(now) {
    const active = document.activeElement;
    const free = !active || active === document.body;
    if (mine && !free && active !== mine) return; // the visitor moved on
    if (!mine || (!mine.isConnected && free)) {
      const el = (row && rowFor(row)) || heading();
      if (el) {
        if (el.tagName === "H1" && !el.hasAttribute("tabindex")) el.tabIndex = -1;
        el.focus({ preventScroll: el.tagName === "H1" });
        mine = el;
      }
    }
    if (now < until) frame = requestAnimationFrame(look);
  });
  return () => cancelAnimationFrame(frame);
}

/** Mounted once, at the root: every move to another app page puts the focus on that page. */
export function useRouteFocus(): void {
  const router = useRouter();
  useEffect(() => {
    let stop = () => {};
    const off = router.subscribe("onRendered", (e) => {
      if (!e.fromLocation || !e.pathChanged || !FOCUSED_PAGES.test(e.toLocation.pathname)) return;
      if (e.toLocation.state.keepFocus) return;
      stop();
      stop = focusWhenThere(e.toLocation.state.focusRow ?? null);
    });
    return () => {
      off();
      stop();
    };
  }, [router]);
}
