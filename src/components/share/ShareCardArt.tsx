/**
 * The one share card: the landing's example card (ShareCard.tsx, sea.css) in its dark colours, scaled up to the posted
 * sizes, wide 1200 x 630 and square 1080 x 1080. The social images (/api/og/share*, also the Blink's image) draw it on
 * the server and the Share sheet shows it in the page, so the sheet shows exactly what gets posted.
 *
 * Plain inline styles and SVG only, no hooks or classes, because the server's SVG renderer (satori) draws it too. The
 * glows are SVG radial gradients for the same reason: both renderers draw them the same way. One percentage and the
 * credit, nothing else: no amounts, no address, no token names.
 */
import { CREDIT_TEXT } from "@/components/Attribution";
import { shareHeadline, sharePctLabel, type ShareFacts } from "@/components/landing/share-pct";

export type CardShape = "wide" | "square";
export const CARD_SIZE: Record<CardShape, { width: number; height: number }> = {
  wide: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
};

/** The landing card's sizes (sea.css, .sg-card-wide and .sg-card-square), in its own pixels. */
const LANDING = { wide: 560, square: 220 } as const;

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

const CREDIT_PROVIDER = "CoinGecko API";
const CREDIT_LEAD = CREDIT_TEXT.slice(0, CREDIT_TEXT.length - CREDIT_PROVIDER.length);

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

/** The Vessel mark on dark (SeaMark in SeaParts.tsx, with its dark colours). */
export function DarkMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <path
        fill={SEA_DARK.t1}
        fillRule="evenodd"
        d="M42 256a214 214 0 1 0 428 0a214 214 0 1 0 -428 0ZM82 256a174 174 0 1 1 348 0a174 174 0 1 1 -348 0Z"
      />
      <path fill={SEA_DARK.water} d="M96.31 330H415.69A176 176 0 0 1 96.31 330Z" />
    </svg>
  );
}

const R = 23;
const CIRC = 2 * Math.PI * R;
const TRACK = CIRC * 0.75;

/** The landing's open arc (ArcGauge): a light value on a dark track, 270 degrees, in the 56 viewBox. */
function Arc({ pct, size, stroke }: { pct: number; size: number; stroke: number }) {
  const v = Math.max(0, Math.min(100, pct));
  const ring = { cx: 28, cy: 28, r: R, transform: "rotate(135 28 28)", fill: "none", strokeWidth: stroke };
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" style={{ position: "absolute", left: 0, top: 0 }}>
      <circle
        {...ring}
        stroke={SEA_DARK.track}
        strokeLinecap="round"
        strokeDasharray={`${TRACK.toFixed(1)} ${CIRC.toFixed(1)}`}
      />
      {v > 0 ? (
        <circle
          {...ring}
          stroke={SEA_DARK.t1}
          strokeLinecap="round"
          strokeDasharray={`${((TRACK * v) / 100).toFixed(2)} ${CIRC.toFixed(1)}`}
        />
      ) : null}
    </svg>
  );
}

const WIDE_GLOWS: Glow[] = [
  {
    x: 90,
    y: 40,
    rx: 360,
    ry: 340,
    rgb: SEA_DARK.a1,
    stops: [0.787, 0.759, 0.67, 0.532, 0.369, 0.218, 0.106, 0.042, 0.013, 0.003, 0],
  },
  {
    x: 510,
    y: 250,
    rx: 360,
    ry: 340,
    rgb: SEA_DARK.a3,
    stops: [0.7, 0.674, 0.596, 0.473, 0.328, 0.194, 0.094, 0.038, 0.012, 0.002, 0],
  },
];
const SQUARE_GLOWS: Glow[] = [
  {
    x: 50,
    y: 30,
    rx: 250,
    ry: 240,
    rgb: SEA_DARK.a2,
    stops: [0.677, 0.648, 0.568, 0.442, 0.304, 0.174, 0.086, 0.034, 0.01, 0.002, 0],
  },
];

const scaled = (glows: Glow[], k: number): Glow[] =>
  glows.map((g) => ({ ...g, x: g.x * k, y: g.y * k, rx: g.rx * k, ry: g.ry * k }));

/** "My wallet" / "is 72% real." on the wide card, as the landing breaks it. */
function headlineLines(f: ShareFacts): [string, string] {
  const h = shareHeadline(f);
  const at = h.indexOf(" is ");
  return [h.slice(0, at), h.slice(at + 1)];
}

