/**
 * Social cards, drawn as plain flexbox for the SVG renderer: the site card for "/" (1200 x 630) and the share card,
 * which shows percentages and at most one public token symbol (the biggest leak, only when its link's signature
 * checks out): no amounts, no addresses. Each has a square twin (1080 x 1080) for places that show a square image,
 * such as a Blink's icon.
 *
 * The share cards are ShareCardArt, also the Share sheet's preview. The site cards are the landing's hero in dark, as
 * flat as the page: the lockup, the question and the sub on the plain page colour, in the page's two weights (400 and
 * 600). They show no numbers, so they carry no credit; every share card carries it.
 */
import "@tanstack/react-start/server-only";
import type { ReactNode } from "react";
import lockupSvg from "@/../public/brand/lockup-flat.svg?raw";
import type { ShareFacts } from "@/contracts";
import { CARD_SIZE, SEA_DARK, ShareCardArt } from "@/components/share/ShareCardArt";

export const CARD = CARD_SIZE.wide;
export const SQUARE = CARD_SIZE.square;
export type CardSize = { width: number; height: number };

const LOCKUP = `data:image/svg+xml;base64,${Buffer.from(lockupSvg).toString("base64")}`;

function Lockup({ height }: { height: number }) {
  return <img src={LOCKUP} width={Math.round((height * 561) / 160)} height={height} alt="" />;
}

/** The hero's sub (P1): the lead in the primary colour at 600, the rest in the secondary one. */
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
      <span style={{ color: SEA_DARK.t1, fontWeight: 600, whiteSpace: "pre" }}>A price isn’t a payout. </span>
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

/** The page colour edge to edge, like the landing's ground: no glows behind the words. */
function SiteFrame({ size, children }: { size: CardSize; children: ReactNode }) {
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
      {children}
    </div>
  );
}

/** The card for the landing page: the hero at 1440, cropped to its middle 1200. No numbers. */
export function SiteCard() {
  return (
    <SiteFrame size={CARD}>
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

/**
 * The site card, square (the neutral Blink's icon): the lockup top left, and the question and the sub centred in the
 * card, the question on three lines.
 */
export function SquareSiteCard() {
  return (
    <SiteFrame size={SQUARE}>
      <div style={{ position: "absolute", left: 80, top: 80, display: "flex" }}>
        <Lockup height={48} />
      </div>
      <div
        style={{
          position: "absolute",
          left: 80,
          top: 0,
          width: SQUARE.width - 160,
          height: SQUARE.height,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            fontSize: 112,
            lineHeight: "112px",
            letterSpacing: -3.92, // -0.035em
            fontWeight: 600,
          }}
        >
          <span>What’s your</span>
          <span>wallet really</span>
          <span>worth?</span>
        </div>
        <div
          style={{
            display: "block",
            maxWidth: 760,
            marginTop: 44,
            fontSize: 36,
            lineHeight: "50px",
            color: SEA_DARK.t2,
          }}
        >
          <span style={{ color: SEA_DARK.t1, fontWeight: 600 }}>A price isn’t a payout.</span> See what each token would
          really sell for.
        </div>
      </div>
    </SiteFrame>
  );
}

/** The share card, wide (1200 x 630). `facts.leak` must be one whose signature checked out. */
export function ShareCard({ facts }: { facts: ShareFacts }) {
  return <ShareCardArt facts={facts} shape="wide" lockup={LOCKUP} />;
}

/** The share card, square (1080 x 1080). `facts.leak` must be one whose signature checked out. */
export function SquareShareCard({ facts }: { facts: ShareFacts }) {
  return <ShareCardArt facts={facts} shape="square" lockup={LOCKUP} />;
}
