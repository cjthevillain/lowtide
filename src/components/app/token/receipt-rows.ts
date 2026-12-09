/**
 * The receipt for one sale size, as rows: what it is worth on screen, what the price slips by (and the fees already
 * inside that), what comes back, the least it would accept, the network fee on top, Lowtide's fee and the route.
 * Built only from that size's own quote. "You get back" is On screen minus "Price slips as you sell", worked out from
 * the rounded cents, so the receipt adds up to the cent as printed.
 */
import { NOT_AVAILABLE, type CurvePoint, type Holding, type RouteStep } from "@/contracts/client";
import { MINUS, aboutUsd, formatSol, formatTokenAmount, formatUsd, shortAddress, toCents } from "@/lib/format";
import { isAll, isTestSale, keepsPct, stepAmount, stepName, testSaleUsd } from "./sale-steps";

/** One sale the receipt is for: a quoted size of the curve, or the wallet row's whole-bag quote. */
export type ReceiptSale = Pick<
  CurvePoint,
  | "sizeRaw"
  | "sizeUsd"
  | "pctOfBag"
  | "outcome"
  | "receivedUsd"
  | "pctReceived"
  | "at"
  | "minReceived"
  | "route"
  | "poolFeeUsd"
  | "poolFeeLegs"
  | "transferFeeUsd"
  | "transferFeeCapRaw"
> & {
  /** "all" for the whole bag, "test" for the $1 test sale. */
  size: "all" | "test" | "part";
  /** "9.8M DELIA" and "75%" / "$1" for the head line. */
  amount: string;
  name: string;
};

export type ReceiptContext = {
  symbol: string;
  decimals: number;
  /** The mint's transfer fee in bps (0 for none), null when unknown. */
  transferBps: number | null;
  networkFeeLamports: number | null;
  networkFeeUsd: number | null;
};

export type ReceiptRow = {
  id: string;
  label: string;
  value: string;
  note?: string;
  /** When the note's quote came back: shown after it in the visitor's clock, to the second. */
  at?: string;
  /** An "of which" row, inside the row above it. */
  indent?: boolean;
  /** The total line ("You get back"). */
  total?: boolean;
  /** A value that is not an amount ("Not available", "None"). */
  muted?: boolean;
  down?: boolean;
};

/** The whole-bag sale from the wallet row, for a token with no curve: its quote and the fees inside it. */
export function saleOfHolding(h: Holding, amount: string): ReceiptSale | null {
  const sell = h.sellNowUsd.value;
  const screen = h.onScreenUsd.value;
  if (h.quote.kind !== "quoted" || sell === null || screen === null) return null;
  const f = h.feesInQuote;
  return {
    sizeRaw: h.amount.raw,
    sizeUsd: screen,
    pctOfBag: 100,
    outcome: "quoted",
    receivedUsd: sell,
    pctReceived: screen > 0 ? (sell / screen) * 100 : null,
    at: h.quote.at,
    minReceived: null,
    route: null,
    poolFeeUsd: f?.poolUsd.value ?? null,
    poolFeeLegs: f && f.poolUsd.value !== null ? f.poolLegs : null,
    transferFeeUsd: f?.transferUsd.value ?? null,
    transferFeeCapRaw: null,
    size: "all",
    amount,
    name: "All",
  };
}

/** "If you sold 9.8M DELIA (75% of it) now". */
export function receiptLead(s: ReceiptSale): string {
  const part = s.size === "all" ? "all of it" : s.size === "test" ? `${s.name} worth` : `${s.name} of it`;
  return `If you sold ${s.amount} (${part}) now`;
}

