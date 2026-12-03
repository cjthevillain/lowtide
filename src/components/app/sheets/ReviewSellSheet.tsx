/**
 * Review sell: the live quote for the size picked on the token page, laid out for a decision. Built only from the
 * payload: what you sell, what comes back, the least it returns at the quote's slippage, the on-screen value, the
 * route, the fees already inside the quote (shown, never taken off again), the network fee and "Lowtide fee: None".
 *
 * Nothing is sent from here. A read-only wallet gets "Connect to sell". A connected owner gets "Continue in wallet"
 * only when SELL_SEND_ENABLED is on (off in production); it hands the reviewed quote to `onConfirm`.
 */
import { useNavigate } from "@tanstack/react-router";
import { NOT_AVAILABLE, type Holding, type MinReceived, type RouteStep, type TokenRef } from "@/contracts/client";
import { formatRawAmount, formatSol, formatUsd, formatUtc } from "@/lib/format";
import { ConnectWalletButton } from "../ConnectButton";
import { useWalletMode } from "../WalletMenu";
import { SELL_SEND_ENABLED } from "../flags";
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

export type SellHandoff = SellReview & { address: string };

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export function ReviewSellSheet({
  open,
  onClose,
  review,
  holding,
  address,
  networkFeeLamports,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  review: SellReview | null;
  /** The wallet row (full-bag quote: slippage, route legs, out token). */
  holding: Holding;
  address: string;
  /** Network fee estimate for one sale, from the wallet report (null when that is not loaded or not known). */
  networkFeeLamports: number | null;
  /** The hand-off to the signing step (not built yet). */
  onConfirm?: (sale: SellHandoff) => void;
}) {
  const mode = useWalletMode(address);
  const navigate = useNavigate();
  if (!review) return null;
  const q = holding.quote.kind === "quoted" ? holding.quote : null;
  const whole = review.pctOfBag >= 100;
  const outMint = review.minReceived?.mint ?? review.route?.at(-1)?.outMint ?? q?.outMint;
  const outSymbol = outMint === USDC ? " USDC" : "";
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
        ["Pool fees, inside the quote", !whole ? "Included" : inQuote.poolUsd.value === null ? NOT_AVAILABLE : `About ${formatUsd(inQuote.poolUsd.value)}`],
        ...(transferBps === null || transferBps > 0
          ? ([
              [
                "Transfer fee, inside the quote",
                !whole ? "Included" : inQuote.transferUsd.value === null ? NOT_AVAILABLE : `About ${formatUsd(inQuote.transferUsd.value)}`,
              ],
            ] as [string, string][])
          : []),
      ];
  const rows: [string, string][] = [
    ["You sell", `${formatRawAmount(review.sizeRaw, review.decimals)} ${review.token.symbol}`],
    ["You get about", `${formatUsd(review.receivedUsd)}${outSymbol}`],
    [atLeastLabel(review.minReceived), atLeast === null ? NOT_AVAILABLE : `${formatUsd(atLeast)}${outSymbol}`],
    ["On screen value", formatUsd(review.onScreenUsd)],
    ["Route", review.route ? `Jupiter · ${stepsWords(review.route)}` : legs ? `Jupiter · ${legs} ${legs === 1 ? "step" : "steps"}` : "Jupiter"],
    ...feeRows,
    ["Network fee", fee === null ? NOT_AVAILABLE : `About ${formatSol(fee)}`],
    ["Lowtide fee", "None"],
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Review sell" testId="review-sell" wide>
      <dl className="flex flex-col">
        {rows.map(([k, v], i) => (
          <div key={k} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 ${i ? "border-t border-hairline" : ""}`}>
            <dt className="flex min-h-10 items-center py-2 text-callout text-fg-2">{k}</dt>
            <dd className="text-right text-callout font-semibold text-fg-1" data-row={k}>
              {v}
            </dd>
            {k === "Route" && review.route ? (
              <dd className="col-span-2 mb-2 rounded-tile bg-surface-1 px-3">
                <RouteSteps route={review.route} />
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      <p className="text-footnote text-fg-2">Plus any priority fee your wallet adds. Jupiter quote · {formatUtc(review.at)}</p>
      <ProtectList columns yes={["Show you this quote", "Build the swap for your wallet"]} no={["Sign for you", "Move tokens without your signature"]} />
      <SheetAction
        mode={mode}
        connectLabel="Connect to sell"
        readyLabel="Continue in wallet"
        onReady={() => onConfirm?.({ ...review, address })}
        onConnected={(a) => {
          if (a !== address) {
            onClose();
            void navigate({ to: "/w/$address", params: { address: a } });
          }
        }}
      />
    </Sheet>
  );
}

/** The last step of a review sheet: connect, hand off (flag on), or say that sending opens later. */
export function SheetAction({
  mode,
  connectLabel,
  readyLabel,
  onReady,
  onConnected,
}: {
  mode: "example" | "connected" | "read-only";
  connectLabel: string;
  readyLabel: string;
  onReady: () => void;
  onConnected: (address: string) => void;
}) {
  if (mode === "example") {
    return <p className="rounded-tile bg-surface-1 p-4 text-center text-callout text-fg-2">This is the example basket. There is nothing to sign here.</p>;
  }
  if (mode === "read-only") {
    return (
      <div className="flex flex-col gap-2">
        <ConnectWalletButton label={connectLabel} variant="primary" className="w-full" icon={false} onConnected={onConnected} />
        <p className="text-center text-footnote text-fg-2">Connecting reads your address only.</p>
      </div>
    );
  }
  if (!SELL_SEND_ENABLED) {
    return (
      <div className="flex flex-col gap-2" data-testid="send-off">
        <p className="rounded-tile bg-surface-1 p-4 text-center text-callout text-fg-2">Signing from Lowtide opens soon. Nothing is signed or sent here.</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={onReady} className={buttonClass("primary", "control", "w-full")} data-testid="continue-in-wallet">
        {readyLabel}
      </button>
      <p className="text-center text-footnote text-fg-2">You’ll sign this in your wallet.</p>
    </div>
  );
}
