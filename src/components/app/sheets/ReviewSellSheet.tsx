/**
 * Review sell: the live quote for the size picked on the token page, laid out for a decision. Built only from the
 * payload: what you sell, what comes back, the least it returns at the quote's slippage, the on-screen value, the
 * route (folded away, as under the token page's chart), the fees already inside the quote (shown, never taken off
 * again), the network fee in dollars ("Under $0.01") and "Lowtide fee: None".
 *
 * Nothing is signed or sent from Lowtide. A real wallet (read-only or connected) gets "Sell on Jupiter": Jupiter's
 * own swap page in a new tab, filled in with this token, USDC and the amount picked, where the person signs in their
 * own wallet. The example basket has nothing to sell.
 */
import { NOT_AVAILABLE, type Holding, type MinReceived, type RouteStep, type TokenRef } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { capitalise, formatRawAmount, formatUsd, formatUtc } from "@/lib/format";
import { networkFeeWords } from "../data/report";
import { USDC_MINT, jupiterSellUrl } from "@/lib/jupiter-link";
import { useWalletMode } from "../wallet-mode";
import { ProtectList, Sheet } from "../ui/Sheet";
import { buttonClass } from "../ui/primitives";
import { RouteSteps, atLeastLabel, stepsWords } from "../token/RouteSteps";

/** One sale the person is reviewing: a measured size from the curve, or the whole bag. */
export type SellReview = {
  token: TokenRef;
  /** Raw amount to sell and its decimals. */
  sizeRaw: string;
  decimals: number;
  /** Share of the bag (100 = all of it). */
  pctOfBag: number;
  /** What the quote pays back, in USD. */
  receivedUsd: number;
  /** On-screen value of that amount. */
  onScreenUsd: number;
  /** When the quote was taken. */
  at: string;
  /** Jupiter's minimum out for this size (null when its quote did not send one, or there is no measured point). */
  minReceived: MinReceived | null;
  /** The route Jupiter found for this size, step by step (null when not known). */
  route: RouteStep[] | null;
};

