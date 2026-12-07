/**
 * " · 3% transfer tax" after a holding's amount, for a token that charges a Token-2022 transfer fee (any status: the
 * fee does not depend on the quote). The row's reason line explains it; nothing shows when there is no fee or it
 * could not be read.
 */
import type { Holding } from "@/contracts/client";

/** 300 -> "3%", 150 -> "1.5%", 25 -> "0.25%". */
export const transferTaxPct = (bps: number) => `${Number((bps / 100).toFixed(2))}%`;

/**
 * `phone`: the phone row's sub-line shares its width with the status, so under 640 px it reads " · 3% tax" and keeps
 * the whole note on screen (the amount gives way first).
 */
export function TransferTax({ h, phone = false }: { h: Holding; phone?: boolean }) {
  const bps = h.transferFeeBps.value;
  if (!bps) return null;
  return (
    <span className={`text-warn ${phone ? "shrink-0 whitespace-pre" : ""}`} data-testid="transfer-tax">
      {" · "}
      {transferTaxPct(bps)} {phone ? <span className="hidden sm:inline">transfer </span> : "transfer "}tax
    </span>
  );
}
