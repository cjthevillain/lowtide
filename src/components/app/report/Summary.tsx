/**
 * The "If sold now" hero, the % real Vessel and the breakdown of the gap ("Price slips as you sell", "No buyers right
 * now"). Phone: the hero on the page, then a card with the Vessel, Share and the bar. Desktop: one card.
 * The first time a wallet's report shows, the tide goes out: from the screen value down to If sold now (useTide.ts).
 * While quotes are still coming in, the rows still checking count at their screen price, so the number is a running
 * tide that steps down with each poll, and the words say "so far".
 */
import type { ReactNode } from "react";
import { GAP_LABEL, NOT_AVAILABLE, PRICE_LAG_NOTE, pctParts, type WalletReport } from "@/contracts/client";
import { ExampleLabel } from "@/components/ExampleLabel";
import { Icon } from "@/components/Icon";
import { formatLoss, formatUsd, pctRealLabel, pctRealWhole } from "@/lib/format";
import { barShares, isPendingValue, networkFeePerSale, networkFeeWords } from "../data/report";
import { sharePct } from "../data/share";
import { HeroValue } from "../ui/HeroValue";
import { Skeleton, buttonClass } from "../ui/primitives";
import { pctWord } from "./Progress";
import {
  BreakdownValue,
  LiveVessel,
  OnScreenLine,
  TideBar,
  TideHero,
  TideLabel,
  useFadeOnChange,
  useFirstFade,
} from "./TideParts";
import { useTideSummary, type SummaryFrame, type Tide } from "./useTide";

/** The Vessel's accessible name: "75% real", "83% real so far", "% real: still checking". */
function vesselLabel(report: WalletReport, frame: SummaryFrame): string {
  const t = frame.target;
  if (t.complete) {
    const word = pctWord(report);
    return word ? `${word} real` : `% real: ${NOT_AVAILABLE}`;
  }
  if (!t.available || t.done === 0) return "% real: still checking";
  return `${pctRealLabel(t.fig.pct, t.priceLag)}% real so far`;
}

/** The phone score row's two lines. */
function scoreWords(report: WalletReport, frame: SummaryFrame): [string, string] {
  const t = frame.target;
  if (!t.available) {
    return t.complete ? [NOT_AVAILABLE, "of the screen price"] : ["Still checking", "of the screen price, so far"];
  }
  if (!t.complete) {
    if (t.done === 0) return ["Checking", "sell quotes on the way"];
    const n = frame.moving ? pctRealLabel(frame.fig.pct) : pctRealLabel(t.fig.pct, t.priceLag);
    // "so far" rides on the first line (as the Vessel's label says it), so the second line is the same one-liner
    // as at rest and the words never change height when the last quote lands.
    return [`${n}% real so far`, "of the screen price"];
  }
  // While the number moves it reads "94%"; "real" joins it once it settles.
  if (frame.moving) return [`${pctRealLabel(frame.fig.pct)}%`, "of the screen price"];
  return [`${pctWord(report)} real`, "of the screen price"];
}

