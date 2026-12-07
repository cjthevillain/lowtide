/**
 * The token page's exit-door curve: about 16 real sell quotes of growing size, taken once per snapshot row and kept,
 * each valued at the CoinGecko price like the row's "On screen", with the fees listed for its route.
 *
 * The curve's first and last points ARE the row's cross-check probe and full-sale quotes, so the row and the curve
 * agree. The door measured on the curve is written back to the snapshot row, so the wallet report shows the same door.
 */
import type { CurvePoint, MinReceived, RouteStep, TokenDetail, Unknown } from "@/contracts";
import { USDC_MINT, WSOL_MINT } from "@/contracts/constants";
import { CURVE_POINTS_MAX, SELLS_IN_FULL_LINE } from "@/contracts/rules";
import { usdOf } from "./amounts";
import { curvePlan, exitDoorOf, probeRaw, type DoorSample } from "./classify";
import { quoteOutUsd } from "./quote-value";
import type { Row } from "./rows";
import { poolFeeEstimate, saleFeesOf } from "./sale-fees";
import type { WalletSnapshot } from "./snapshot";
import { errorReason, iso } from "./sourced";
import type { CoinGecko } from "./sources/coingecko";
import type { Jupiter, QuoteResult, RouteLeg, RouteQuote } from "./sources/jupiter";
import { cleanLabel } from "./words";

/** Token-page quotes go ahead of wallet rows in the queue. */
export const TOKEN_PAGE_PRIORITY = 1e15;
/** A curve with more than this share of failed quotes is not kept, so the next visit asks again (after a 429, say). */
const CURVE_KEEP_MAX_FAILED_SHARE = 0.25;

type CurveQuote = { raw: bigint; pctOfBag: number; q: QuoteResult };
export type PoolLookups = Awaited<ReturnType<CoinGecko["poolData"]>>;
/** A measured curve, the times of its quotes, and the pools of its routes (read in one call). */
export type MeasuredCurve = { curve: TokenDetail["curve"]; times: number[]; pools: Promise<PoolLookups> };
type CurveDeps = { jup: Pick<Jupiter, "quote">; cg: Pick<CoinGecko, "poolData">; now: () => number };

const curves = new WeakMap<Row, Promise<CurveQuote[]>>();

/** Whether the curve for this row has been asked for already (the next visit costs no quotes). */
export function hasCurve(r: Row): boolean {
  return curves.has(r);
}

/**
 * The curve's quotes for a row, taken once per snapshot row and shared by every visitor of the page. A curve whose
 * quotes mostly failed is served to the visits that asked for it, then dropped.
 */
export function curveQuotes(jup: Pick<Jupiter, "quote">, r: Row, deadline: number): Promise<CurveQuote[]> {
  const kept = curves.get(r);
  if (kept) return kept;
  const probe = r.smallRaw ?? probeRaw(r.amountRaw, r.facts.decimals, r.price.usd ?? 0);
  const p = Promise.all(
    curvePlan(r.amountRaw, probe).map(async (pt): Promise<CurveQuote> => {
      const reuse = pt.raw === r.amountRaw ? r.full : pt.raw === r.smallRaw ? r.small : null;
      const q =
        reuse ?? (await jup.quote(r.mint, r.outMint, pt.raw, { priority: TOKEN_PAGE_PRIORITY, deadline, tag: r.mint }));
      return { raw: pt.raw, pctOfBag: pt.pctOfBag, q };
    }),
  );
  curves.set(r, p);
  void p.then((quotes) => {
    const failed = quotes.filter((c) => c.q.kind === "error").length;
    if (failed > quotes.length * CURVE_KEEP_MAX_FAILED_SHARE && curves.get(r) === p) curves.delete(r);
  });
  return p;
}

/**
 * The row's curve, once its own quotes are back: every size valued, the fees of each quoted size's route priced, and
 * the door measured on it written back to the row. A row that is not quoted, or not done yet, says why there is none.
 */
export async function curveOf(snap: WalletSnapshot, r: Row, deps: CurveDeps, deadline: number): Promise<MeasuredCurve> {
  const none = Promise.resolve<PoolLookups>(new Map());
  if (r.plan !== "quote" || !r.done || !r.full) return { curve: curveUnknown(r), times: [], pools: none };
  const quotes = await curveQuotes(deps.jup, r, deadline);
  // The pools of every quoted size's route, read in one call (the page's own pool comes from the same answer).
  const keys = quotes.flatMap((c) => (c.q.kind === "route" ? c.q.legs.map((l) => l.ammKey) : []));
  const pools = keys.length ? deps.cg.poolData([...new Set(keys)], deadline) : none;
  const { points, samples, routes, times } = sampled(snap, r, quotes);
  if (points.length < 2) {
    const note = "This balance is too small to sample at several sizes.";
    return { curve: { value: null, reason: "not_applicable", note }, times, pools };
  }
  addFees(snap, r, routes, await pools, deps.now());
  if (r.full.kind !== "error") r.curveDoor = exitDoorOf(samples, true);
  const curve: TokenDetail["curve"] = {
    snapshotId: snap.id,
    source: "jupiter",
    line: SELLS_IN_FULL_LINE,
    points: points.slice(0, CURVE_POINTS_MAX),
    at: iso(Math.max(...times)),
  };
  return { curve, times, pools };
}

