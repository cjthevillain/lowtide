/**
 * The "If sold now" hero, the % real gauge and the breakdown of the gap ("Price slips as you sell", "No buyers right
 * now"). Phone: the hero on the page, then a card with the gauge, Share and the bar. Desktop: one card.
 * While quotes are still coming in (a partial report) the totals cover the tokens quoted so far, and say so; values
 * the engine is still working out show a placeholder, not "Not available".
 */
import { useEffect, useState, type ReactNode } from "react";
import { GAP_LABEL, NOT_AVAILABLE, PRICE_LAG_NOTE, type WalletReport } from "@/contracts/client";
import { ExampleLabel } from "@/components/ExampleLabel";
import { Icon } from "@/components/Icon";
import { formatLoss, formatUsd, moneyShown, pctRealWhole } from "@/lib/format";
import { barShares, isPendingValue, listRows, networkFeePerSale, networkFeePerSaleUsd, networkFeeWords } from "../data/report";
import { sharePct } from "../data/share";
import { Gauge } from "../ui/Gauge";
import { HeroValue } from "../ui/HeroValue";
import { rest, restedAt } from "../ui/motion";
import { Skeleton, Spinner, buttonClass } from "../ui/primitives";

export function pctWord(report: WalletReport): string | null {
  const p = report.totals.pctReal;
  if (p.value === null) return null;
  return p.priceLag ? "≈100%" : `${pctRealWhole(p.value)}%`;
}

/** "Getting sell quotes · 4 of 11" while a partial report fills in. */
export function ProgressLabel({ report, className = "" }: { report: WalletReport; className?: string }) {
  const p = report.progress;
  return (
    <span className={`flex items-center gap-2 whitespace-nowrap text-footnote text-fg-2 ${className}`} role="status" data-testid="progress">
      <Spinner size={12} className="text-accent" />
      Getting sell quotes · {p.rowsDone} of {p.rowsToQuote}
    </span>
  );
}

export function Summary({
  report,
  freshness,
  onShare,
}: {
  report: WalletReport;
  /** The freshness label (or the progress while quotes fill in) for the phone hero row; desktop has it in the header. */
  freshness: ReactNode;
  onShare: (() => void) | null;
}) {
  const t = report.totals;
  // The figures as shown: they add up to the cent (On screen − If sold now = the gap).
  const shown = moneyShown(t);
  const pct = t.pctReal;
  const partial = !report.progress.complete;
  const word = pctWord(report);
  const counted = report.holdings.filter((h) => h.inTotals).length;
  const waiting = listRows(report).length - counted;
  const gauge = (size: number, stroke: number, numberClass: string) => (
    <Gauge
      value={pct.value}
      priceLag={pct.value !== null && pct.priceLag}
      size={size}
      stroke={stroke}
      numberClass={numberClass}
      countKey={`wallet:${report.address}:pct`}
      label={word ? `${word} real${partial ? " so far" : ""}` : `% real: ${isPendingValue(pct) ? "still checking" : NOT_AVAILABLE}`}
    />
  );
  return (
    <section aria-labelledby="sold-now" className="flex flex-col lg:rounded-card lg:bg-surface-1 lg:p-6" data-testid="summary">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2 px-2 pb-8 pt-2 lg:p-0">
          <div className="flex items-center justify-between gap-3" data-guide="sold-now">
            {/* The label never wraps (seen on an iPhone SE); the status beside it gives way first. */}
            <h2 id="sold-now" className="shrink-0 whitespace-nowrap text-callout text-fg-2">
              If sold now
            </h2>
            <span className="min-w-0 lg:hidden">{freshness}</span>
          </div>
          {isPendingValue(t.ifSoldNowUsd) ? (
            <div className="flex flex-col gap-2" data-testid="hero-pending">
              <span className="sr-only">Still checking</span>
              <Skeleton className="h-15 w-64 rounded-tile" />
              <Skeleton className="h-5 w-56 rounded-tile" />
            </div>
          ) : (
            <>
              <HeroValue value={t.ifSoldNowUsd.value} countKey={`wallet:${report.address}:sold-now`} />
              <p className="text-callout text-fg-2" data-testid="on-screen-line" data-guide="on-screen">
                On screen {shown.onScreen === null ? NOT_AVAILABLE : formatUsd(shown.onScreen)}
                {shown.gap !== null ? (
                  <>
                    {" · "}
                    <span className={`font-medium ${shown.gap >= 0 ? "text-down" : "text-up"}`}>{formatLoss(shown.gap)}</span>
                  </>
                ) : null}
              </p>
            </>
          )}
          {partial && waiting > 0 ? (
            <p className="text-footnote text-fg-2" data-testid="partial-note">
              {counted
                ? `So far this counts the ${counted} ${counted === 1 ? "token" : "tokens"} quoted. ${waiting} more ${waiting === 1 ? "is" : "are"} on the way.`
                : `Sell quotes for ${waiting} ${waiting === 1 ? "token are" : "tokens are"} on the way.`}
            </p>
          ) : null}
          {report.example ? <ExampleLabel example={report.example} className="mt-2" /> : null}
        </div>
        <div className="hidden shrink-0 flex-col items-center lg:flex" data-guide="real">
          {gauge(96, 5, "text-title")}
          <span className="text-footnote text-fg-2">% real</span>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-card bg-surface-1 p-4 lg:mt-auto lg:rounded-none lg:bg-transparent lg:p-0 lg:pt-6">
        {/* Under 390 (the landing's small-phone rule) Share takes its own full row, 16 under the gauge, so the words
            beside the gauge keep two lines instead of five. */}
        <div className="flex items-center gap-3 lg:hidden max-[389.98px]:flex-wrap max-[389.98px]:gap-y-4" data-testid="score-row" data-guide="real">
          {gauge(64, 5, "text-body font-semibold")}
          <div className="min-w-0 flex-1">
            <p className="whitespace-nowrap text-body font-medium text-fg-1">
              {word ? `${word} real` : isPendingValue(pct) ? "Still checking" : NOT_AVAILABLE}
            </p>
            <p className="text-callout text-fg-2">{partial ? "of the screen price, so far" : "of the screen price"}</p>
          </div>
          {onShare && report.share ? (
            <button type="button" onClick={onShare} className={buttonClass("secondary", "chip", "shrink-0 max-[389.98px]:basis-full")}>
              Share {sharePct(report.share)}
            </button>
          ) : null}
        </div>
        <Breakdown report={report} />
        {pct.value !== null && pct.priceLag ? (
          <p className="flex items-start gap-2 text-footnote text-fg-2">
            <Icon name="info" size={16} className="mt-px shrink-0" />
            {PRICE_LAG_NOTE}
          </p>
        ) : null}
        <FeeLine report={report} />
      </div>
    </section>
  );
}