export function Summary({
  report,
  tide,
  freshness,
  onShare,
}: {
  report: WalletReport;
  tide: Tide;
  /** The freshness label (or the progress while quotes fill in) for the phone hero row; desktop has it in the header. */
  freshness: ReactNode;
  onShare: (() => void) | null;
}) {
  const frame = useTideSummary(tide);
  const target = frame.target;
  const t = report.totals;
  const pct = t.pctReal;
  const label = vesselLabel(report, frame);
  const [score, scoreSub] = scoreWords(report, frame);
  const scoreRef = useFadeOnChange<HTMLParagraphElement>(score);
  const fadeRef = useFirstFade<HTMLElement>(tide.fadeIn);
  const vessel = (size: number, numberClass: string) => (
    <LiveVessel tide={tide} target={target} size={size} numberClass={numberClass} label={label} />
  );
  const word = pctWord(report);
  return (
    <section
      ref={fadeRef}
      aria-labelledby="sold-now"
      className="flex flex-col lg:rounded-card lg:bg-surface-1 lg:p-6"
      data-testid="summary"
      data-tide={frame.settling ? "moving" : "rest"}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2 px-4 pb-8 pt-2 lg:p-0">
          <div className="flex items-center justify-between gap-3" data-guide="sold-now">
            {/* The label never wraps (seen on an iPhone SE); the status beside it gives way first. */}
            <h2 id="sold-now" className="shrink-0 whitespace-nowrap text-callout text-fg-2">
              <TideLabel frame={frame} />
            </h2>
            {/* One line high whatever it holds; the freshness label takes the progress's place as a new element. */}
            <span key={target.complete ? "fresh" : "progress"} className="flex h-5 min-w-0 items-center lg:hidden">
              {freshness}
            </span>
          </div>
          {target.available ? (
            <>
              <TideHero frame={frame} exact={target.fig.sold} />
              <OnScreenLine frame={frame} />
            </>
          ) : isPendingValue(t.ifSoldNowUsd) ? (
            <div className="flex flex-col gap-2" data-testid="hero-pending">
              <span className="sr-only">Still checking</span>
              <Skeleton className="h-15 w-64 rounded-tile" />
              <Skeleton className="h-5 w-56 rounded-tile" />
            </div>
          ) : (
            <HeroValue value={t.ifSoldNowUsd.value} />
          )}
          {report.example ? <ExampleLabel example={report.example} className="mt-2" /> : null}
        </div>
        <div className="hidden shrink-0 flex-col items-center lg:flex" data-guide="real">
          {vessel(96, "text-title")}
          <span key={target.complete ? "real" : "so-far"} className="text-footnote text-fg-2">
            {target.complete ? "% real" : "% real so far"}
          </span>
        </div>
      </div>

      {/* From 1024 px the bar sits 32 px under the figures; when the card is stretched beside the gap card, the spare
          room goes above the fee line, at the card's foot. */}
      <div className="flex flex-col gap-4 rounded-card bg-surface-1 p-4 lg:flex-1 lg:rounded-none lg:bg-transparent lg:p-0 lg:pt-8">
        {/* Under 390 (the landing's small-phone rule) Share takes its own full row, 16 under the Vessel, so the words
            beside the Vessel keep two lines instead of five. */}
        <div
          className="flex items-center gap-3 lg:hidden max-[389.98px]:flex-wrap max-[389.98px]:gap-y-4"
          data-testid="score-row"
          data-guide="real"
        >
          {vessel(64, "text-body font-semibold")}
          <div className="min-w-0 flex-1">
            <p ref={scoreRef} className="whitespace-nowrap text-body font-regular text-fg-1">
              {score}
            </p>
            <p className="text-callout text-fg-2">{scoreSub}</p>
          </div>
          {/* Below 1024 the pill says "Share" (the % is beside it, by the Vessel), so the words keep two lines;
              its name keeps the %. */}
          {onShare && report.share ? (
            <button
              type="button"
              onClick={onShare}
              aria-label={`Share ${sharePct(report.share)}`}
              className={buttonClass("secondary", "chip", "shrink-0 max-[389.98px]:basis-full")}
              data-testid="share-phone"
            >
              Share
            </button>
          ) : !target.complete && target.available ? (
            // Share comes with the last quote; until then its place is kept, so the words and the page do not move.
            <span
              aria-hidden
              className={buttonClass("secondary", "chip", "invisible shrink-0 max-[389.98px]:basis-full")}
              data-testid="share-placeholder"
            >
              Share
            </span>
          ) : null}
        </div>
        <Breakdown report={report} frame={frame} />
        {pct.value !== null && pct.priceLag ? (
          <p className="flex items-start gap-2 text-footnote text-fg-2">
            <Icon name="info" size={16} className="mt-px shrink-0" />
            {PRICE_LAG_NOTE}
          </p>
        ) : null}
        <FeeLine report={report} />
      </div>
      {/* Screen readers hear the progress as it goes (the progress label), then the result once, when the last quote is in. */}
      <span className="sr-only" role="status" data-testid="tide-announce">
        {frame.landed && !frame.moving && target.available && word
          ? `If sold now ${formatUsd(target.fig.sold)}, ${word} real.`
          : ""}
      </span>
    </section>
  );
}

