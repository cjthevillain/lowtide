/**
 * One row of the wallet report, as the contract wants it, from the snapshot's current state. What every row carries
 * comes from baseOf; then one builder per state of the row's sale: notQuoted (not asked, or still on its way), failed,
 * noRoute and routed. On screen is always the CoinGecko price x the amount; the cross-check only flags (rules.ts).
 * The "What we see" lines are worded in holding-reasons.ts.
 */
import {
  pctRealOf,
  type CrossCheck,
  type ExitDoor,
  type Holding,
  type SourceId,
  type Unknown,
  type UnknownReason,
} from "@/contracts";
import { poolMoneyForSale } from "@/contracts/rules";
import { usdOf } from "./amounts";
import { bestPool, exitDoorOf, idlePool, liquidityOf, noRouteStatus, pctOfBag, routedStatus } from "./classify";
import { lookalikeRefOf, reasonsOf } from "./holding-reasons";
import { crossCheckOf, doorSamplesOf, quoteOutUsd } from "./quote-value";
import { saleFeesOf } from "./sale-fees";
import {
  noRouteReasonOf,
  type NoRouteQuote,
  type QuoteFailed,
  type QuoteResult,
  type RouteQuote,
} from "./sources/jupiter";
import type { Row } from "./rows";
import type { WalletSnapshot } from "./snapshot";
import { errorReason, iso } from "./sourced";

/** What every row carries, whatever its sale says. */
type Base = Pick<
  Holding,
  | "snapshotId"
  | "token"
  | "amount"
  | "priceUsd"
  | "onScreenUsd"
  | "change24hPct"
  | "transferFeeBps"
  | "frozen"
  | "biggestPoolReserveUsd"
  | "liquidityUsd"
  | "biggestPoolIdle"
  | "biggestPoolVolume24hUsd"
>;

/** A row whose quotes are back: it has a CoinGecko price, a screen value and its full sale. */
type QuotedRow = Row & { price: Row["price"] & { usd: number }; onScreenCg: number; full: QuoteResult };

/** What every quoted row says about its sale, whatever came back: the cross-check and the exit door. */
type Sold = { crossCheck: CrossCheck; exitDoor: ExitDoor };

/** One row of the report, as the contract wants it, from the snapshot's current state. */
export function holdingOf(snap: WalletSnapshot, r: Row): Holding {
  return withLoss(saleOf(snap, r));
}

/** A row before its loss is added: what each state of its sale builds. */
type Sale = Omit<Holding, "lostUsd">;

function saleOf(snap: WalletSnapshot, r: Row): Sale {
  const base = baseOf(snap, r);
  if (!isQuoted(r)) return notQuoted(r, base);
  const sold: Sold = {
    crossCheck: crossCheckOf(snap, r, r.price.usd),
    exitDoor: r.curveDoor ?? exitDoorOf(doorSamplesOf(snap, r, r.price.usd), false),
  };
  const full = r.full;
  if (full.kind === "error") return failed(r, full, base, sold);
  if (full.kind === "no_route") return noRoute(snap, r, full, base, sold);
  const currency = snap.quoteCurrency.get(full.outMint);
  if (!currency) return failed(r, full, base, sold);
  return routed(r, full, currency, base, sold);
}

/**
 * What selling the whole amount loses against the screen: on screen minus sell now, with both of their sources and
 * the later time. Unknown (with sell now's reason, else on screen's) when either is.
 */
export function withLoss<H extends Pick<Holding, "onScreenUsd" | "sellNowUsd">>(h: H): H & Pick<Holding, "lostUsd"> {
  const on = h.onScreenUsd;
  const sell = h.sellNowUsd;
  if (on.value === null || sell.value === null) {
    const unknown = sell.value === null ? sell : on;
    return { ...h, lostUsd: { value: null, reason: unknown.value === null ? unknown.reason : "not_applicable" } };
  }
  return {
    ...h,
    lostUsd: {
      value: on.value - sell.value,
      source: "lowtide",
      from: [...new Set([...sourcesOf(on), ...sourcesOf(sell)])],
      at: on.at > sell.at ? on.at : sell.at,
    },
  };
}

type Input = Exclude<SourceId, "lowtide">;
const sourcesOf = (m: { source: SourceId; from?: Input[] }): Input[] =>
  m.source === "lowtide" ? (m.from ?? []) : [m.source];

function isQuoted(r: Row): r is QuotedRow {
  return r.plan === "quote" && r.done && r.full !== null && r.price.usd !== null && r.onScreenCg !== null;
}

