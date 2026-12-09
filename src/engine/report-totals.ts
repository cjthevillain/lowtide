/**
 * A wallet report's totals and fee estimates, summed from the rows in the totals: on screen, if sold now, % real, the
 * gap (price slips and no buyers), the fees on top, and the row counts.
 */
import {
  StatusPill,
  pctRealOf,
  sumKnown,
  type FeeEstimates,
  type Holding,
  type PartialTotals,
  type Unknown,
  type WalletReport,
} from "@/contracts";
import { WSOL_MINT } from "@/contracts/constants";
import type { WalletSnapshot } from "./snapshot";
import { iso } from "./sourced";

/** Where a total's numbers come from. */
export type Src = "coingecko" | "jupiter" | "solana_rpc" | "example";

/**
 * Fee estimates for a set of rows in the totals (the whole wallet, or the one row of a token page). None of them is
 * taken off "If sold now": the network fee is paid on top in SOL, once per sale (rows with a route); transfer and pool
 * fees are already inside the quotes.
 */
export function feeEstimatesOf(snap: WalletSnapshot, inT: Holding[], pending: boolean, at: string): FeeEstimates {
  const derived = (value: number, from: ("solana_rpc" | "coingecko" | "jupiter")[]) => ({
    value,
    source: "lowtide" as const,
    from,
    at,
  });
  const quoted = inT.filter((h) => h.feesInQuote !== null);
  const legs = quoted.reduce(
    (a, h) => ({
      withFee: a.withFee + h.feesInQuote!.poolLegs.withFee,
      total: a.total + h.feesInQuote!.poolLegs.total,
    }),
    { withFee: 0, total: 0 },
  );
  const transfer = quoted.length ? sumKnown(quoted.map((h) => h.feesInQuote!.transferUsd)) : 0;
  const pool = legs.withFee ? quoted.reduce((s, h) => s + (h.feesInQuote!.poolUsd.value ?? 0), 0) : null;
  const sol = snap.quoteCurrency.get(WSOL_MINT);
  const routed = inT.filter((h) => h.quote.kind === "quoted").length;
  const nf = snap.networkFee;
  const lamports = (sales: number): FeeEstimates["networkFeeLamports"] =>
    nf
      ? { value: nf.value.perSaleLamports * sales, source: "lowtide", from: ["solana_rpc"], at: iso(nf.at) }
      : { value: null, reason: "source_error", source: "solana_rpc" };
  const usd = (sales: number): FeeEstimates["networkFeeUsd"] =>
    nf && sol
      ? {
          value: ((nf.value.perSaleLamports * sales) / 1e9) * sol.usd,
          source: "lowtide",
          from: ["solana_rpc", "coingecko"],
          at: iso(Math.max(nf.at, sol.at)),
        }
      : { value: null, reason: nf ? "no_price" : "source_error", source: nf ? "coingecko" : "solana_rpc" };
  return {
    networkFeeLamports: lamports(routed),
    networkFeeUsd: usd(routed),
    networkFeePerSaleLamports: lamports(1),
    networkFeePerSaleUsd: usd(1),
    transferFeesUsd:
      transfer === null
        ? { value: null, reason: "source_error", source: "solana_rpc", note: "A token fee in force is not known." }
        : derived(transfer, ["solana_rpc", "coingecko"]),
    poolFeesUsd:
      pool === null
        ? {
            value: null,
            reason: pending ? "pending" : "not_listed",
            source: "coingecko",
            note: "Already inside the sale prices. The pools these sales trade through don’t publish their fees.",
          }
        : derived(pool, ["jupiter", "coingecko"]),
    poolFeeLegs: legs,
    inIfSoldNow: false,
  };
}

/**
 * The totals of the rows in them (`inT`), at `at`. With none in them every total is unknown: pending while quotes
 * are still coming in.
 */
export function totalsOf(
  snap: WalletSnapshot,
  holdings: Holding[],
  pending: boolean,
  at: string,
): WalletReport["totals"] {
  const amountSrc: Src = snap.example ? "example" : "solana_rpc";
  const inT = holdings.filter((h) => h.inTotals);
  const fees = feeEstimatesOf(snap, inT, pending, at);
  const byStatus = Object.fromEntries(
    StatusPill.options.map((s) => [s, holdings.filter((h) => h.status === s).length]),
  ) as WalletReport["totals"]["counts"]["byStatus"];
  const counts = {
    holdings: holdings.length,
    inTotals: inT.length,
    notInTotals: holdings.length - inT.length,
    byStatus,
  };
  if (!inT.length) {
    const none: Unknown = pending
      ? { value: null, reason: "pending", note: "Sell quotes are still coming in." }
      : { value: null, reason: "not_applicable", note: "Nothing here has both a price and a sell quote." };
    const gap = { totalUsd: none, priceSlipsUsd: none, noBuyersUsd: none };
    return { onScreenUsd: none, ifSoldNowUsd: none, pctReal: none, gap, fees, counts };
  }
  const derived = <V extends number>(value: V, from: Src[] = [amountSrc, "coingecko", "jupiter"]) => ({
    value,
    source: "lowtide" as const,
    from,
    at,
  });
  const screen = inT.reduce((s, h) => s + h.onScreenUsd.value!, 0);
  const sell = inT.reduce((s, h) => s + h.sellNowUsd.value!, 0);
  const noBuyers = inT.filter((h) => h.quote.kind === "no_route").reduce((s, h) => s + h.onScreenUsd.value!, 0);
  const slips = inT
    .filter((h) => h.quote.kind === "quoted")
    .reduce((s, h) => s + (h.onScreenUsd.value! - h.sellNowUsd.value!), 0);
  return {
    onScreenUsd: derived(screen, [amountSrc, "coingecko"]),
    ifSoldNowUsd: derived(sell, ["jupiter", "coingecko"]),
    pctReal: pctRealOf(sell, screen, at, [amountSrc, "coingecko", "jupiter"]),
    gap: { totalUsd: derived(screen - sell), priceSlipsUsd: derived(slips), noBuyersUsd: derived(noBuyers) },
    fees,
    counts,
  };
}

/** A row whose sell quote is still on its way in a partial report. */
const isChecking = (h: Holding) => h.quote.kind === "not_quoted" && h.quote.reason === "pending";

/**
 * The running figures of a partial report: the rows in the totals so far, plus the rows still checking at their
 * screen price (they join the totals when their quote lands). Rows left out for good never count.
 */
export function partialTotalsOf(holdings: Holding[], at: string, amountSrc: Src): PartialTotals {
  const counted = holdings.filter((h) => h.onScreenUsd.value !== null && (h.inTotals || isChecking(h)));
  if (!counted.length) {
    const none: Unknown = { value: null, reason: "pending", note: "Sell quotes are still coming in." };
    return { onScreenUsd: none, ifSoldNowUsd: none, pctReal: none };
  }
  const screen = counted.reduce((s, h) => s + h.onScreenUsd.value!, 0);
  const sell = counted.reduce((s, h) => s + (h.inTotals ? h.sellNowUsd.value! : h.onScreenUsd.value!), 0);
  const derived = (value: number, from: Src[]) => ({ value, source: "lowtide" as const, from, at });
  return {
    onScreenUsd: derived(screen, [amountSrc, "coingecko"]),
    ifSoldNowUsd: derived(sell, [amountSrc, "coingecko", "jupiter"]),
    pctReal: pctRealOf(sell, screen, at, [amountSrc, "coingecko", "jupiter"]),
  };
}
