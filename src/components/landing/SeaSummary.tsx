/**
 * The summary block the hero's peek card and S4's app window share: "If sold now", the big number, on screen and the
 * gap (SummaryHead), and the gauge card with its bar (GaugeCard), from the live example snapshot (live.tsx).
 */
import { type ReactNode } from "react";
import { NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { formatLoss, moneyShown, pctRealLabel } from "@/lib/format";
import { LocalDay, LocalTime } from "@/components/app/ui/LocalTime";
import { quotesIn, type Live } from "./live";
import { ArcGauge, Cents, GapBar, money, pctRealWords } from "./SeaParts";
import { barWeights, quotedAt } from "./sea-view";
import { Vessel } from "@/components/app/ui/Vessel";

/** The loading words under 390, where the long ones would push "If sold now" onto two lines. */
const META_LOADING_SHORT = "Example · Getting quotes…";

/**
 * "Example · quoted 16:37" (the visitor's clock), "Example · recorded 2 Dec, 18:13" for the recorded example,
 * "Example · 4 of 6 quotes in", or what is going on.
 */
export function quoteMeta(report: Live<WalletReport>): ReactNode {
  if (report.state === "loading") return "Example · Asking for live sell quotes…";
  if (report.state === "unavailable") return `Example · ${NOT_AVAILABLE}`;
  const r = report.data;
  if (!r.progress.complete) return `Example · ${quotesIn(r)}`;
  return (
    <>
      Example · {report.recorded ? "recorded" : "quoted"} <LocalTime iso={quotedAt(r)} />
    </>
  );
}

/**
 * The summary block shared by the hero peek and the app window: "If sold now", the big number, on screen and gap.
 * `drain` is the number to draw while the peek drains; screen readers get the real value.
 */
export function SummaryHead({
  report,
  idPrefix,
  drain,
}: {
  report: Live<WalletReport>;
  idPrefix: string;
  drain?: number;
}) {
  const r = report.state === "ready" ? report.data : null;
  const t = r?.totals;
  // On screen − If sold now = the gap, to the cent as shown.
  const shown = t ? moneyShown(t, r?.holdings) : null;
  const loading = report.state === "loading";
  return (
    <div className="sg-sum-head">
      <div className="sg-sum-top">
        <span className="sg-sum-label" id={`${idPrefix}-label`}>
          If sold now
        </span>
        <span
          className="sg-sum-meta"
          data-state={
            report.state !== "ready"
              ? report.state
              : report.recorded
                ? "recorded"
                : r?.progress.complete
                  ? "live"
                  : "filling"
          }
        >
          <i aria-hidden="true" />
          {/* One line: below 390 it ends in an ellipsis where it does not fit, and the loading and recorded words are shorter. */}
          {loading || (r && report.state === "ready" && report.recorded) ? (
            <>
              <span className="sg-sum-meta-t sg-meta-long">{quoteMeta(report)}</span>
              <span className="sg-sum-meta-t sg-meta-short">
                {r ? (
                  <>
                    Example · recorded <LocalDay iso={quotedAt(r)} />
                  </>
                ) : (
                  META_LOADING_SHORT
                )}
              </span>
            </>
          ) : (
            <span className="sg-sum-meta-t">{quoteMeta(report)}</span>
          )}
        </span>
      </div>
      <p
        className={`sg-sum-big${t && t.ifSoldNowUsd.value !== null ? "" : " is-na"}`}
        data-testid={`${idPrefix}-value`}
      >
        {loading ? (
          <span className="sg-skel sg-skel-big" />
        ) : drain !== undefined ? (
          <>
            <span aria-hidden="true">
              <Cents usd={drain} />
            </span>
            <span className="sg-sr">
              <Cents usd={shown?.ifSoldNow ?? null} />
            </span>
          </>
        ) : (
          <Cents usd={shown?.ifSoldNow ?? null} />
        )}
      </p>
      <p className="sg-sum-line">
        {loading ? (
          <span className="sg-skel" style={{ width: 200 }} />
        ) : (
          <>
            On screen {money(shown?.onScreen ?? null)} ·{" "}
            <b className="sg-gap">{shown?.gap == null ? NOT_AVAILABLE : formatLoss(shown.gap)}</b>
          </>
        )}
      </p>
    </div>
  );
}

/**
 * The inner card: gauge, "81% real", "of the screen price" (and the Share button in the app window), and the bar.
 * While the peek drains, `drain` holds the % real to draw (100 down to the real one) and how far along it is (0 to 1).
 * The app window (`vessel`) shows the app's own % real Vessel, at rest; the hero's peek keeps the arc.
 * The hero's peek has no bar (`bar={false}`): its rows say the same in words, and the bar's key lives in the app window.
 */
export function GaugeCard({
  report,
  share,
  drain,
  vessel = false,
  bar = true,
}: {
  report: Live<WalletReport>;
  share?: ReactNode;
  drain?: { pct: number; p: number };
  vessel?: boolean;
  bar?: boolean;
}) {
  const r = report.state === "ready" ? report.data : null;
  const p = r?.totals.pctReal;
  const pct = p?.value ?? null;
  const about = p && "priceLag" in p ? p.priceLag : false;
  return (
    <div className="sg-gcard">
      <div className="sg-gcard-row">
        {vessel ? (
          <Vessel size={56} level={pct} text={pctRealLabel(pct, about) ?? "–"} />
        ) : (
          <ArcGauge pct={report.state === "loading" ? null : drain ? drain.pct : pct} about={about} />
        )}
        <div className="sg-gcard-t">
          <b>
            {report.state === "loading" ? (
              <span className="sg-skel" style={{ width: 80 }} />
            ) : drain ? (
              <>
                <span aria-hidden="true">{pctRealWords(drain.pct, about)}</span>
                <span className="sg-sr">{pctRealWords(pct, about)}</span>
              </>
            ) : (
              pctRealWords(pct, about)
            )}
          </b>
          <span>of the screen price</span>
        </div>
        {share}
      </div>
      {bar && <GapBar weights={r ? barWeights(r) : null} drain={drain?.p} />}
    </div>
  );
}