function baseOf(snap: WalletSnapshot, r: Row): Base {
  const priceAt = iso(r.price.at);
  const priceUnknown: Unknown = {
    value: null,
    reason: r.price.status === "not_listed" ? "not_listed" : "no_price",
    source: "coingecko",
    at: priceAt,
  };
  return {
    snapshotId: snap.id,
    token: r.token,
    amount: { raw: r.amountRaw.toString(), decimals: r.facts.decimals, source: r.amountSource, at: iso(r.amountAt) },
    ...(r.price.usd === null || r.onScreenCg === null
      ? { priceUsd: priceUnknown, onScreenUsd: priceUnknown }
      : {
          priceUsd: { value: r.price.usd, source: "coingecko", at: priceAt },
          onScreenUsd: { value: r.onScreenCg, source: "lowtide", from: [r.amountSource, "coingecko"], at: priceAt },
        }),
    change24hPct:
      r.price.change24hPct !== null ? { value: r.price.change24hPct, source: "coingecko", at: priceAt } : priceUnknown,
    transferFeeBps:
      r.transfer !== null
        ? { value: r.transfer.bps, source: "solana_rpc", at: iso(r.factsAt) }
        : {
            value: null,
            reason: "source_error",
            source: "solana_rpc",
            note: "The token fee in force could not be read.",
          },
    frozen: r.frozen,
    ...poolFieldsOf(r),
  };
}

/** The biggest pool CoinGecko names for the token (its top pool, plus its pool list when read) and its liquidity. */
function poolFieldsOf(
  r: Row,
): Pick<Base, "biggestPoolReserveUsd" | "liquidityUsd" | "biggestPoolIdle" | "biggestPoolVolume24hUsd"> {
  const biggest = bestPool([...r.topPools, ...(r.poolList ?? [])]);
  const usable = (v: number | null): v is number => v !== null && Number.isFinite(v) && v >= 0;
  const liquidity = liquidityOf(r);
  return {
    ...(biggest && usable(biggest.reserveUsd)
      ? { biggestPoolReserveUsd: { value: biggest.reserveUsd, source: "coingecko", at: iso(biggest.at) } }
      : {}),
    ...(liquidity ? { liquidityUsd: { value: liquidity.usd, source: "coingecko", at: iso(liquidity.at) } } : {}),
    ...(biggest ? { biggestPoolIdle: idlePool(biggest) } : {}),
    ...(biggest && usable(biggest.volume24hUsd)
      ? { biggestPoolVolume24hUsd: { value: biggest.volume24hUsd, source: "coingecko", at: iso(biggest.at) } }
      : {}),
  };
}

/** Rows without a quote: not quoted on purpose (frozen, dust, no price), or still on their way. */
function notQuoted(r: Row, base: Base): Sale {
  const pending = r.plan === "quote";
  const reason: UnknownReason = pending ? "pending" : "not_requested";
  return {
    ...base,
    sellNowUsd: { value: null, reason, source: "jupiter" },
    pctReal: { value: null, reason },
    quote: {
      kind: "not_quoted",
      reason: pending ? "pending" : r.plan === "frozen" ? "frozen" : r.plan === "dust" ? "dust" : "no_price",
    },
    crossCheck: { kind: "not_checked", reason },
    screenAboveSmallSale: false,
    status: r.lookalike ? "lookalike" : pending ? "checking" : "not_checked",
    exitDoor: { kind: "unknown", reason },
    lookalikeOf: r.lookalike ? lookalikeRefOf(r.lookalike) : null,
    feesInQuote: null,
    inTotals: false,
    notInTotalsReason: r.plan === "frozen" ? "frozen" : r.plan === "unpriced" ? "no_price" : "not_quoted",
    reasons: reasonsOf(r, { kind: "not_quoted" }),
  };
}

/** The sell quote failed, or its sale currency has no price: Not available, out of the totals. */
function failed(r: QuotedRow, full: QuoteFailed | RouteQuote, base: Base, sold: Sold): Sale {
  const reason: UnknownReason = full.kind === "error" ? errorReason(full.error) : "no_price";
  const at = iso(full.at);
  return {
    ...base,
    sellNowUsd: { value: null, reason, source: "jupiter", at },
    pctReal: { value: null, reason },
    quote:
      full.kind === "error"
        ? { kind: "error", source: "jupiter", at, error: full.error, message: full.message.slice(0, 280) || null }
        : {
            kind: "error",
            source: "coingecko",
            at,
            error: "bad_response",
            message: "The sale currency has no price right now.",
          },
    crossCheck: sold.crossCheck,
    screenAboveSmallSale: sold.crossCheck.kind === "screen_above",
    status: "unavailable",
    exitDoor: sold.exitDoor.kind === "unknown" ? sold.exitDoor : { kind: "unknown", reason },
    lookalikeOf: null,
    feesInQuote: null,
    inTotals: false,
    notInTotalsReason: "quote_failed",
    reasons: reasonsOf(r, { kind: "failed", crossCheck: sold.crossCheck, at: full.at }),
  };
}