/** Each quote as a curve point and a door sample, smallest first; a size not bigger than the one before is skipped. */
function sampled(snap: WalletSnapshot, r: Row, quotes: CurveQuote[]) {
  const points: CurvePoint[] = [];
  const samples: DoorSample[] = [];
  // Each quoted point's amount and route legs: its fees are priced once the route's pools are read.
  const routes = new Map<CurvePoint, { raw: bigint; legs: RouteLeg[] }>();
  const times: number[] = [];
  for (const c of quotes) {
    const sizeUsd = usdOf(c.raw, r.facts.decimals, r.price.usd ?? 0);
    const last = points.at(-1);
    if (last && !(sizeUsd > last.sizeUsd)) continue;
    times.push(c.q.at);
    const { point, sample } = pointOf(snap, c, sizeUsd);
    points.push(point);
    samples.push(sample);
    if (c.q.kind === "route" && point.outcome === "quoted") routes.set(point, { raw: c.raw, legs: c.q.legs });
  }
  return { points, samples, routes, times };
}

/** One size: quoted (valued at the sale currency's price), no route (nothing back), or an error (failed or unpriced). */
function pointOf(snap: WalletSnapshot, c: CurveQuote, sizeUsd: number): { point: CurvePoint; sample: DoorSample } {
  const at = iso(c.q.at);
  const point = (outcome: CurvePoint["outcome"], receivedUsd: number | null, pctReceived: number | null) => ({
    sizeRaw: c.raw.toString(),
    sizeUsd,
    pctOfBag: c.pctOfBag,
    outcome,
    receivedUsd,
    pctReceived,
    at,
    minReceived: null,
    route: null,
  });
  const sample = (outcome: DoorSample["outcome"], keepsPct: number | null) => ({
    pctOfBag: c.pctOfBag,
    amountRaw: c.raw,
    screenUsd: sizeUsd,
    outcome,
    keepsPct,
    at,
  });
  if (c.q.kind === "no_route") return { point: point("no_route", 0, 0), sample: sample("no_route", 0) };
  const out = c.q.kind === "route" ? quoteOutUsd(snap, c.q) : null;
  if (c.q.kind === "error" || out === null) {
    const reason = c.q.kind === "error" ? errorReason(c.q.error) : "no_price";
    return { point: point("error", null, null), sample: { ...sample("error", null), errorReason: reason } };
  }
  const pct = sizeUsd > 0 ? (out / sizeUsd) * 100 : 0;
  return {
    point: { ...point("quoted", out, pct), minReceived: minReceivedOf(snap, c.q), route: routeStepsOf(snap, c.q) },
    sample: sample("quoted", pct),
  };
}

/** Each quoted size's pool and transfer fees: the same helper as the row's feesInQuote, so the two agree. */
function addFees(
  snap: WalletSnapshot,
  r: Row,
  routes: Map<CurvePoint, { raw: bigint; legs: RouteLeg[] }>,
  pools: PoolLookups,
  now: number,
): void {
  for (const [point, { raw, legs }] of routes) {
    const fees = saleFeesOf(raw, r.facts.decimals, r.price.usd ?? 0, r.transfer, poolFeesOf(snap, legs, pools, now));
    point.poolFeeUsd = fees.poolUsd;
    point.poolFeeLegs = fees.poolLegs;
    point.transferFeeUsd = fees.transferUsd;
    point.transferFeeCapRaw = fees.transferCapRaw?.toString() ?? null;
  }
}

/**
 * The pool fees of one quoted size's route, or null when a pool on it could not be read (then the fee is unknown,
 * not "none listed").
 */
function poolFeesOf(snap: WalletSnapshot, legs: RouteLeg[], pools: PoolLookups, now: number) {
  if (!legs.length || legs.some((l) => (pools.get(l.ammKey)?.kind ?? "error") === "error")) return null;
  return poolFeeEstimate(legs, pools, (m) => snap.priceOf(m), now);
}

function curveUnknown(r: Row): Unknown {
  if (r.plan === "dust")
    return {
      value: null,
      reason: "not_requested",
      note: "Worth under one cent on screen, so we did not ask for quotes.",
    };
  if (r.plan === "frozen")
    return { value: null, reason: "not_applicable", note: "This account is frozen, so it cannot be sold." };
  if (r.plan === "unpriced")
    return { value: null, reason: "no_price", note: "There is no price to compare the quotes with." };
  return { value: null, reason: "pending", note: "Sell quotes are still coming in." };
}

/** Jupiter's minimum out for a quote (otherAmountThreshold), valued at the sale currency's CoinGecko price. */
export function minReceivedOf(snap: WalletSnapshot, q: RouteQuote): MinReceived | null {
  const c = snap.quoteCurrency.get(q.outMint);
  if (q.minOut === null || !c) return null;
  return {
    raw: q.minOut.toString(),
    mint: q.outMint,
    decimals: c.decimals,
    usd: usdOf(q.minOut, c.decimals, c.usd),
    slippageBps: q.slippageBps,
  };
}

/** The route of a quote, step by step, with the symbols the snapshot knows. */
export function routeStepsOf(snap: WalletSnapshot, q: RouteQuote): RouteStep[] | null {
  if (!q.legs.length) return null;
  // USDC and SOL, a token of this wallet, else the symbol CoinGecko's coin list gives the mint (USDT...); null if none.
  const symbolOf = (mint: string) =>
    mint === USDC_MINT
      ? "USDC"
      : mint === WSOL_MINT
        ? "SOL"
        : (snap.rowFor(mint)?.token.symbol ??
          cleanLabel(snap.coinIndex?.bySolanaMint.get(mint)?.symbol.toUpperCase(), 40));
  return q.legs.slice(0, 16).map((l) => ({
    venue: cleanLabel(l.label, 60) ?? "Unknown venue",
    pool: l.ammKey,
    inMint: l.inputMint,
    outMint: l.outputMint,
    inSymbol: symbolOf(l.inputMint),
    outSymbol: symbolOf(l.outputMint),
    inAmountRaw: l.inAmount.toString(),
    outAmountRaw: l.outAmount.toString(),
    percent: l.percent,
  }));
}