export function ShareCardArt({ facts, shape }: { facts: ShareFacts; shape: CardShape }) {
  const { width, height } = CARD_SIZE[shape];
  const wide = shape === "wide";
  const k = width / LANDING[shape];
  const u = (n: number) => Math.round(n * k * 100) / 100;
  // Wide: the landing card is a touch taller for its width (560 x 300); the posted card keeps its scale and trims the
  // top and bottom padding to fit 630.
  const padY = wide ? (height - 300 * k) / 2 + u(28) : u(18);
  const padX = wide ? u(32) : u(18);
  const gauge = wide ? u(128) : u(72);
  // "≈100" is a figure wider than any number: a size smaller, so it stays inside the arc.
  const label = sharePctLabel(facts);
  const num = (wide ? u(44) : u(22)) * (label.length > 3 ? 0.8 : 1);
  return (
    <div
      data-testid="share-card"
      data-shape={shape}
      style={{
        width,
        height,
        position: "relative",
        display: "flex",
        background: SEA_DARK.page,
        color: SEA_DARK.t1,
        fontFamily: "Geist",
        overflow: "hidden",
      }}
    >
      <Glows id={`sc-${shape}`} width={width} height={height} glows={scaled(wide ? WIDE_GLOWS : SQUARE_GLOWS, k)} />
      {/* The content box is placed and sized exactly: the server's renderer adds padding to a set size. */}
      <div
        style={{
          position: "absolute",
          left: padX,
          top: padY,
          width: width - 2 * padX,
          height: height - 2 * padY,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            gap: wide ? u(8) : u(6),
            fontSize: wide ? u(17) : u(13),
            lineHeight: `${wide ? u(22) : u(16)}px`,
            fontWeight: 600,
          }}
        >
          <DarkMark size={wide ? u(22) : u(16)} />
          <span>lowtide</span>
        </div>
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: wide ? u(28) : u(12) }}>
          <div style={{ position: "relative", display: "flex", width: gauge, height: gauge, flexShrink: 0 }}>
            <Arc pct={facts.pct} size={gauge} stroke={wide ? 4.5 : 5} />
            <div
              style={{
                position: "absolute",
                left: 0,
                top: wide ? u(38) : 0,
                width: gauge,
                height: wide ? u(48) : gauge,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: num,
                lineHeight: `${wide ? u(48) : u(26)}px`,
                letterSpacing: wide ? -num * 0.04 : 0,
                fontWeight: 600,
              }}
            >
              {label}
            </div>
            {wide ? (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: u(86),
                  width: gauge,
                  display: "flex",
                  justifyContent: "center",
                  fontSize: u(13),
                  lineHeight: `${u(16)}px`,
                  color: SEA_DARK.t2,
                }}
              >
                % real
              </div>
            ) : null}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: u(8), minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                maxWidth: wide ? undefined : u(110),
                fontSize: wide ? u(26) : u(15),
                lineHeight: `${wide ? u(30) : u(19)}px`,
                letterSpacing: -(wide ? u(26) * 0.03 : u(15) * 0.02),
                fontWeight: 600,
              }}
            >
              {wide ? (
                headlineLines(facts).map((l) => <span key={l}>{l}</span>)
              ) : (
                // Balanced, so the narrow column never leaves "real." alone on a line.
                <span style={{ textWrap: "balance" }}>{shareHeadline(facts)}</span>
              )}
            </div>
            {wide ? (
              <span style={{ fontSize: u(16), lineHeight: `${u(22)}px`, color: SEA_DARK.t2 }}>
                What’s your wallet really worth?
              </span>
            ) : null}
          </div>
        </div>
        <div
          data-testid="share-card-credit"
          style={{
            position: "relative",
            display: "flex",
            fontSize: wide ? u(12) : u(11),
            lineHeight: `${wide ? u(16) : u(14)}px`,
            color: SEA_DARK.t2,
            whiteSpace: "pre",
          }}
        >
          <span>{CREDIT_LEAD}</span>
          <span style={{ textDecoration: "underline" }}>{CREDIT_PROVIDER}</span>
          {wide ? <span> · Sell quotes: Jupiter</span> : null}
        </div>
      </div>
    </div>
  );
}
