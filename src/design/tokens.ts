/**
 * A · Midnight v2 design tokens as data. src/styles.css is the source for CSS; this file mirrors it for code that
 * needs numbers (charts, the gauge, the /lab/tokens page and the contrast test). Change both together.
 */

/** Dark pill fills are this share of their colour over whatever is behind (a page, a card or a sheet). */
export const TINT_SHARE = 10;
const tint = (hex: string) => `color-mix(in srgb, ${hex} ${TINT_SHARE}%, transparent)`;

export const colors = {
  bg: "#000000",
  "surface-1": "#0E0E10",
  "surface-2": "#17171A",
  "surface-3": "#222226",
  hairline: "#26262B",
  control: "#6A6A73",
  "fg-1": "#F4F4F6",
  "fg-2": "#A6A6AE",
  "fg-3": "#8E8E97",
  "fg-dim": "#6E6E78",
  accent: "#62E0FF",
  up: "#5BE39A",
  down: "#FF8585",
  warn: "#FFC55C",
  "up-tint": tint("#5BE39A"),
  "warn-tint": tint("#FFC55C"),
  "down-tint": tint("#FF8585"),
  "accent-tint": tint("#62E0FF"),
  pressed: "#C9C9CE",
  "on-light": "#000000",
} as const;
export type ColorToken = keyof typeof colors;

/**
 * The light theme: the same names with light values, block b in styles.css. On light, `on-light`
 * keeps its name and means "text on a filled button" (white on the ink fill). Worst-case contrast is on surface-3.
 */
export const lightColors: Record<ColorToken, string> = {
  bg: "#FAFAF7",
  "surface-1": "#F2F2EE",
  "surface-2": "#EAEAE5",
  "surface-3": "#E1E1DC",
  hairline: "#DCDCD6",
  control: "#767B86",
  "fg-1": "#101114",
  "fg-2": "#3B3F49",
  "fg-3": "#5B606C",
  "fg-dim": "#80858F",
  accent: "#086A86",
  up: "#13713F",
  down: "#B42318",
  warn: "#8A4B00",
  "up-tint": "#E6F6F1",
  "warn-tint": "#FFF4E0",
  "down-tint": "#FDECEA",
  "accent-tint": "#E1F1F6",
  pressed: "#2B2E35",
  "on-light": "#FFFFFF",
};

/** What each colour is for, as shown on /lab/tokens. */
export const colorRoles: Record<ColorToken, string> = {
  bg: "Page background",
  "surface-1": "Cards, rows, tiles",
  "surface-2": "Tab bar, sheets, chips",
  "surface-3": "Secondary button, neutral pill, track",
  hairline: "Dividers only",
  control: "Control edges",
  "fg-1": "Text primary",
  "fg-2": "Text secondary",
  "fg-3": "Text tertiary",
  "fg-dim": "Dimmed decimals, Display size only",
  accent: "Accent: gauge, links, selected chip",
  up: "Up, sells in full",
  down: "Down, no buyers, lookalike, errors",
  warn: "Warn, price slips, slow source",
  "up-tint": "Up pill fill",
  "warn-tint": "Warn pill fill",
  "down-tint": "Down pill fill",
  "accent-tint": "Accent pill fill: tokens leaving the wallet (Watch)",
  pressed: "Primary button pressed",
  "on-light": "Text on light fills",
};

export const type = {
  "display-xl": { size: 72, lineHeight: 76, weight: 300, tracking: "-0.04em", use: "Landing hero only" },
  display: { size: 56, lineHeight: 60, weight: 300, tracking: "-0.04em", use: "Hero value" },
  section: { size: 40, lineHeight: 48, weight: 400, tracking: "-0.02em", use: "Landing section headings" },
  title: { size: 28, lineHeight: 32, weight: 500, tracking: "-0.02em", use: "Page and empty-state titles" },
  headline: { size: 20, lineHeight: 24, weight: 600, tracking: "-0.01em", use: "Section headings" },
  body: { size: 17, lineHeight: 24, weight: 400, tracking: "0", use: "Body, row titles (500)" },
  callout: { size: 15, lineHeight: 20, weight: 400, tracking: "0", use: "Secondary lines (500 for emphasis)" },
  footnote: { size: 13, lineHeight: 16, weight: 400, tracking: "0", use: "Attribution, timestamps, pills (500)" },
} as const;
export type TypeToken = keyof typeof type;

/** Allowed spacing steps in px (Tailwind step = px / 4). */
export const spacing = [4, 8, 12, 16, 24, 32, 48] as const;

export const radii = { tile: 12, card: 20, sheet: 28, pill: 999 } as const;

export const sizes = { control: 56, chip: 44, row: 72, tabbar: 64, sidebar: 240, icon: 24, iconStroke: 1.75 } as const;

/** Minimum contrast: 4.5 for all text; 3.0 for dimmed decimals, which only appear at Display size (56 px). */
export const contrastRules = { text: 4.5, dimDecimalsAtDisplay: 3.0, controlEdge: 3.0 } as const;

const TINT = /^color-mix\(in srgb, (#[0-9a-fA-F]{6}) (\d+)%, transparent\)$/;

/**
 * A colour as an opaque #RRGGBB: a hex stays as it is; a translucent tint (tint() above) is laid over `ground`, the page
 * black unless a card or sheet is named.
 */
export function solid(color: string, ground: string = colors.bg): string {
  const m = color.match(TINT);
  if (!m) return color;
  const share = Number(m[2]) / 100;
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) => Math.round(ch(m[1]!, i) * share + ch(ground, i) * (1 - share)))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

/** WCAG 2 relative luminance of a colour (a tint is read over the page black). */
export function luminance(color: string): number {
  const n = solid(color).replace("#", "");
  const ch = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  const lin = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

/** WCAG 2 contrast ratio between two colours (a tint is read over the page black; use solid() for another ground). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
