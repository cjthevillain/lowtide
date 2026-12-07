/**
 * The share card's parts, drawn with plain inline styles and SVG so the server's SVG renderer (satori) and the page
 * draw them the same: the glows, the Vessel filled to the % real (no number: the headline says it) and the status
 * pill. No hooks, no classes.
 */
import { levelY, vesselGeometry } from "@/components/app/ui/Vessel";

/** The landing's dark tokens (sea.css, :root[data-theme="dark"] .sg). */
export const SEA_DARK = {
  page: "#0C0D10",
  t1: "#F3F4F1",
  t2: "#C9CDD4",
  t3: "#A4AAB5",
  track: "#33373F",
  water: "#5FD3BD",
  a1: "30, 107, 95",
  a2: "54, 67, 143",
  a3: "122, 78, 42",
} as const;

/** One blurred blob as a radial gradient: an ellipse at (x, y) with radii rx, ry, its strength every tenth of the way out. */
export type Glow = { x: number; y: number; rx: number; ry: number; rgb: string; stops: readonly number[] };

/** Glows in one SVG, in card pixels (first drawn first). `id` keeps gradient ids apart when two sit in one page. */
export function Glows({ id, width, height, glows }: { id: string; width: number; height: number; glows: Glow[] }) {
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: "absolute", left: 0, top: 0 }}
      aria-hidden="true"
    >
      <defs>
        {glows.map((g, i) => (
          <radialGradient
            key={i}
            id={`${id}-${i}`}
            gradientUnits="userSpaceOnUse"
            cx={g.x}
            cy={g.y}
            r={g.rx}
            gradientTransform={`translate(${g.x} ${g.y}) scale(1 ${g.ry / g.rx}) translate(${-g.x} ${-g.y})`}
          >
            {g.stops.map((a, s) => (
              <stop key={s} offset={s / (g.stops.length - 1)} stopColor={`rgb(${g.rgb})`} stopOpacity={a} />
            ))}
          </radialGradient>
        ))}
      </defs>
      {glows.map((_, i) => (
        <rect key={i} x={0} y={0} width={width} height={height} fill={`url(#${id}-${i})`} />
      ))}
    </svg>
  );
}

/** The card glows' falloff, every tenth of the way out, times each glow's strength. */
const FALLOFF = [1, 0.963, 0.851, 0.676, 0.469, 0.277, 0.135, 0.054, 0.017, 0.003, 0];
const glow = (x: number, y: number, rx: number, ry: number, rgb: string, a: number): Glow => ({
  x,
  y,
  rx,
  ry,
  rgb,
  stops: FALLOFF.map((k) => Math.round(a * k * 1000) / 1000),
});

/** Wide: teal top left under amber bottom right. Square: teal bottom right under lilac top left. */
export const CARD_GLOWS = {
  wide: [glow(193, 86, 770, 730, SEA_DARK.a1, 0.787), glow(1093, 535, 770, 730, SEA_DARK.a3, 0.7)],
  square: [glow(1000, 1040, 900, 860, SEA_DARK.a1, 0.55), glow(240, 150, 1230, 1180, SEA_DARK.a2, 0.677)],
};

const WATER = "95, 211, 189";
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
 * The Vessel on a card: the ring, the water up to the % real with a soft back wave and a bright line, no number.
 * `line` is the line's width in card pixels. `id` keeps its clip and gradient apart from another card's in the page.
 */
export function CardVessel({ id, size, pct, line }: { id: string; size: number; pct: number; line: number }) {
  const { stroke, r, rIn } = vesselGeometry(size);
  const level = levelY(pct, rIn);
  const front = wave(level, 0.6, 0, rIn);
  const back = wave(level + 0.5, 0.9, Math.PI / 2, rIn);
  const right = f2(32 + rIn + 1);
  const lw = (line * 64) / size;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ flexShrink: 0 }} aria-hidden="true">
      <defs>
        <clipPath id={`${id}-c`}>
          <circle cx="32" cy="32" r={rIn} />
        </clipPath>
        <linearGradient id={`${id}-g`} x1="0" y1={f2(level)} x2="0" y2={f2(32 + rIn)} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={`rgb(${WATER})`} stopOpacity="0.36" />
          <stop offset="1" stopColor={`rgb(${WATER})`} stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r={r} fill="none" stroke="#2f343c" strokeWidth={stroke} />
      <g clipPath={`url(#${id}-c)`}>
        <path d={`${front}L${right} 64L${f2(32 - rIn - 1)} 64Z`} fill={`url(#${id}-g)`} />
        <path d={back} fill="none" stroke={`rgba(${WATER}, 0.35)`} strokeWidth={f2(lw * 0.6)} strokeLinecap="round" />
        <path d={front} fill="none" stroke={SEA_DARK.water} strokeWidth={f2(lw)} strokeLinecap="round" />
      </g>
    </svg>
  );
}

const PILL_TONE = {
  down: { bg: "#2e1614", border: "#5a2722", text: "#ff9b8f", dot: "#f0705f" },
  warn: { bg: "#2b2111", border: "#4e3a17", text: "#f4be5e", dot: "#e0a23a" },
} as const;

/** The app's status pill on the card's dark: "0% · Dead". */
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
        fontWeight: 500,
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ width: dot, height: dot, borderRadius: dot, background: c.dot, flexShrink: 0 }} />
      <span>{text}</span>
    </div>
  );
}
