/**
 * " · 3% token fee" after a holding's amount, for a token that charges a Token-2022 transfer fee (any status: the
 * fee does not depend on the quote). The row's reason line explains it; nothing shows when there is no fee or it
 * could not be read.
 */
import type { Holding } from "@/contracts/client";

/** 300 -> "3%", 150 -> "1.5%", 25 -> "0.25%". */
export const transferTaxPct = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

/**
 * `phone`: the phone row's sub-line shares its width with the status, so under 640 px the note always takes its own
 * line under the amount, with no dot: "3% token fee". No line starts with punctuation, whatever the symbol's length.
 * From 640 px it sits inline after the amount, " · 3% token fee".
 */
export function TransferTax({ h, phone = false }: { h: Holding; phone?: boolean }) {
  const bps = h.transferFeeBps.value;
  if (!bps) return null;
  if (phone)
    return (
      <span className="block text-warn sm:inline sm:whitespace-nowrap" data-testid="transfer-tax">
        <span className="hidden sm:inline">{" · "}</span>
        {transferTaxPct(bps)} token fee
      </span>
    );
  return (
    <span className="text-warn" data-testid="transfer-tax">
      {" · "}
      {transferTaxPct(bps)} token fee
    </span>
  );
}
