/**
 * "Pool activity": the trades of the token's biggest pool (TokenDetail.poolActivity, from the CoinGecko pool answer
 * the engine already reads), led by its 24-hour price path when the engine sends one (PricePath.tsx): buys and sells in the last 24 hours with the wallets behind them, then 5 minutes, 1 hour
 * and 6 hours with the price change. With no trades in 24 hours, one block says so instead of a table of zeros. Left
 * out when the page has no pool activity; never placeholder numbers.
 */
import { COINGECKO_API_URL, NOT_AVAILABLE, type PoolActivity, type PoolTradeWindow } from "@/contracts/client";
import { formatNumber, formatPctChange } from "@/lib/format";
import { DotLine } from "@/components/DotLine";
import { LocalTime } from "../ui/LocalTime";
import { PricePathBlock } from "./PricePath";

const count = (n: number) => formatNumber(n);

/** Which side had more distinct wallets in the last 24 hours, in words. */
export function poolActivitySentence(w: PoolTradeWindow): string {
  if (w.buys + w.sells === 0) return "No trades in this pool in the last 24 hours.";
  if (w.sellers > w.buyers) return "More wallets sold than bought in the last 24 hours.";
  if (w.buyers > w.sellers) return "More wallets bought than sold in the last 24 hours.";
  return "As many wallets bought as sold in the last 24 hours.";
}

/** "+4.3%" (up), "−8.6%" (down), "0.0%" (fg-2), or Not available. */
function PriceCell({ v }: { v: number | null }) {
  if (v === null) return <span className="whitespace-nowrap text-footnote text-fg-3">{NOT_AVAILABLE}</span>;
  const text = formatPctChange(v);
  const tone = text === "0.0%" ? "text-fg-2" : v > 0 ? "text-up" : "text-down";
  return <span className={tone}>{text}</span>;
}

function SplitBar({ w, height, gap }: { w: PoolTradeWindow; height: string; gap: string }) {
  if (w.buys + w.sells === 0)
    return <span aria-hidden className={`block w-full rounded-pill bg-surface-2 ${height}`} />;
  return (
    <span aria-hidden className={`flex w-full ${gap} ${height}`}>
      {w.buys ? <span className="rounded-pill bg-up" style={{ flexGrow: w.buys, flexBasis: 0, minWidth: 4 }} /> : null}
      {w.sells ? (
        <span className="rounded-pill bg-down" style={{ flexGrow: w.sells, flexBasis: 0, minWidth: 4 }} />
      ) : null}
    </span>
  );
}

const WINDOWS: ["m5" | "h1" | "h6", string][] = [
  ["m5", "5\u00a0min"],
  ["h1", "1 hour"],
  ["h6", "6 hours"],
];

// Phones: narrower columns so the table fits a 320 px screen (below 360 a little narrower still, so the bars keep
// room); from 640 px the design's widths.
const COLS =
  "grid grid-cols-[56px_48px_48px_minmax(0,1fr)_56px] gap-x-2 max-[359px]:grid-cols-[52px_40px_40px_minmax(0,1fr)_52px] max-[359px]:gap-x-1.5 sm:grid-cols-[88px_56px_56px_minmax(0,1fr)_72px] sm:gap-x-4";