/** No route for the whole bag: a measured 0, No buyers or Dead by the token's pools (every pool CoinGecko named). */
function noRoute(snap: WalletSnapshot, r: QuotedRow, full: NoRouteQuote, base: Base, sold: Sold): Sale {
  const best = bestPool([...r.topPools, ...(r.poolList ?? [])]);
  // What the biggest pool holds for a sale: never more than the token's liquidity, so the wallet and Check agree.
  const poolMoney = best ? poolMoneyForSale(best.reserveUsd, liquidityOf(r)?.usd ?? null) : null;
  const small = r.small?.kind === "route" ? r.small : null;
  const smallOut = small ? quoteOutUsd(snap, small) : null;
  const at = iso(full.at);
  return {
    ...base,
    sellNowUsd: { value: 0, source: "jupiter", at },
    pctReal: pctRealOf(0, r.onScreenCg, at, [r.amountSource, "coingecko", "jupiter"]),
    quote: {
      kind: "no_route",
      source: "jupiter",
      at,
      inMint: r.mint,
      inAmountRaw: r.amountRaw.toString(),
      noRouteReason: noRouteReasonOf(full.code),
    },
    crossCheck: sold.crossCheck,
    screenAboveSmallSale: sold.crossCheck.kind === "screen_above",
    status: r.lookalike ? "lookalike" : noRouteStatus(best),
    exitDoor: sold.exitDoor,
    lookalikeOf: r.lookalike ? lookalikeRefOf(r.lookalike) : null,
    feesInQuote: null,
    inTotals: true,
    notInTotalsReason: null,
    reasons: reasonsOf(r, {
      kind: "no_route",
      crossCheck: sold.crossCheck,
      at: full.at,
      hasPool: best !== null,
      dead: noRouteStatus(best) === "dead",
      poolMoney,
      smallSale:
        small && smallOut !== null && smallOut > 0 && r.smallRaw !== null
          ? { usd: smallOut, pctOfBag: pctOfBag(r.smallRaw, r.amountRaw), at: small.at }
          : null,
    }),
  };
}

/** A route: the sale pays its output at the sale currency's CoinGecko price. */
function routed(
  r: QuotedRow,
  full: RouteQuote,
  currency: { usd: number; decimals: number },
  base: Base,
  sold: Sold,
): Sale {
  const sell = usdOf(full.outAmount, currency.decimals, currency.usd);
  const at = iso(full.at);
  const pctReal = pctRealOf(sell, r.onScreenCg, at, [r.amountSource, "coingecko", "jupiter"]);
  return {
    ...base,
    sellNowUsd: { value: sell, source: "lowtide", from: ["jupiter", "coingecko"], at },
    pctReal,
    quote: {
      kind: "quoted",
      source: "jupiter",
      at,
      inMint: r.mint,
      inAmountRaw: r.amountRaw.toString(),
      outMint: full.outMint,
      outAmountRaw: full.outAmount.toString(),
      outDecimals: currency.decimals,
      outUsd: sell,
      routeLegs: full.legs.length || null,
      jupiterPriceImpactPct: full.priceImpactPct,
      slippageBps: full.slippageBps,
    },
    crossCheck: sold.crossCheck,
    screenAboveSmallSale: sold.crossCheck.kind === "screen_above",
    status: r.lookalike ? "lookalike" : pctReal.value !== null ? routedStatus(pctReal.raw) : "price_slips",
    exitDoor: sold.exitDoor,
    lookalikeOf: r.lookalike ? lookalikeRefOf(r.lookalike) : null,
    feesInQuote: feesInQuoteOf(r, full),
    inTotals: true,
    notInTotalsReason: null,
    reasons: reasonsOf(r, {
      kind: "routed",
      crossCheck: sold.crossCheck,
      at: full.at,
      priceLag: pctReal.value !== null && pctReal.priceLag,
    }),
  };
}

/** The fees already inside the whole-bag quote; the token page's curve prices every size with the same helper. */
function feesInQuoteOf(r: QuotedRow, full: RouteQuote): NonNullable<Holding["feesInQuote"]> {
  const pf = r.poolFees;
  const fees = saleFeesOf(r.amountRaw, r.facts.decimals, r.price.usd, r.transfer, pf);
  return {
    transferUsd:
      fees.transferUsd === null
        ? { value: null, reason: "source_error", source: "solana_rpc", note: "The fee in force is not known." }
        : { value: fees.transferUsd, source: "lowtide", from: ["solana_rpc", "coingecko"], at: iso(r.factsAt) },
    poolUsd:
      pf && fees.poolUsd !== null
        ? { value: fees.poolUsd, source: "lowtide", from: ["jupiter", "coingecko"], at: iso(pf.at) }
        : {
            value: null,
            reason: pf ? "not_listed" : "source_error",
            source: "coingecko",
            // Unknown, never 0: the fee is still paid, inside the quote's out amount.
            note: pf
              ? "Already inside the sale price. The pools it trades through don’t publish their fees."
              : "The pools it trades through could not be read.",
          },
    poolLegs: { withFee: pf?.withFee ?? 0, total: pf?.total ?? full.legs.length },
  };
}
