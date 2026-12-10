/**
 * The example share cards (S7, and the Share view in S4): the share-card design, Sea glass colours, with the example
 * basket's live % real in the headline and the Vessel filled to it (no number in it: the headline says it). One
 * number only: no amounts, no address. No leak line here: at 390 the wide card has no room for one.
 */
import { useId } from "react";
import { NOT_AVAILABLE, shareHeadline, sharePctOf, type WalletReport } from "@/contracts/client";
import { hasWater, surfacePaths } from "@/components/app/ui/Vessel";
import { Credit } from "./CreditLine";
import { NoScriptLine } from "./NoScript";
import { SeaMark } from "./SeaParts";

export type SharePct = { pct: number; about: boolean };

/** The Vessel's geometry on the cards (viewBox 64): ring stroke 4, ring radius 30, water clip radius 25. */
const RING = { stroke: 4, r: 30, rIn: 25 };

/**
 * The Vessel in the landing's colours: the ring in the gauge track and the water, one solid line in the water colour at
 * 2 px whatever the card's scale over a flat water body at the theme's --sg-water-body (sea.css): the real share card's
 * 45% in dark, 30% in light. The app's own Vessel keeps its 12%: its number sits in the water. An unknown % or 0% draws
 * the empty ring.
 */
function SeaVessel({ pct, size }: { pct: number | null; size: number }) {
  const clip = `sg-vessel-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const water = hasWater(pct) ? surfacePaths(pct, 0.6, 0, RING.rIn) : null;
  return (
    <span className="sg-vessel" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <clipPath id={clip}>
            <circle cx="32" cy="32" r={RING.rIn} />
          </clipPath>
        </defs>
        <circle cx="32" cy="32" r={RING.r} fill="none" stroke="var(--g-track)" strokeWidth={RING.stroke} />
        {water ? (
          <g clipPath={`url(#${clip})`}>
            <path d={water.body} fill="var(--water)" style={{ fillOpacity: "var(--sg-water-body)" }} />
            <path
              d={water.line}
              fill="none"
              stroke="var(--water)"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ) : null}
      </svg>
    </span>
  );
}

/** The % real the card shares, or null while it is unknown. */
export function sharePct(r: WalletReport | null): SharePct | null {
  const p = r?.totals.pctReal;
  if (!p || p.value === null) return null;
  return { pct: p.value, about: "priceLag" in p ? p.priceLag : false };
}

/**
 * `ri`: its place in a reveal group (sea-motion.ts), when it is one. `live`: a live slot of its own (S7), so without
 * JavaScript its middle shows the still line (NoScript.tsx); `busy` marks that middle busy while the example loads.
 */
export function ShareCard({
  pct,
  variant,
  ri,
  live,
  busy,
}: {
  pct: SharePct | null;
  variant: "wide" | "square";
  ri?: number;
  live?: boolean;
  busy?: true;
}) {
  const headline = pct
    ? shareHeadline({ pct: sharePctOf(pct.pct, pct.about), example: true, about: pct.about })
    : `This example basket: ${NOT_AVAILABLE}.`;
  const wide = variant === "wide";
  return (
    <div className={`sg-card-share sg-card-${variant}`} data-testid={`share-card-${variant}`} data-ri={ri}>
      <span className="sg-card-brand">
        <SeaMark size={wide ? 22 : 16} />
        lowtide
      </span>
      <span className={live ? "sg-card-mid sg-live" : "sg-card-mid"} aria-busy={live ? busy : undefined}>
        <span className="sg-card-gauge">
          <SeaVessel pct={pct ? (pct.about ? 100 : pct.pct) : null} size={wide ? 128 : 72} />
        </span>
        <span className="sg-card-text">
          <b>
            {wide && pct ? (
              <>
                {headline.slice(0, headline.indexOf(" is "))} <br />
                {headline.slice(headline.indexOf(" is ") + 1)}
              </>
            ) : (
              headline
            )}
          </b>
          {wide ? <span>What’s your wallet really worth?</span> : null}
        </span>
        {live ? <NoScriptLine /> : null}
      </span>
      <span className="sg-card-foot">
        <Credit quotes={wide} />
      </span>
    </div>
  );
}
