/**
 * The one share card, at the posted sizes: wide 1200 x 630 and square 1080 x 1080. The social images
 * (/api/og/share*, also the Blink's icon) draw it on the server and the Share sheet shows it in the page, so the sheet
 * shows exactly what gets posted.
 *
 * The landing's dark card: the glows, the lockup, the Vessel filled to the % real (no number: the headline says it),
 * the headline, the biggest leak when the link carries one ("TED is 90% of the missing 25%." and its pill), the
 * question and the credit. Plain inline styles and SVG only, no hooks or classes, because the server's SVG renderer
 * (satori) draws it too. Percentages and at most one public token symbol: no amounts, no address.
 */
import { CREDIT_TEXT } from "@/components/Attribution";
import { leakPill, leakWords, type ShareFacts, shareHeadlineLines } from "@/contracts/client";
import { CARD_GLOWS, CardPill, CardVessel, Glows, SEA_DARK } from "./CardParts";

export { Glows, SEA_DARK, type Glow } from "./CardParts";

export type CardShape = "wide" | "square";
export const CARD_SIZE: Record<CardShape, { width: number; height: number }> = {
  wide: { width: 1200, height: 630 },
  square: { width: 1080, height: 1080 },
};

/** The flat lockup as the page serves it; the server passes it inline (its renderer fetches nothing). */
export const LOCKUP_URL = "/brand/lockup-flat.svg";
const LOCKUP_RATIO = 561 / 160;

/** Sizes per shape, in card pixels. */
const S = {
  wide: { padY: 64, padX: 72, lockup: 44, vessel: 280, line: 4, head: [60, 64], leak: [30, 38, 22], pillGap: 14 },
  square: { padY: 80, padX: 80, lockup: 48, vessel: 400, line: 5, head: [72, 76], leak: [36, 46, 30], pillGap: 18 },
} as const;
const QUESTION = { wide: [28, 36, 22, 18], square: [34, 44, 30, 26] } as const;
const CREDIT = { wide: [22, 29], square: [26, 34] } as const;

/** "TED is 90% of the missing 25%.": the symbol at 600, the rest at 400, word by word so a long line wraps cleanly. */
function LeakLine({ facts, shape }: { facts: ShareFacts; shape: CardShape }) {
  const [fs, lh, mt] = S[shape].leak;
  const w = leakWords(facts.leak!, facts.pct);
  const words = w.rest.split(" ");
  return (
    <div
      data-testid="share-card-leak"
      style={{
        display: "flex",
        flexWrap: "wrap",
        marginTop: mt,
        fontSize: fs,
        lineHeight: `${lh}px`,
        letterSpacing: -fs * 0.01,
        color: SEA_DARK.t1,
      }}
    >
      <span style={{ whiteSpace: "pre", fontWeight: w.who ? 600 : 400 }}>{`${w.who ?? "One token"} `}</span>
      {words.map((word, i) => (
        <span key={i} style={{ whiteSpace: "pre" }}>
          {i < words.length - 1 ? `${word} ` : word}
        </span>
      ))}
    </div>
  );
}

/** The headline, the leak and its pill, and the question: the card's text block. */
function Words({ facts, shape }: { facts: ShareFacts; shape: CardShape }) {
  const s = S[shape];
  const [qs, ql, qLeak, qPlain] = QUESTION[shape];
  const leak = facts.leak && !facts.about ? facts.leak : null;
  const pill = leak ? leakPill(leak) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flexGrow: shape === "wide" ? 1 : 0 }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          fontSize: s.head[0],
          lineHeight: `${s.head[1]}px`,
          letterSpacing: -s.head[0] * 0.03,
          fontWeight: 600,
          color: SEA_DARK.t1,
        }}
      >
        {shareHeadlineLines(facts).map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
      {leak && pill ? (
        <>
          <LeakLine facts={facts} shape={shape} />
          <div style={{ display: "flex", marginTop: s.pillGap }}>
            <CardPill text={pill.text} tone={pill.tone} size={shape} />
          </div>
        </>
      ) : null}
      <span style={{ marginTop: leak ? qLeak : qPlain, fontSize: qs, lineHeight: `${ql}px`, color: SEA_DARK.t2 }}>
        What’s your wallet really worth?
      </span>
    </div>
  );
}

export function ShareCardArt({
  facts,
  shape,
  lockup = LOCKUP_URL,
  id = shape,
  testId = "share-card",
}: {
  facts: ShareFacts;
  shape: CardShape;
  /** The lockup's source: the page's file, or a data URL on the server. */
  lockup?: string;
  /** Keeps this card's SVG ids apart from another card's in the same page. */
  id?: string;
  /** The card's test id: the sheet gives the card that is fading out another one. */
  testId?: string;
}) {
  const { width, height } = CARD_SIZE[shape];
  const s = S[shape];
  const wide = shape === "wide";
  const [cs, cl] = CREDIT[shape];
  const level = facts.about ? 100 : facts.pct;
  const logo = (
    <img
      src={lockup}
      width={Math.round(s.lockup * LOCKUP_RATIO)}
      height={s.lockup}
      alt=""
      style={{ display: "block", flexShrink: 0, alignSelf: "flex-start" }}
    />
  );
  const vessel = <CardVessel id={`sc-${id}-v`} size={s.vessel} pct={level} line={s.line} />;
  const credit = (
    <span
      data-testid="share-card-credit"
      style={{ marginTop: wide ? 0 : 40, fontSize: cs, lineHeight: `${cl}px`, color: SEA_DARK.t2 }}
    >
      {`${CREDIT_TEXT} · Sell quotes: Jupiter`}
    </span>
  );
  return (
    <div
      data-testid={testId}
      data-shape={shape}
      data-leak={facts.leak && !facts.about ? "" : undefined}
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
      <Glows id={`sc-${id}`} width={width} height={height} glows={CARD_GLOWS[shape]} />
      {/* The content box is placed and sized exactly: the server's renderer adds padding to a set size. */}
      <div
        style={{
          position: "absolute",
          left: s.padX,
          top: s.padY,
          width: width - 2 * s.padX,
          height: height - 2 * s.padY,
          display: "flex",
          flexDirection: "column",
          justifyContent: wide ? "space-between" : "flex-start",
        }}
      >
        {wide ? (
          <>
            {logo}
            <div style={{ display: "flex", alignItems: "center", gap: 60 }}>
              {vessel}
              <Words facts={facts} shape={shape} />
            </div>
            {credit}
          </>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              {logo}
              {vessel}
            </div>
            <div style={{ display: "flex", flexGrow: 1 }} />
            <Words facts={facts} shape={shape} />
            {credit}
          </>
        )}
      </div>
    </div>
  );
}

/** Everything the card says, in reading order: the preview's accessible name. */
export function shareCardText(facts: ShareFacts): string {
  const leak = facts.leak && !facts.about ? facts.leak : null;
  return [
    shareHeadlineLines(facts).join(" "),
    leak ? `${leakWords(leak, facts.pct).sentence} ${leakPill(leak).text}.` : null,
    "What’s your wallet really worth?",
    `${CREDIT_TEXT} · Sell quotes: Jupiter`,
  ]
    .filter(Boolean)
    .join(" ");
}
