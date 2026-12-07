/**
 * The gap card and Holdings list the same tokens: hover (or keyboard focus on) a row in one and the matching row in
 * the other lights up with it. Rows match by mint (`data-mints`, space-separated): the merged "+3" row lights all its
 * tokens' rows, and any of them lights the merged row. Only where both cards are on screen and the device can hover
 * (from 1024 px); a pair needs one row in each card, else nothing lights. Visual only: the rows get `data-lit` and
 * styles.css does the rest (no scrolling, no change for assistive tech).
 */
import { useEffect } from "react";

const QUERY = "(hover: hover) and (min-width: 64rem)";
const ROW = '[data-testid="gap-row"][data-mints], [data-testid="holding-row"][data-mints]';

const mintsOf = (el: Element) => (el.getAttribute("data-mints") ?? "").split(" ").filter(Boolean);

/** Shown: not in the gap card's hidden view (it keeps its place but is invisible). */
const shown = (el: Element) => getComputedStyle(el).visibility !== "hidden";

/** The rows to light for a hovered or focused row: its matches in both cards, or none without a pair. */
export function linkedRows(from: Element, all: Element[]): Element[] {
  const mints = new Set(mintsOf(from));
  const hits = all.filter((el) => mintsOf(el).some((m) => mints.has(m)));
  const cards = new Set(hits.map((el) => el.getAttribute("data-testid")));
  return cards.size === 2 ? hits : [];
}

export function useLinkedHover(): void {
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    let source: Element | null = null;
    let lit: Element[] = [];
    const light = (row: Element | null) => {
      if (row === source) return;
      source = row;
      lit.forEach((el) => el.removeAttribute("data-lit"));
      lit = [];
      if (!row || !mq.matches) return;
      lit = linkedRows(row, [...document.querySelectorAll(ROW)].filter(shown));
      lit.forEach((el) => el.setAttribute("data-lit", ""));
    };
    const rowOf = (t: EventTarget | null) => (t instanceof Element ? t.closest(ROW) : null);
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "touch") light(rowOf(e.target));
    };
    const onLeave = () => light(null);
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target;
      light(t instanceof Element && t.matches(":focus-visible") ? rowOf(t) : null);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!rowOf(e.relatedTarget)) light(null);
    };
    const root = document.documentElement;
    document.addEventListener("pointerover", onOver);
    root.addEventListener("pointerleave", onLeave);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    mq.addEventListener("change", onLeave);
    return () => {
      light(null);
      document.removeEventListener("pointerover", onOver);
      root.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      mq.removeEventListener("change", onLeave);
    };
  }, []);
}
