/**
 * Review sale: the live quote for the size picked on the token page, laid out for a decision. Its rows are the token
 * page's receipt rows (ReceiptRows), from the same quote, so the page and the sheet never disagree: on screen, the
 * slip and the fees already inside it (shown, never taken off again), what comes back, the least it returns, the
 * network fee on top, "Lowtide fee: None" and the route, then the receipt's own credit line (the sheet covers the
 * page's).
 *
 * Nothing is signed or sent from Lowtide. A real wallet (read-only or connected) gets "Sell on Jupiter": Jupiter's
 * own swap page in a new tab, filled in with this token, USDC and the amount picked, where the person signs in their
 * own wallet. The example basket has nothing to sell.
 */
import type { TokenRef } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { jupiterSellUrl } from "@/lib/jupiter-link";
import { useWalletMode } from "../wallet-mode";
import { ProtectList, Sheet } from "../ui/Sheet";
import { buttonClass } from "../ui/primitives";
import { ReceiptFoot, ReceiptRows } from "../token/Receipt";
import { receiptLead, type ReceiptContext, type ReceiptSale } from "../token/receipt-rows";

/** One sale the person is reviewing: a measured size from the curve, or the whole bag. */
export type SellReview = {
  token: TokenRef;
  /** Raw amount to sell and its decimals. */
  sizeRaw: string;
  decimals: number;
  /** The receipt for this size, as the token page shows it. */
  receipt: ReceiptSale;
};

export function ReviewSellSheet({
  open,
  onClose,
  review,
  address,
  ctx,
}: {
  open: boolean;
  onClose: () => void;
  review: SellReview | null;
  address: string;
  /** The token's symbol, decimals, transfer fee and the network fee for one sale. */
  ctx: ReceiptContext;
}) {
  const mode = useWalletMode(address);
  if (!review) return null;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Review sale"
      sub={receiptLead(review.receipt)}
      testId="review-sell"
      footer={
        mode === "example" ? (
          <p className="rounded-tile bg-surface-1 p-4 text-center text-callout text-fg-2" data-testid="sell-example">
            This is the example basket, so there is nothing to sell here.
          </p>
        ) : (
          <SellOnJupiter review={review} />
        )
      }
    >
      {/* 12 px under the title's line, as the receipt card spaces its lead. */}
      <div className="-mt-1 flex flex-col">
        <ReceiptRows sale={review.receipt} ctx={ctx} />
        {/* Above the credit, so the CoinGecko credit ends the receipt. */}
        <p className="pb-3 pt-1 text-footnote text-fg-2" data-testid="priority-fee">
          Plus any priority fee your wallet adds.
        </p>
        <ReceiptFoot />
      </div>
      <ProtectList
        columns
        yes={["Show you this quote", "Open the same sale on Jupiter"]}
        no={["Ask you to sign", "Move your tokens"]}
      />
    </Sheet>
  );
}

/** The last block for a real wallet: Jupiter's swap page with this sale filled in, in a new tab. */
function SellOnJupiter({ review }: { review: SellReview }) {
  return (
    <>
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
        <Icon name="external" size={20} strokeWidth={2} className="lt-nudge-up" />
      </a>
      <p className="text-center text-footnote text-fg-2">
        Opens Jupiter in a new tab with this amount. You sign there, in your own wallet.
      </p>
    </>
  );
}