export function ReviewSellSheet({
  open,
  onClose,
  review,
  holding,
  address,
  networkFeeLamports,
  networkFeeUsd = null,
}: {
  open: boolean;
  onClose: () => void;
  review: SellReview | null;
  /** The wallet row (full-bag quote: slippage, route legs, out token). */
  holding: Holding;
  address: string;
  /** Network fee estimate for one sale, from the wallet report (null when that is not loaded or not known). */
  networkFeeLamports: number | null;
  /** The same in USD at SOL's price (null when that price is not known: the row keeps SOL). */
  networkFeeUsd?: number | null;
}) {
  const mode = useWalletMode(address);
  if (!review) return null;
  const q = holding.quote.kind === "quoted" ? holding.quote : null;
  const whole = review.pctOfBag >= 100;
  const outMint = review.minReceived?.mint ?? review.route?.at(-1)?.outMint ?? q?.outMint;
  const outSymbol = outMint === USDC_MINT ? " USDC" : "";
  // The least this size's own quote would accept (Jupiter's minimum out); never worked out here.
  const atLeast = review.minReceived?.usd ?? null;
  const legs = review.route ? null : whole && q?.routeLegs ? q.routeLegs : null;
  const fee = networkFeeLamports;
  // Fees inside the whole-bag quote (estimates). For a smaller size they are inside that quote too, at their own size.
  const inQuote = holding.feesInQuote;
  const transferBps = holding.transferFeeBps.value;
  const feeRows: [string, string][] = !inQuote
    ? []
    : [
        [
          "Pool fees, inside the quote",
          !whole
            ? "Included"
            : inQuote.poolUsd.value === null
              ? NOT_AVAILABLE
              : `About ${formatUsd(inQuote.poolUsd.value)}`,
        ],
        ...(transferBps === null || transferBps > 0
          ? ([
              [
                "Transfer fee, inside the quote",
                !whole
                  ? "Included"
                  : inQuote.transferUsd.value === null
                    ? NOT_AVAILABLE
                    : `About ${formatUsd(inQuote.transferUsd.value)}`,
              ],
            ] as [string, string][])
          : []),
      ];
  const feeWords = networkFeeWords(fee, networkFeeUsd);
  const routeWords = review.route
    ? `Jupiter · ${stepsWords(review.route)}`
    : legs
      ? `Jupiter · ${legs} ${legs === 1 ? "step" : "steps"}`
      : "Jupiter";
  const above: [string, string][] = [
    ["You sell", `${formatRawAmount(review.sizeRaw, review.decimals)} ${review.token.symbol}`],
    ["You get about", `${formatUsd(review.receivedUsd)}${outSymbol}`],
    [atLeastLabel(review.minReceived), atLeast === null ? NOT_AVAILABLE : `${formatUsd(atLeast)}${outSymbol}`],
    ["On screen value", formatUsd(review.onScreenUsd)],
  ];
  const below: [string, string][] = [
    ...feeRows,
    ["Network fee", feeWords === null ? NOT_AVAILABLE : capitalise(feeWords)],
    ["Lowtide fee", "None"],
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Review sell" testId="review-sell">
      <div className="flex flex-col">
        <Rows rows={above} first />
        {review.route ? (
          // Folded by default, like "Route for this size" under the token page's chart; opened, the steps as there.
          <details className="group border-t border-hairline" data-testid="review-route">
            <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-4 py-2 text-callout [&::-webkit-details-marker]:hidden">
              <span className="text-fg-2">Route</span>
              <span className="flex items-center gap-2 font-semibold text-fg-1" data-row="Route">
                {routeWords}
                <Icon name="down" size={18} className="shrink-0 text-fg-2 transition-transform group-open:rotate-180" />
              </span>
            </summary>
            <div className="mb-2 rounded-tile bg-surface-1 px-3">
              <RouteSteps route={review.route} />
            </div>
          </details>
        ) : (
          <Rows rows={[["Route", routeWords]]} />
        )}
        <Rows rows={below} />
      </div>
      <p className="text-footnote text-fg-2">
        Plus any priority fee your wallet adds.{" "}
        <span className="whitespace-nowrap">Jupiter quote · {formatUtc(review.at)}</span>
      </p>
      <ProtectList
        columns
        yes={["Show you this quote", "Open the same sale on Jupiter"]}
        no={["Ask you to sign", "Move your tokens"]}
      />
      {mode === "example" ? (
        <p className="rounded-tile bg-surface-1 p-4 text-center text-callout text-fg-2" data-testid="sell-example">
          This is the example basket, so there is nothing to sell here.
        </p>
      ) : (
        <SellOnJupiter review={review} />
      )}
    </Sheet>
  );
}

/** Label and value rows, each under a hairline but the very first. */
function Rows({ rows, first = false }: { rows: [string, string][]; first?: boolean }) {
  return (
    <dl className="flex flex-col">
      {rows.map(([k, v], i) => (
        <div
          key={k}
          className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 ${i || !first ? "border-t border-hairline" : ""}`}
        >
          <dt className="flex min-h-10 items-center py-2 text-callout text-fg-2">{k}</dt>
          <dd className="text-right text-callout font-semibold text-fg-1" data-row={k}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The last block for a real wallet: Jupiter's swap page with this sale filled in, in a new tab. */
function SellOnJupiter({ review }: { review: SellReview }) {
  return (
    <div className="flex flex-col gap-2">
      <a
        href={jupiterSellUrl(review.token.mint, review.sizeRaw, review.decimals)}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass("primary", "control", "w-full")}
        // The whole name in one string: a visually hidden suffix gets a stray space before its comma in some readers.
        aria-label="Sell on Jupiter, opens in a new tab"
        data-testid="sell-on-jupiter"
      >
        Sell on Jupiter
        <Icon name="external" size={20} strokeWidth={2} />
      </a>
      <p className="text-center text-footnote text-fg-2">
        Opens Jupiter in a new tab with this amount. You sign there, in your own wallet.
      </p>
    </div>
  );
}