export function PoolActivityCard({
  activity,
  name,
  card = "bg-surface-1",
}: {
  activity: PoolActivity;
  name: string;
  card?: string;
}) {
  const day = activity.trades.h24;
  const chip = card === "bg-surface-1" ? "bg-surface-2" : "bg-surface-3";
  const track = card === "bg-surface-1" ? "" : "[&_.bg-surface-2]:bg-surface-3";
  return (
    <section
      aria-labelledby="pool-activity-h"
      className={`flex flex-col gap-5 rounded-card p-5 ${card} ${track}`}
      data-testid="pool-activity"
    >
      {/* The title shares its row with the chip; the pool line under them takes the card's whole width. */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <h2 id="pool-activity-h" className="min-w-0 truncate text-body font-regular text-fg-1">
            Pool activity
            {/* Below 640 the page heading already names the token, and the name would be cut. */}
            <span className="max-sm:hidden">
              {"\u00a0·\u00a0"}
              {name}
            </span>
          </h2>
          <span
            className={`inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-pill px-3 text-footnote text-fg-2 ${chip}`}
            data-testid="pool-chip"
          >
            Last 24 hours
          </span>
        </div>
        <p className="text-footnote text-fg-3">
          <DotLine parts={[`Its biggest pool, ${activity.pool.name}`, <LocalTime key="at" iso={activity.at} />]} />
        </p>
      </div>

      {activity.pricePath ? <PricePathBlock path={activity.pricePath} /> : null}

      {day.buys + day.sells === 0 ? (
        // No trades in 24 hours: the 5 min, 1 hour and 6 hours windows sit inside it, so they are 0 too. One block.
        <div className={`flex flex-col gap-1 rounded-tile p-4 ${chip}`} data-testid="pool-no-trades">
          <p className="text-body font-regular text-fg-1">No trades in the last 24 hours</p>
          <p className="text-callout text-fg-2">0 buys and 0 sells, so there is nothing to split by hour.</p>
        </div>
      ) : (
        <PoolTrades activity={activity} />
      )}

      <p className="text-footnote text-fg-2" data-testid="pool-credit">
        Pool data:{" "}
        <a
          href={COINGECKO_API_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:text-fg-1"
        >
          CoinGecko API
        </a>
      </p>
    </section>
  );
}

/** The totals, the split bar, the sentence and the windows table, for a pool that traded in the last 24 hours. */
function PoolTrades({ activity }: { activity: PoolActivity }) {
  const day = activity.trades.h24;
  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-4" data-testid="pool-totals">
          <div className="flex flex-col">
            <span className="text-headline text-fg-1">{count(day.buys)} buys</span>
            <span className="text-footnote text-fg-2">by {count(day.buyers)} wallets</span>
          </div>
          <div className="flex flex-col items-end text-right">
            <span className="text-headline text-fg-1">{count(day.sells)} sells</span>
            <span className="text-footnote text-fg-2">by {count(day.sellers)} wallets</span>
          </div>
        </div>
        {day.buys + day.sells > 0 ? <SplitBar w={day} height="h-2" gap="gap-1" /> : null}
        <p className="text-pretty text-callout text-fg-1" data-testid="pool-sentence">
          {poolActivitySentence(day)}
        </p>
      </div>

      <div role="table" aria-label={`Trades in ${activity.pool.name} by window`} className="flex flex-col">
        {/* The labels sit on the head's bottom line. "Buys vs sells" fits one line from 375 px; on a smaller phone it
            wraps inside its row, which grows. */}
        <div role="row" className={`${COLS} min-h-8 items-end border-b border-hairline pb-1.5 text-footnote text-fg-2`}>
          <span role="columnheader">Window</span>
          <span role="columnheader" className="text-right">
            Buys
          </span>
          <span role="columnheader" className="text-right">
            Sells
          </span>
          <span role="columnheader">Buys vs sells</span>
          <span role="columnheader" className="text-right">
            Price
          </span>
        </div>
        {WINDOWS.map(([k, label], i) => {
          const w = activity.trades[k];
          return (
            <div
              key={k}
              role="row"
              className={`${COLS} h-11 items-center text-callout ${i < WINDOWS.length - 1 ? "border-b border-hairline" : ""}`}
              data-testid="pool-window"
            >
              <span role="rowheader" className="text-fg-2">
                {label}
              </span>
              <span role="cell" className="text-right text-fg-1">
                {count(w.buys)}
              </span>
              <span role="cell" className="text-right text-fg-1">
                {count(w.sells)}
              </span>
              <span role="cell" className="min-w-0">
                <SplitBar w={w} height="h-1.5" gap="gap-[3px]" />
                <span className="sr-only">
                  {count(w.buys)} {w.buys === 1 ? "buy" : "buys"} against {count(w.sells)}{" "}
                  {w.sells === 1 ? "sell" : "sells"}
                </span>
              </span>
              <span role="cell" className="text-right">
                <PriceCell v={activity.priceChangePct[k]} />
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
