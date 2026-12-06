/**
 * Social cards (1200 x 630), drawn as plain flexbox for the SVG renderer: the site card for "/" and the share card,
 * which shows one percentage and nothing else: no amounts, no addresses, no token names. Each has a square twin
 * (1080 x 1080) for places that show a square image, such as a Blink's icon.
 */
import "@tanstack/react-start/server-only";
import lockupSvg from "@/../public/brand/lockup-flat.svg?raw";
import tideJpg from "./og-tide.jpg?inline";
import { sharePctLabel, type ShareFacts } from "@/components/landing/share-pct";

export const CARD = { width: 1200, height: 630 } as const;
export const SQUARE = { width: 1080, height: 1080 } as const;
export type CardSize = { width: number; height: number };

const C = { bg: "#000000", fg1: "#F4F4F6", fg2: "#A6A6AE", accent: "#62E0FF", track: "#222226" };
const LOCKUP = `data:image/svg+xml;base64,${Buffer.from(lockupSvg).toString("base64")}`;
/** The credit wherever a number made from CoinGecko data shows. */
const CREDIT = "Powered by CoinGecko API";

function Lockup({ height }: { height: number }) {
  return <img src={LOCKUP} width={Math.round((height * 561) / 160)} height={height} alt="" />;
}

/** The card for the landing page: the moonlit tide, the line and the promise. No numbers. */
export function SiteCard() {
  return (
    <div
      style={{
        width: CARD.width,
        height: CARD.height,
        display: "flex",
        position: "relative",
        background: C.bg,
        fontFamily: "Geist",
        color: C.fg1,
      }}
    >
      <img
        src={tideJpg}
        width={CARD.width}
        height={CARD.height}
        alt=""
        style={{ position: "absolute", left: 0, top: 0 }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: CARD.width,
          height: 360,
          display: "flex",
          backgroundImage: "linear-gradient(180deg, rgba(0,0,0,0.85), rgba(0,0,0,0.55) 70%, rgba(0,0,0,0))",
        }}
      />
      <div style={{ position: "absolute", left: 72, top: 56, display: "flex" }}>
        <Lockup height={44} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 150,
          width: CARD.width,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <div style={{ fontSize: 76, lineHeight: 1.02, letterSpacing: -3, fontWeight: 600 }}>The tide goes out.</div>
        <div style={{ fontSize: 76, lineHeight: 1.08, letterSpacing: -3, fontWeight: 600, color: C.accent }}>
          See what’s really there.
        </div>
        <div style={{ marginTop: 22, fontSize: 28, color: C.fg2 }}>
          What your Solana wallet would really pay out if sold now.
        </div>
      </div>
    </div>
  );
}

