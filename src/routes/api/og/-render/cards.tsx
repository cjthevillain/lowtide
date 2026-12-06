/**
 * Social cards, drawn as plain flexbox for the SVG renderer: the site card for "/" (1200 x 630) and the share card,
 * which shows one percentage and nothing else: no amounts, no addresses, no token names. Each has a square twin
 * (1080 x 1080) for places that show a square image, such as a Blink's icon.
 *
 * The share cards are the landing's example card (ShareCardArt, also the Share sheet's preview). The site cards are
 * the landing's hero in dark: the aurora on the page colour, the lockup, the question and the sub. They show no
 * numbers, so they carry no credit; every share card carries it.
 */
import "@tanstack/react-start/server-only";
import type { ReactNode } from "react";
import lockupSvg from "@/../public/brand/lockup-flat.svg?raw";
import type { ShareFacts } from "@/components/landing/share-pct";
import { CARD_SIZE, Glows, SEA_DARK, ShareCardArt, type Glow } from "@/components/share/ShareCardArt";

export const CARD = CARD_SIZE.wide;
export const SQUARE = CARD_SIZE.square;
export type CardSize = { width: number; height: number };

const LOCKUP = `data:image/svg+xml;base64,${Buffer.from(lockupSvg).toString("base64")}`;

function Lockup({ height }: { height: number }) {
  return <img src={LOCKUP} width={Math.round((height * 561) / 160)} height={height} alt="" />;
}

/** The hero's three blobs (sea.css, .sg-b1 to .sg-b3) at 1440, in dark. `dx` and `dy` move them; `k` scales them. */
const BLOB_12 = [0.907, 0.877, 0.787, 0.635, 0.451, 0.269, 0.134, 0.053, 0.016, 0.008, 0];
const BLOB_3 = [0.847, 0.815, 0.723, 0.575, 0.403, 0.239, 0.119, 0.047, 0.015, 0.0075, 0];
function heroGlows(dx: number, dy: number, k: number): Glow[] {
  const blob = (x: number, y: number, rx: number, ry: number, rgb: string, stops: number[]): Glow => ({
    x: x * k + dx,
    y: y * k + dy,
    rx: rx * k,
    ry: ry * k,
    rgb,
    stops,
  });
  return [
    blob(590, 510, 590, 540, SEA_DARK.a1, BLOB_12),
    blob(900, 460, 590, 540, SEA_DARK.a2, BLOB_12),
    blob(740, 690, 590, 500, SEA_DARK.a3, BLOB_3),
  ];
}

/** The hero's sub (P1): the lead in the primary colour at 500, the rest in the secondary one. */
function HeroSub({ size, width }: { size: number; width: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        width,
        fontSize: size,
        lineHeight: `${Math.round(size * 1.47)}px`,
        color: SEA_DARK.t3,
        textAlign: "center",
      }}
    >
      <span style={{ color: SEA_DARK.t1, fontWeight: 500, whiteSpace: "pre" }}>A price isn’t a payout. </span>
      <span>See what each token would really sell for.</span>
    </div>
  );
}

/** "What’s your wallet / really worth?" at the hero's size and spacing (72/74, -0.05em). */
function HeroTitle({ size }: { size: number }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        fontSize: size,
        lineHeight: `${Math.round((size * 74) / 72)}px`,
        letterSpacing: -size * 0.05,
        fontWeight: 600,
      }}
    >
      <span>What’s your wallet</span>
      <span>really worth?</span>
    </div>
  );
}

function SiteFrame({ size, glows, children }: { size: CardSize; glows: Glow[]; children: ReactNode }) {
  return (
    <div
      style={{
        width: size.width,
        height: size.height,
        display: "flex",
        position: "relative",
        background: SEA_DARK.page,
        fontFamily: "Geist",
        color: SEA_DARK.t1,
        overflow: "hidden",
      }}
    >
      <Glows id="site" width={size.width} height={size.height} glows={glows} />
      {children}
    </div>
  );
}

/** The card for the landing page: the hero at 1440, cropped to its middle 1200. No numbers. */
export function SiteCard() {
  return (
    <SiteFrame size={CARD} glows={heroGlows(-120, 0, 1)}>
      <div style={{ position: "absolute", left: 48, top: 24, display: "flex" }}>
        <Lockup height={32} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 184,
          width: CARD.width,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 22,
        }}
      >
        <HeroTitle size={72} />
        <HeroSub size={19} width={CARD.width - 96} />
      </div>
    </SiteFrame>
  );
}

/** The site card, square: the same hero, a quarter larger, centred, with the aurora rising under the words. */
export function SquareSiteCard() {
  const k = 1.25;
  return (
    <SiteFrame size={SQUARE} glows={heroGlows(SQUARE.width / 2 - 720 * k, 80, k)}>
      <div style={{ position: "absolute", left: 64, top: 56, display: "flex" }}>
        <Lockup height={44} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 300,
          width: SQUARE.width,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 32,
        }}
      >
        <HeroTitle size={96} />
        <HeroSub size={28} width={SQUARE.width - 200} />
      </div>
    </SiteFrame>
  );
}

/** The share card, wide: the landing's example card at 1200 x 630. */
export function ShareCard({ facts }: { facts: ShareFacts }) {
  return <ShareCardArt facts={facts} shape="wide" />;
}

/** The share card, square: the landing's square example card at 1080 x 1080. */
export function SquareShareCard({ facts }: { facts: ShareFacts }) {
  return <ShareCardArt facts={facts} shape="square" />;
}