function Breakdown({ report, frame }: { report: WalletReport; frame: SummaryFrame }) {
  const t = report.totals;
  const target = frame.target;
  const shares = barShares(t);
  // The bar's words are the target's: what the drawing comes to rest at. The three add up to 100, with % real as shown.
  const parts = shares ? pctParts(t.pctReal.value ?? shares.kept * 100, shares.slips, shares.noBuyers) : null;
  const barLabel = target.complete
    ? parts
      ? `Of the screen price: ${parts.kept}% sells now, ${parts.slips}% lost to price slips, ${parts.noBuyers}% has no buyers.`
      : null
    : target.available
      ? `Of the screen price so far: ${pctRealWhole(target.fig.pct)}% sells now.`
      : null;
  const rows: [string, string, number][] = [
    [GAP_LABEL.priceSlips, "bg-warn", frame.fig.slips],
    [GAP_LABEL.noBuyers, "bg-down", frame.fig.noBuyers],
  ];
  return (
    <>
      {target.available && barLabel ? <TideBar frame={frame} label={barLabel} /> : null}
      <dl className="flex flex-col gap-3">
        {rows.map(([label, dot, v]) => (
          <div key={label} className="flex items-center justify-between gap-4">
            <dt className="flex items-center gap-2 text-callout text-fg-2">
              <span aria-hidden className={`size-2 shrink-0 rounded-pill ${dot}`} />
              {label}
            </dt>
            <dd className="text-callout font-regular text-fg-1">
              {/* While quotes come in, a loss can still grow: a dash, not a figure that looks final ($0.00). It holds
                  the figure's box (the widest it can be), so nothing moves when the figure comes. */}
              {!target.complete ? (
                <span
                  className="lt-steady justify-items-end text-fg-3"
                  data-widest={formatLoss(target.fig.screen)}
                  data-testid="breakdown-pending"
                >
                  <span aria-hidden>–</span>
                  <span className="sr-only">Still checking</span>
                </span>
              ) : target.available ? (
                <BreakdownValue value={v} widest={target.fig.screen} />
              ) : isPendingValue(t.gap.totalUsd) ? (
                <Skeleton className="h-5 w-16 rounded-tile" />
              ) : (
                NOT_AVAILABLE
              )}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

/**
 * Fees are shown next to the totals, never taken off them again: pool and Token-2022 transfer fees are already inside
 * the quotes (so inside "If sold now"); the network fee is paid on top, in SOL, and shown in dollars at SOL's price
 * ("under $0.01"). Only known estimates are listed.
 */
function FeeLine({ report }: { report: WalletReport }) {
  const f = report.totals.fees;
  const perSale = networkFeeWords(networkFeePerSale(report));
  const inside: string[] = [];
  if (f.poolFeesUsd.value !== null && f.poolFeesUsd.value > 0)
    inside.push(`pool fees about ${formatUsd(f.poolFeesUsd.value)}`);
  if (f.transferFeesUsd.value !== null && f.transferFeesUsd.value > 0)
    inside.push(`token fees about ${formatUsd(f.transferFeesUsd.value)}`);
  if (perSale === null && !inside.length) return null;
  return (
    <p className="text-pretty text-footnote text-fg-3 lg:mt-auto" data-testid="fee-line">
      {perSale !== null ? `Network fee, paid separately: ${perSale} per sale.` : null}
      {perSale !== null && inside.length ? " " : null}
      {inside.length ? `Already inside the quotes: ${inside.join(", ")}.` : null}
    </p>
  );
}