const bpsWords = (bps: number) => `${(bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
const usdOrUnder = (v: number) => aboutUsd(v) ?? formatUsd(v);

/** A venue's name with its acronym in capitals, as the exchanges write it: Jupiter's "Pump.fun Amm" is "Pump.fun AMM". */
export const venueName = (venue: string) => venue.replace(/\b(Amm|Clmm|Cpmm|Dlmm)\b/g, (m) => m.toUpperCase());

/**
 * The venues of a route, each once, in order: "Pump.fun AMM → BisonFi". A no-break space after each arrow keeps it with
 * the venue it leads to, so a wrapped line starts with an arrow instead of ending with one.
 */
export const routeVenues = (route: RouteStep[]) =>
  [...new Set(route.map((s) => venueName(s.venue)))].join(" \u2192\u00a0");

/** The tokens a route goes through, each once: "DELIA → SOL → USDC"; a token with no known symbol by its short mint. */
export function routePath(route: RouteStep[]): string {
  const names = [
    route[0]!.inSymbol ?? shortAddress(route[0]!.inMint),
    ...route.map((s) => s.outSymbol ?? shortAddress(s.outMint)),
  ];
  return names.filter((n, i) => names.indexOf(n) === i).join(" → ");
}

/** The amounts the receipt prints, in cents: on screen, what comes back and the slip between them. */
export function receiptCents(s: ReceiptSale): { screen: number; back: number | null; slip: number | null } {
  const screen = toCents(s.sizeUsd);
  if (s.outcome === "no_route") return { screen, back: 0, slip: screen };
  if (s.outcome === "error" || s.receivedUsd === null) return { screen, back: null, slip: null };
  const back = toCents(s.receivedUsd);
  return { screen, back, slip: screen - back };
}

const cents = (c: number) => formatUsd(c / 100);
/** A slip as printed: "−$17.30", "$0.00", or "+$0.40" when the quote beats the screen price. */
const slipWords = (c: number) => (c > 0 ? `${MINUS}${cents(c)}` : c < 0 ? `+${cents(-c)}` : cents(0));

function feeRows(s: ReceiptSale, ctx: ReceiptContext): ReceiptRow[] {
  const legs = s.poolFeeLegs ?? null;
  const pool = s.poolFeeUsd ?? null;
  const swap: ReceiptRow =
    pool !== null
      ? {
          id: "swap-fees",
          label: "of which swap fees",
          value: usdOrUnder(pool),
          note: `From the fees the pools it trades through list${legs && legs.withFee < legs.total ? "; some list none" : ""}`,
        }
      : {
          id: "swap-fees",
          label: "of which swap fees",
          value: NOT_AVAILABLE,
          muted: true,
          // Only when the pools were read and none lists a fee: the fee is still paid, inside the quote. A pool that
          // could not be read says nothing.
          note: legs
            ? "Already inside the sale price. The pools it trades through don’t publish their fees."
            : undefined,
        };
  const bps = ctx.transferBps;
  const fee = s.transferFeeUsd ?? null;
  const cap = s.transferFeeCapRaw ?? null;
  const tax: ReceiptRow =
    bps === 0
      ? {
          id: "transfer-tax",
          label: "of which the token fee",
          value: "None",
          muted: true,
          note: `${ctx.symbol} takes no fee of its own`,
        }
      : bps === null || fee === null
        ? { id: "transfer-tax", label: "of which the token fee", value: NOT_AVAILABLE, muted: true }
        : {
            id: "transfer-tax",
            label: "of which the token fee",
            value: usdOrUnder(fee),
            note: `${bpsWords(bps)} of every sale${cap ? `, capped at ${formatTokenAmount(cap, ctx.decimals)} ${ctx.symbol}` : ""}`,
          };
  return [
    { ...swap, indent: true },
    { ...tax, indent: true },
  ];
}

export function receiptRows(s: ReceiptSale, ctx: ReceiptContext): ReceiptRow[] {
  const c = receiptCents(s);
  const rows: ReceiptRow[] = [
    {
      id: "on-screen",
      label: "On screen",
      value: cents(c.screen),
      note: `${s.amount} at CoinGecko’s price`,
    },
  ];
  if (s.outcome === "no_route") {
    rows.push(
      {
        id: "slips",
        label: "No buyers at this size",
        value: slipWords(c.screen),
        note: "Jupiter found no buyer for this amount.",
        down: true,
      },
      { id: "back", label: "You get back", value: cents(0), total: true },
    );
  } else if (c.back === null || c.slip === null) {
    rows.push(
      {
        id: "slips",
        label: "Price slips as you sell",
        value: NOT_AVAILABLE,
        muted: true,
        note: "The sell quote for this size failed. Try again in a moment.",
      },
      { id: "back", label: "You get back", value: NOT_AVAILABLE, muted: true, total: true },
    );
  } else {
    rows.push(
      {
        id: "slips",
        label: "Price slips as you sell",
        value: slipWords(c.slip),
        note: s.pctReceived !== null ? `${keepsPct(s.pctReceived)} of the screen price comes back` : undefined,
      },
      ...feeRows(s, ctx),
      {
        id: "back",
        label: "You get back",
        value: cents(c.back),
        note: "Jupiter sell quote",
        at: s.at,
        total: true,
      },
    );
    if (s.minReceived)
      rows.push({
        id: "at-least",
        label: "At least",
        value: formatUsd(s.minReceived.usd),
        note: `If the price moves ${bpsWords(s.minReceived.slippageBps)} before it lands`,
      });
  }
  const lamports = ctx.networkFeeLamports;
  rows.push(
    lamports === null
      ? { id: "network-fee", label: "Network fee, paid separately", value: NOT_AVAILABLE, muted: true }
      : {
          id: "network-fee",
          label: "Network fee, paid separately",
          value: aboutUsd(ctx.networkFeeUsd) ?? `about ${formatSol(lamports)}`,
          note: `${formatSol(lamports)}, once per sale. Not in the total.`,
        },
    {
      id: "lowtide-fee",
      label: "Lowtide fee",
      value: "None",
      muted: true,
      note: "Lowtide is read-only and charges nothing",
    },
  );
  return rows;
}

/** "You get back $345.74", said once the size stops changing. */
export function receiptAnnouncement(s: ReceiptSale): string {
  const c = receiptCents(s);
  return c.back === null ? "You get back: not available" : `You get back ${cents(c.back)}`;
}

/**
 * The receipt sale for step `i` of the curve. For the whole bag, `whole` gives the hero's own figures (the wallet
 * row's), so the hero and the receipt print the same cents.
 */
export function saleOfPoint(
  points: CurvePoint[],
  i: number,
  decimals: number,
  symbol: string,
  whole: { sizeUsd: number; receivedUsd: number | null } | null = null,
): ReceiptSale {
  const p = points[i]!;
  const all = isAll(points, i);
  const test = isTestSale(points, i);
  const base: ReceiptSale = {
    ...p,
    size: all ? "all" : test ? "test" : "part",
    amount: stepAmount(p, decimals, symbol),
    name: all ? "All" : test ? testSaleUsd(p) : stepName(points, i),
  };
  if (!all || !whole || p.outcome !== "quoted" || whole.receivedUsd === null) return base;
  const { sizeUsd, receivedUsd } = whole;
  return { ...base, sizeUsd, receivedUsd, pctReceived: sizeUsd > 0 ? (receivedUsd / sizeUsd) * 100 : p.pctReceived };
}
