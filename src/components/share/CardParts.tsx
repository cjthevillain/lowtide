/**
 * The share card's parts, drawn with plain inline styles and SVG so the server's SVG renderer (satori) and the page
 * draw them the same: the Vessel filled to the % real (no number: the headline says it) and the status pill, on the
 * flat card. No hooks, no classes.
 */
import { hasWater, levelY, vesselGeometry } from "@/components/app/ui/Vessel";

/** The landing's dark tokens (sea.css, :root[data-theme="dark"] .sg). */
export const SEA_DARK = {
  page: "#0C0D10",
  t1: "#F3F4F1",
  t2: "#C9CDD4",
  t3: "#A4AAB5",
  track: "#33373F",
  /** The app's dark accent: the one accent, also the water. */
  water: "#62E0FF",
} as const;

/**
 * The water body's strength on a card. A card is seen small (a feed, a Blink), so the body is stronger than the app's
 * 12%: the accent at 45% on the card (#326C7B on #0B0D0F, 3.3:1), over the 3:1 a mark that carries meaning needs.
 */
export const CARD_WATER_OPACITY = 0.45;

const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

/** A sine surface across the clip, in half-unit steps: y = level + amp · sin(2π · 2 · (x − left) / width + phase). */
function wave(level: number, amp: number, phase: number, rIn: number): string {
  const left = 32 - rIn;
  const width = 2 * rIn;
  let d = "";
  for (let x = left - 1; x <= left + width + 1; x += 0.5)
    d += `${d ? "L" : "M"}${f2(x)} ${f2(level + amp * Math.sin((4 * Math.PI * (x - left)) / width + phase))}`;
  return d;
}

/**
 * The Vessel on a card: the ring and the water at the % real, one solid line for the surface over the app's flat water
 * body (no gradient, no glow), and no number. `line` is the line's width in card pixels. `id` keeps its clip apart from
 * another card's in the page. At 0% it is the ring alone (hasWater).
 */
export function CardVessel({ id, size, pct, line }: { id: string; size: number; pct: number; line: number }) {
  const { stroke, r, rIn } = vesselGeometry(size);
  const level = levelY(pct, rIn);
  const front = wave(level, 0.6, 0, rIn);
  // The surface closed down to the clip's bottom: the water body under the line.
  const body = `${front}L${f2(32 + rIn + 1)} 64L${f2(32 - rIn - 1)} 64Z`;
  const lw = (line * 64) / size;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ flexShrink: 0 }} aria-hidden="true">
      <circle cx="32" cy="32" r={r} fill="none" stroke="#2f343c" strokeWidth={stroke} />
      {hasWater(pct) ? (
        <>
          <defs>
            <clipPath id={`${id}-c`}>
              <circle cx="32" cy="32" r={rIn} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}-c)`}>
            <path d={body} fill={SEA_DARK.water} fillOpacity={CARD_WATER_OPACITY} />
            <path d={front} fill="none" stroke={SEA_DARK.water} strokeWidth={f2(lw)} strokeLinecap="round" />
          </g>
        </>
      ) : null}
    </svg>
  );
}

/**
 * The app's dark down and warn colours. The fill and border are that colour at 10% and 24% over the card's #0C0D10,
 * written out solid because satori may not draw color-mix; they match the app's translucent tints on the same dark.
 */
export const PILL_TONE = {
  down: { bg: "#24191C", border: "#462A2C", text: "#FF8585", dot: "#FF8585" },
  warn: { bg: "#241F18", border: "#463922", text: "#FFC55C", dot: "#FFC55C" },
} as const;

/** The status pill on the card's dark: "0% · Dead", at 600 like the share page's pill under the same sentence. */
export function CardPill({ text, tone, size }: { text: string; tone: "down" | "warn"; size: "wide" | "square" }) {
  const c = PILL_TONE[tone];
  const wide = size === "wide";
  const fs = wide ? 22 : 26;
  const dot = wide ? 9 : 11;
  return (
    <div
      data-testid="share-card-pill"
      style={{
        display: "flex",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: Math.round(fs * 0.45),
        height: wide ? 42 : 49,
        padding: wide ? "0 16px" : "0 20px",
        borderRadius: 999,
        background: c.bg,
        border: `2px solid ${c.border}`,
        color: c.text,
        fontSize: fs,
        lineHeight: `${fs}px`,
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ width: dot, height: dot, borderRadius: dot, background: c.dot, flexShrink: 0 }} />
      <span>{text}</span>
    </div>
  );
}
