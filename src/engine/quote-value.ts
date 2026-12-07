/**
 * What a row's quotes are worth: a quote's output in USD at the CoinGecko price of the sale currency, the cross-check
 * of the CoinGecko price against the probe, and the exit door's samples from the row's own two quotes.
 */
import type { CrossCheck } from "@/contracts";
import { CROSS_CHECK_MIN_BAG_USD } from "@/contracts/rules";
import { usdOf } from "./amounts";
import { compareUnitPrices, pctOfBag, unitPriceOf, type DoorSample } from "./classify";
import type { QuoteResult, RouteQuote } from "./sources/jupiter";
import type { Row } from "./rows";
import type { WalletSnapshot } from "./snapshot";
import { errorReason, iso } from "./sourced";

/** USD value of a quote's output (USDC or wSOL) at the CoinGecko price of that currency; null when not priced. */
export function quoteOutUsd(snap: Pick<WalletSnapshot, "quoteCurrency">, q: RouteQuote): number | null {
  const c = snap.quoteCurrency.get(q.outMint);
  return c ? usdOf(q.outAmount, c.decimals, c.usd) : null;
}

/** The exit door's two samples from the wallet's own quotes: the probe (when it is a sale of its own) and the full sale. */
export function doorSamplesOf(snap: Pick<WalletSnapshot, "quoteCurrency">, r: Row, unitPriceUsd: number): DoorSample[] {
  const probePct = r.smallRaw !== null ? Math.min(pctOfBag(r.smallRaw, r.amountRaw), 99.999) : 0;
  return [
    doorSampleOf(snap, r, unitPriceUsd, r.small, r.smallRaw, probePct),
    doorSampleOf(snap, r, unitPriceUsd, r.full, r.amountRaw, 100),
  ].filter((s): s is DoorSample => s !== null);
}

function doorSampleOf(
  snap: Pick<WalletSnapshot, "quoteCurrency">,
  r: Row,
  unitPriceUsd: number,
  q: QuoteResult | null,
  raw: bigint | null,
  pct: number,
): DoorSample | null {
  if (!q || raw === null) return null;
  const screenUsd = usdOf(raw, r.facts.decimals, unitPriceUsd);
  const common = { pctOfBag: pct, amountRaw: raw, screenUsd, at: iso(q.at) };
  if (q.kind === "no_route") return { ...common, outcome: "no_route", keepsPct: 0 };
  if (q.kind === "error") return { ...common, outcome: "error", keepsPct: null, errorReason: errorReason(q.error) };
  const out = quoteOutUsd(snap, q);
  return out === null
    ? { ...common, outcome: "error", keepsPct: null }
    : { ...common, outcome: "quoted", keepsPct: (out / screenUsd) * 100 };
}

/**
 * The cross-check of a quoted row (rules.ts, cross-check v2): the probe is the row's own small sale, or its full sale
 * when the bag is worth less than the probe size. A probe that failed or found no route leaves it not checked.
 */
export function crossCheckOf(
  snap: Pick<WalletSnapshot, "quoteCurrency"> & Partial<Pick<WalletSnapshot, "probes">>,
  r: Row,
  coingeckoUnitUsd: number,
): CrossCheck {
  // A bag worth under the probe size is its own probe: nothing separate to compare, so no flag (rules.ts).
  if (r.onScreenCg !== null && r.onScreenCg < CROSS_CHECK_MIN_BAG_USD)
    return { kind: "not_checked", reason: "not_applicable" };
  // Watch snapshots take no probe.
  if (snap.probes === false) return { kind: "not_checked", reason: "not_requested" };
  const probe = r.smallRaw !== null ? r.small : r.full;
  const raw = r.smallRaw ?? r.amountRaw;
  if (!probe) return { kind: "not_checked", reason: "not_requested" };
  if (probe.kind === "error") return { kind: "not_checked", reason: errorReason(probe.error) };
  if (probe.kind === "no_route") return { kind: "not_checked", reason: "not_applicable" };
  const out = quoteOutUsd(snap, probe);
  if (out === null) return { kind: "not_checked", reason: "no_price" };
  return compareUnitPrices(
    coingeckoUnitUsd,
    unitPriceOf(raw, r.facts.decimals, out),
    iso(probe.at),
    usdOf(raw, r.facts.decimals, coingeckoUnitUsd),
  );
}
