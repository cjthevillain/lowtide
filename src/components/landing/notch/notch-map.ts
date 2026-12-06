/**
 * The notch's map: which landing section lights which link, and the numbers its behaviour runs on. Pure, so the unit
 * test covers it; Notch.tsx and useNotchSpy.ts do the drawing and the listening.
 */

/** The four links, as the page's own nav has them. "How we calculate" is a page of its own. */
export const NOTCH_LINKS = [
  { label: "How it works", hash: "#how-it-works" },
  { label: "Features", hash: "#features" },
  { label: "How we calculate", page: "/how" },
  { label: "Questions", hash: "#faq" },
] as const;
export const HOW_LINK = 2;

/**
 * A stretch of the landing, by its sections' test ids, in page order. `link` is the link it lights (null: none, the
 * pill fades out where it was); `label` is the phone island's words for it. The hero is no section of its own: the
 * island says "On this page" and shows no line.
 */
export type Zone = { ids: string[]; link: number | null; label: string; line: boolean };
export const ZONES: Zone[] = [
  { ids: ["s1"], link: null, label: "On this page", line: false },
  { ids: ["s2"], link: null, label: "What we found", line: true },
  { ids: ["s3", "s4"], link: 0, label: "How it works", line: true },
  { ids: ["s5", "s6", "s7"], link: 1, label: "Features", line: true },
  { ids: ["s8"], link: 2, label: "How we calculate", line: true },
  { ids: ["s9", "s11"], link: 3, label: "Questions", line: true },
];
export const NO_ZONE: Zone = { ids: [], link: null, label: "On this page", line: false };

/** The zone a link scrolls to (the first that lights it). */
export const zoneOfLink = (link: number): number => ZONES.findIndex((z) => z.link === link);

/** The notch shows once the page has scrolled past its own nav: 80 from 768 up, 68 on phones. */
export const WIDE_QUERY = "(min-width: 768px)";
export const showAfter = (wide: boolean) => (wide ? 80 : 68);

/** The reading line sits 40% down the viewport (the observer's root is that line). */
export const LINE = 0.4;
export const LINE_MARGIN = "-40% 0px -60% 0px";

/**
 * How far the reading line is through a stretch of the page, 0 to 1. `top` and `bottom` are the stretch's edges in
 * page coordinates. The line can never pass below `maxScroll + line`, so a stretch at the end of the page ends there:
 * the last one is full when the page is.
 */
export function progress(scrollY: number, viewH: number, maxScroll: number, top: number, bottom: number): number {
  const line = viewH * LINE;
  const end = Math.min(bottom, maxScroll + line);
  if (end <= top) return scrollY >= maxScroll ? 1 : 0;
  return Math.min(1, Math.max(0, (scrollY + line - top) / (end - top)));
}

/** On How we calculate the line follows the whole page. */
export const pageProgress = (scrollY: number, maxScroll: number) =>
  maxScroll > 0 ? Math.min(1, Math.max(0, scrollY / maxScroll)) : 0;

/** The island's width for a label: its padding, the mark, the gaps, the label, the chevron and the 1 px edges. */
export const islandWidth = (labelWidth: number) => Math.ceil(13 + 22 + 8 + labelWidth + 8 + 16 + 14 + 2);
