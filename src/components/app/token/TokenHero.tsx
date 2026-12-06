/**
 * The top of the token view: what you hold and the price, then "If you sold … now" with the hero value, the On screen
 * line and the gap, the minimum out and the cross-check flag.
 */
import { NOT_AVAILABLE, SCREEN_ABOVE_SMALL_SALE_LABEL, type TokenDetail } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatLoss, formatPctChange, formatPrice, formatTokenAmount, formatUsd } from "@/lib/format";
import { HeroValue } from "../ui/HeroValue";
import { StatusPill } from "../ui/primitives";
import { PctStatusPill } from "../report/Holdings";

function sizeWords(pctOfBag: number): string {
  if (pctOfBag >= 99.5) return "all of it";
  if (Math.abs(pctOfBag - 50) < 0.5) return "half of it";
  return `${pctOfBag < 1 ? pctOfBag.toFixed(1) : Math.round(pctOfBag)}% of it`;
}

/** "You hold" the amount and symbol, then the price with its 24h change. */
export function HoldingLines({ detail, panel }: { detail: TokenDetail; panel: boolean }) {
  const h = detail.holding;
  const price = detail.price.usd.value;
  const change = detail.price.change24hPct.value;
  return (
    <div className={`flex flex-col gap-1 ${panel ? "" : "px-2"}`}>
      <p className="text-body font-medium text-fg-1">
        You hold {formatTokenAmount(h.amount.raw, h.amount.decimals)} {detail.token.symbol}
        {detail.example ? (
          <span className="ml-2 rounded-pill bg-surface-3 px-2 py-1 align-middle text-footnote font-medium text-fg-1">
            Example amount
          </span>
        ) : null}
      </p>
      <p className="text-callout text-fg-2">
        Price {price === null ? NOT_AVAILABLE : formatPrice(price)}
        {change !== null ? (
          <>
            {" · "}
            <span className={`font-medium ${change >= 0 ? "text-up" : "text-down"}`}>
              {formatPctChange(change)} in 24h
            </span>
          </>
        ) : null}
      </p>
    </div>
  );
}

/** What a sale of the chosen size pays now; `pctOfBag` is 100 for the whole bag. */
export function SaleHero({
  detail,
  address,
  received,
  onScreen,
  gap,
  pctOfBag,
  atLeast,
  flag,
  panel,
  column,
}: {
  detail: TokenDetail;
  address: string;
  received: number | null;
  onScreen: number | null;
  gap: number | null;
  pctOfBag: number;
  /** "At least $x": shown with the chart only. */
  atLeast: string | null;
  /** The cross-check flag, with the engine's line when it has one. */
  flag: { text: string | null } | null;
  panel: boolean;
  column: boolean;
}) {
  const h = detail.holding;
  const onScreenLine = (
    <p className="text-callout text-fg-2">
      On screen {onScreen === null ? NOT_AVAILABLE : formatUsd(onScreen)}
      {gap !== null ? (
        <>
          {" · "}
          <span className={`font-medium ${gap >= 0 ? "text-down" : "text-up"}`}>{formatLoss(gap)}</span>
        </>
      ) : null}
    </p>
  );
  return (
    <section
      aria-labelledby="sale-h"
      className={`flex flex-col gap-2 ${panel ? "" : "px-2 pt-2"}`}
      data-testid="token-hero"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="sale-h" className="text-callout text-fg-2">
          If you sold {sizeWords(pctOfBag)} now
        </h2>
        {column ? null : <StatusPill status={h.status} />}
      </div>
      <HeroValue value={received} countKey={`token:${address}:${detail.token.mint}`} />
      {column ? (
        // The whole bag's % real and status in one pill, on the right of the On screen line.
        <div className="flex items-center justify-between gap-4">
          {onScreenLine}
          <PctStatusPill h={h} size="lg" />
        </div>
      ) : (
        onScreenLine
      )}
      {atLeast ? (
        <p className="text-footnote text-fg-2" data-testid="at-least">
          {atLeast}
        </p>
      ) : null}
      {flag ? (
        <p className="flex items-start gap-2 pt-1 text-callout text-fg-2" data-testid="cross-check-flag">
          <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-warn" />
          <span>
            <span className="font-medium text-warn">{SCREEN_ABOVE_SMALL_SALE_LABEL}.</span>
            {flag.text ? ` ${flag.text}` : null}
          </span>
        </p>
      ) : null}
    </section>
  );
}
