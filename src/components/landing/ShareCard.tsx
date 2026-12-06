/**
 * The example share cards (S7, and the Share view in S4): the share-card design, Sea glass colours, with the example
 * basket's live % real. One number only: no amounts, no address.
 */
import { NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { Credit } from "./CreditLine";
import { NoScriptLine } from "./NoScript";
import { ArcGauge, SeaMark } from "./SeaParts";
import { shareHeadline } from "./share-pct";
import { wholePct } from "./pct";

export type SharePct = { pct: number; about: boolean };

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
    ? shareHeadline({ pct: wholePct(pct.pct), example: true, about: pct.about })
    : `This example basket: ${NOT_AVAILABLE}.`;
  const wide = variant === "wide";
  return (
    <div className={`sg-card-share sg-card-${variant}`} data-testid={`share-card-${variant}`} data-ri={ri}>
      <span className="sg-card-glow" aria-hidden="true" />
      <span className="sg-card-brand">
        <SeaMark size={wide ? 22 : 16} />
        lowtide
      </span>
      <span className={live ? "sg-card-mid sg-live" : "sg-card-mid"} aria-busy={live ? busy : undefined}>
        <span className="sg-card-gauge">
          {/* strokes 4.5 and 5 in the 56 viewBox, as in the mock-up */}
          <ArcGauge
            pct={pct?.pct ?? null}
            about={pct?.about}
            size={wide ? 128 : 72}
            stroke={wide ? (4.5 * 128) / 56 : (5 * 72) / 56}
          />
          {wide ? <small aria-hidden="true">% real</small> : null}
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