/** The 300 degree gauge from the app, open at the bottom, filled to `pct`. No currency symbol on it. */
function Gauge({ pct, label, size }: { pct: number; label: string; size: number }) {
  const arc = "M30 84.64 A40 40 0 1 1 70 84.64";
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg width={size} height={size} viewBox="0 0 100 100" style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={arc} fill="none" stroke={C.track} strokeWidth={7} strokeLinecap="round" />
        {pct > 0 ? (
          <path
            d={arc}
            fill="none"
            stroke={C.accent}
            strokeWidth={7}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${pct} 100`}
          />
        ) : null}
      </svg>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 6 }}>
        <div
          style={{
            fontSize: Math.round((size * (label.length > 3 ? 92 : 112)) / 380),
            lineHeight: 1,
            letterSpacing: -4,
            fontWeight: 600,
          }}
        >
          {label}
        </div>
        <div style={{ fontSize: Math.round((size * 26) / 380), color: C.accent, marginTop: 6 }}>% real</div>
      </div>
    </div>
  );
}

/** The share card: one percentage, the question back, the credit. The example basket says so. */
export function ShareCard({ facts }: { facts: ShareFacts }) {
  const { pct } = facts;
  const label = sharePctLabel(facts);
  return (
    <div
      style={{
        width: CARD.width,
        height: CARD.height,
        display: "flex",
        alignItems: "center",
        padding: "0 88px",
        background: C.bg,
        backgroundImage: "radial-gradient(ellipse 70% 60% at 50% 100%, rgba(98,224,255,0.16), rgba(98,224,255,0))",
        fontFamily: "Geist",
        color: C.fg1,
      }}
    >
      <Gauge pct={pct} label={label} size={380} />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: 72, flex: 1 }}>
        <Lockup height={40} />
        <div
          style={{
            marginTop: 34,
            display: "flex",
            flexDirection: "column",
            fontSize: facts.example ? 56 : 80,
            lineHeight: 1.04,
            letterSpacing: -3,
            fontWeight: 600,
          }}
        >
          <div>{facts.example ? "This example basket is" : "My wallet is"}</div>
          <div>{`${label}% real.`}</div>
        </div>
        <div style={{ marginTop: 18, fontSize: 34, color: C.fg2 }}>What’s yours?</div>
        <div style={{ marginTop: 40, fontSize: 22, color: C.fg2 }}>{CREDIT}</div>
      </div>
    </div>
  );
}

/** The site card, square: the line and the promise over the moonlit tide. No numbers. */
export function SquareSiteCard() {
  const tideH = Math.round((SQUARE.width * CARD.height) / CARD.width);
  return (
    <div
      style={{
        width: SQUARE.width,
        height: SQUARE.height,
        display: "flex",
        position: "relative",
        background: C.bg,
        fontFamily: "Geist",
        color: C.fg1,
      }}
    >
      <img
        src={tideJpg}
        width={SQUARE.width}
        height={tideH}
        alt=""
        style={{ position: "absolute", left: 0, top: SQUARE.height - tideH }}
      />
      <div
        style={{
          position: "absolute",
          left: 0,
          top: SQUARE.height - tideH,
          width: SQUARE.width,
          height: 260,
          display: "flex",
          backgroundImage: "linear-gradient(180deg, rgba(0,0,0,1), rgba(0,0,0,0))",
        }}
      />
      <div style={{ position: "absolute", left: 72, top: 72, display: "flex" }}>
        <Lockup height={44} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 72,
          top: 230,
          width: SQUARE.width - 144,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ fontSize: 76, lineHeight: 1.04, letterSpacing: -3, fontWeight: 600 }}>The tide goes out.</div>
        <div style={{ fontSize: 76, lineHeight: 1.08, letterSpacing: -3, fontWeight: 600, color: C.accent }}>
          See what’s really there.
        </div>
        <div style={{ marginTop: 24, fontSize: 30, color: C.fg2 }}>
          What your Solana wallet would really pay out if sold now.
        </div>
      </div>
    </div>
  );
}

/** The share card, square: the brand and the credit on top, the gauge, the sentence and the question back. */
export function SquareShareCard({ facts }: { facts: ShareFacts }) {
  const label = sharePctLabel(facts);
  const pad = 72;
  return (
    <div
      style={{
        width: SQUARE.width,
        height: SQUARE.height,
        display: "flex",
        position: "relative",
        background: C.bg,
        backgroundImage: "radial-gradient(ellipse 80% 55% at 50% 100%, rgba(98,224,255,0.16), rgba(98,224,255,0))",
        fontFamily: "Geist",
        color: C.fg1,
      }}
    >
      {/* The content box is set exactly (the renderer adds padding to a set size), so nothing runs off the edge. */}
      <div
        style={{
          position: "absolute",
          left: pad,
          top: pad,
          width: SQUARE.width - 2 * pad,
          height: SQUARE.height - 2 * pad,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Lockup height={44} />
          <div style={{ fontSize: 22, color: C.fg2 }}>{CREDIT}</div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Gauge pct={facts.pct} label={label} size={520} />
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              fontSize: facts.example ? 54 : 68,
              lineHeight: 1.06,
              letterSpacing: -2.5,
              fontWeight: 600,
            }}
          >
            <div>{facts.example ? "This example basket is" : "My wallet is"}</div>
            <div>{`${label}% real.`}</div>
          </div>
          <div style={{ fontSize: 34, color: C.fg2, marginBottom: 6 }}>What’s yours?</div>
        </div>
      </div>
    </div>
  );
}