function Breakdown({ report }: { report: WalletReport }) {
  const t = report.totals;
  // Price slips + No buyers = the gap shown above, to the cent.
  const shown = moneyShown(t);
  const shares = barShares(t);
  // The bar grows once per wallet in this tab, like the numbers above it (not again on a resize or a page shown again).
  const barKey = `wallet:${report.address}:bar`;
  const [grown, setGrown] = useState(() => restedAt(barKey) !== undefined);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setGrown(true);
      rest(barKey, 1);
    });
    return () => cancelAnimationFrame(id);
  }, [barKey]);
  const rows: [string, string, number | null][] = [
    [GAP_LABEL.priceSlips, "bg-warn", shown.priceSlips],
    [GAP_LABEL.noBuyers, "bg-down", shown.noBuyers],
  ];
  return (
    <>
      {shares ? (
        <div
          className="flex h-2 gap-1"
          role="img"
          aria-label={`Of the screen price: ${pctRealWhole(shares.kept * 100)}% sells now, ${Math.round(shares.slips * 100)}% lost to price slips, ${Math.round(shares.noBuyers * 100)}% has no buyers.`}
        >
          {(
            [
              ["bg-accent", shares.kept],
              ["bg-warn", shares.slips],
              ["bg-down", shares.noBuyers],
            ] as const
          ).map(([cls, share], i) =>
            share > 0 ? (
              <span
                key={i}
                className={`lt-bar-part rounded-pill ${cls}`}
                style={{ flexGrow: grown ? share * 1000 : i === 0 ? 1 : 0, flexBasis: 0, minWidth: 8 }}
              />
            ) : null,
          )}
        </div>
      ) : null}
      <dl className="flex flex-col gap-3">
        {rows.map(([label, dot, v]) => (
          <div key={label} className="flex items-center justify-between gap-4">
            <dt className="flex items-center gap-2 text-callout text-fg-2">
              <span aria-hidden className={`size-2 shrink-0 rounded-pill ${dot}`} />
              {label}
            </dt>
            <dd className="text-callout font-medium text-fg-1">
              {v === null ? (
                isPendingValue(t.gap.totalUsd) ? (
                  <Skeleton className="h-5 w-16 rounded-tile" />
                ) : (
                  NOT_AVAILABLE
                )
              ) : v === 0 ? (
                formatUsd(0)
              ) : (
                formatLoss(v)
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
  const perSale = networkFeeWords(networkFeePerSale(report), networkFeePerSaleUsd(report));
  const inside: string[] = [];
  if (f.poolFeesUsd.value !== null && f.poolFeesUsd.value > 0) inside.push(`pool fees about ${formatUsd(f.poolFeesUsd.value)}`);
  if (f.transferFeesUsd.value !== null && f.transferFeesUsd.value > 0) inside.push(`token transfer fees about ${formatUsd(f.transferFeesUsd.value)}`);
  if (perSale === null && !inside.length) return null;
  return (
    <p className="text-footnote text-fg-3" data-testid="fee-line">
      {perSale !== null ? `Network fee on top: ${perSale} per sale.` : null}
      {perSale !== null && inside.length ? " " : null}
      {inside.length ? `Already inside the quotes: ${inside.join(", ")}.` : null}
    </p>
  );
}
