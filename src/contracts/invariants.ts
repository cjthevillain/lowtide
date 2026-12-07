/**
 * Cross-field rules every payload must keep. The zod schemas run these through superRefine, so parsing a payload
 * enforces them; the functions are also exported for engine code and tests. Each returns a list of violations
 * (empty = fine). Only type imports from the schema files, so there is no import cycle at runtime.
 */
import type { RoundTripCheck } from "./round-trip";
import type { TokenDetail } from "./token-detail";
import type { Holding, WalletReport } from "./wallet-report";
import { EXAMPLE_ADDRESS, USDC_MINT } from "./constants";
import { SHARE_LEAK_MAX_PCT_REAL } from "./share-leak";
import type { PctReal, PctRealOrUnknown, SourceId, Unknown } from "./primitives";
import {
  CROSS_CHECK_MIN_BAG_USD,
  DEAD_RESERVE_USD,
  DEAD_VOLUME_24H_USD,
  SELLS_IN_FULL_LINE,
  crossCheckVerdict,
  nearlyEqual,
  pctRealRaw,
  sharePctOf,
} from "./rules";

export type Violation = { path: (string | number)[]; message: string };

type IssueSink = { addIssue: (issue: { code: "custom"; message: string; path: (string | number)[] }) => void };
/** Report violations to a zod refinement context. */
export function addIssues(ctx: IssueSink, violations: Violation[]): void {
  for (const v of violations) ctx.addIssue({ code: "custom", message: v.message, path: v.path });
}

const relClose = (a: number, b: number, rel = 1e-6) =>
  Math.abs(a - b) <= 1e-9 + rel * Math.max(Math.abs(a), Math.abs(b));
const at = (prefix: (string | number)[], vs: Violation[]) => vs.map((v) => ({ ...v, path: [...prefix, ...v.path] }));

// ---------------------------------------------------------------- generic walkers

/** Paths of every number that is NaN or infinite. */
export function findNonFinite(value: unknown, path: (string | number)[] = []): Violation[] {
  if (typeof value === "number") return Number.isFinite(value) ? [] : [{ path, message: `number is ${value}` }];
  if (Array.isArray(value)) return value.flatMap((v, i) => findNonFinite(v, [...path, i]));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => findNonFinite(v, [...path, k]));
  return [];
}

const LABEL_KEYS = new Set(["symbol", "name", "label", "text", "message"]);
/** Paths of every label-like string (symbol, name, label, text, message) that is empty or only spaces. */
export function findBlankLabels(value: unknown, path: (string | number)[] = []): Violation[] {
  if (Array.isArray(value)) return value.flatMap((v, i) => findBlankLabels(v, [...path, i]));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) =>
      typeof v === "string" && LABEL_KEYS.has(k) && v.trim() === ""
        ? [{ path: [...path, k], message: "blank label" }]
        : findBlankLabels(v, [...path, k]),
    );
  }
  return [];
}

// ---------------------------------------------------------------- builders for engine code

/** % real from a sell value and an on-screen value: capped at 100 with the price-lag flag; unknown when screen is 0. */
export function pctRealOf(
  sellUsd: number,
  screenUsd: number,
  atIso: string,
  from: Exclude<SourceId, "lowtide">[] = ["coingecko", "jupiter"],
): PctRealOrUnknown {
  const raw = pctRealRaw(sellUsd, screenUsd);
  if (raw === null)
    return { value: null, reason: "not_applicable", note: "Nothing on screen to compare with." } satisfies Unknown;
  return { value: Math.min(raw, 100), raw, priceLag: raw > 100, source: "lowtide", from, at: atIso } satisfies PctReal;
}

/** Sum of the known values; null when any is unknown. */
export function sumKnown(values: { value: number | null }[]): number | null {
  let s = 0;
  for (const v of values) {
    if (v.value === null) return null;
    s += v.value;
  }
  return s;
}

// ---------------------------------------------------------------- holding

export function checkHolding(h: Holding): Violation[] {
  const v: Violation[] = [];
  const bad = (path: (string | number)[], message: string) => v.push({ path, message });
  const q = h.quote;

  if (h.inTotals !== (h.notInTotalsReason === null))
    bad(["notInTotalsReason"], "a row out of the totals says why, a row in the totals does not");
  if (q.kind === "error") {
    if (h.status !== "unavailable")
      bad(["status"], 'a failed quote shows "Not available", never a status like No buyers');
    if (h.inTotals) bad(["inTotals"], "a failed quote is left out of the totals");
    if (h.sellNowUsd.value !== null) bad(["sellNowUsd"], "a failed quote has an unknown sell value, not 0");
  }
  if (h.status === "unavailable" && h.inTotals) bad(["inTotals"], "an unavailable row is left out of the totals");
  if (h.status === "no_buyers" && q.kind !== "no_route") bad(["status"], "No buyers needs a quote that found no route");
  if (q.kind === "no_route") {
    if (h.sellNowUsd.value !== 0) bad(["sellNowUsd"], "no route means the sale pays 0 (a measured 0 from Jupiter)");
    if (!["no_buyers", "dead", "lookalike"].includes(h.status))
      bad(["status"], "no route shows as No buyers, Dead or Lookalike");
  }
  if ((h.status === "lookalike") !== (h.lookalikeOf !== null))
    bad(["lookalikeOf"], "lookalikeOf is set exactly for lookalikes");
  if (h.lookalikeOf && h.lookalikeOf.mint === h.token.mint)
    bad(["lookalikeOf", "mint"], "a token is never a lookalike of itself");
  if (h.status === "dead" && q.kind !== "no_route") bad(["status"], "Dead needs a quote that found no route");
  const pending = q.kind === "not_quoted" && q.reason === "pending";
  if (h.status === "checking" && !pending) bad(["status"], "Checking means the quote is still on its way");
  if (pending && h.status !== "checking" && h.status !== "lookalike")
    bad(["status"], "a row whose quote is on its way shows Checking");
  if (h.status === "not_checked" && (q.kind !== "not_quoted" || pending))
    bad(["status"], "Not checked means we chose not to quote");
  if (q.kind === "not_quoted" && !pending && h.status !== "not_checked" && h.status !== "lookalike")
    bad(["status"], "a row we chose not to quote shows Not checked");
  if (q.kind === "not_quoted" && q.reason === "same_as_base")
    bad(
      ["quote", "reason"],
      "same_as_base is Check's round trip only; a holding sells to SOL or USDC, never to itself",
    );
  if (q.kind === "not_quoted") {
    if (h.inTotals) bad(["inTotals"], "a row without a quote is left out of the totals");
    if (h.sellNowUsd.value !== null) bad(["sellNowUsd"], "a row without a quote has an unknown sell value, not 0");
  }
  if ((q.kind === "quoted") !== (h.feesInQuote !== null))
    bad(["feesInQuote"], "fees inside the quote are set exactly when the quote found a route");
  if (h.feesInQuote && h.feesInQuote.poolLegs.withFee > h.feesInQuote.poolLegs.total)
    bad(["feesInQuote", "poolLegs"], "legs with a fee are some of the legs");
  const pool = h.biggestPoolReserveUsd?.value ?? null;
  if (h.status === "dead" && pool !== null && pool >= DEAD_RESERVE_USD)
    bad(["biggestPoolReserveUsd"], "a Dead token’s biggest pool holds under the Dead line");
  if (
    h.biggestPoolReserveUsd &&
    h.biggestPoolReserveUsd.value !== null &&
    "source" in h.biggestPoolReserveUsd &&
    h.biggestPoolReserveUsd.source !== "coingecko"
  )
    bad(["biggestPoolReserveUsd"], "the pool reserve is CoinGecko’s");
  const volume = h.biggestPoolVolume24hUsd;
  if (volume && volume.value !== null && "source" in volume && volume.source !== "coingecko")
    bad(["biggestPoolVolume24hUsd"], "the pool volume is CoinGecko’s");
  if (h.biggestPoolIdle && volume && volume.value !== null && volume.value >= DEAD_VOLUME_24H_USD)
    bad(["biggestPoolIdle"], "an idle pool traded under the Dead line in 24 hours");
  if (h.feesInQuote && h.feesInQuote.poolUsd.value !== null && h.feesInQuote.poolLegs.withFee === 0)
    bad(["feesInQuote", "poolUsd"], "a pool fee estimate needs a leg with a listed fee");
  if (h.status === "sells_in_full" || h.status === "price_slips") {
    if (q.kind !== "quoted") bad(["quote"], `${h.status} needs a quote with a route`);
    if (h.pctReal.value === null) bad(["pctReal"], `${h.status} needs a known % real`);
    else {
      const raw = h.pctReal.raw;
      if (h.status === "sells_in_full" && raw < SELLS_IN_FULL_LINE)
        bad(["status"], `Sells in full needs ${SELLS_IN_FULL_LINE}% or more`);
      if (h.status === "price_slips" && raw >= SELLS_IN_FULL_LINE)
        bad(["status"], `Price slips is under ${SELLS_IN_FULL_LINE}%`);
    }
  }
  if (h.inTotals) {
    if (h.onScreenUsd.value === null) bad(["onScreenUsd"], "a row in the totals has a known on-screen value");
    if (h.sellNowUsd.value === null) bad(["sellNowUsd"], "a row in the totals has a known sell value");
    if (q.kind !== "quoted" && q.kind !== "no_route")
      bad(["quote"], "a row in the totals was quoted (route or no route)");
  }
  if (q.kind === "quoted" && h.sellNowUsd.value !== null && !nearlyEqual(h.sellNowUsd.value, q.outUsd)) {
    bad(["sellNowUsd"], "sell value equals the quote output in USD");
  }
  if (q.kind === "quoted" || q.kind === "no_route") {
    if (q.inMint !== h.token.mint) bad(["quote", "inMint"], "the quote sells this token");
    if (q.inAmountRaw !== h.amount.raw) bad(["quote", "inAmountRaw"], "the headline quote sells the whole amount");
  }
  if (h.onScreenUsd.value !== null && h.priceUsd.value !== null) {
    const expected = (Number(h.amount.raw) / 10 ** h.amount.decimals) * h.priceUsd.value;
    if (!relClose(h.onScreenUsd.value, expected)) bad(["onScreenUsd"], "on-screen value is amount x price");
  }
  if (
    h.pctReal.value !== null &&
    h.onScreenUsd.value !== null &&
    h.sellNowUsd.value !== null &&
    h.onScreenUsd.value > 0
  ) {
    if (!relClose(h.pctReal.raw, (h.sellNowUsd.value / h.onScreenUsd.value) * 100))
      bad(["pctReal", "raw"], "% real is sell / on screen x 100");
  }
  if (h.onScreenUsd.value !== null && h.sellNowUsd.value !== null) {
    if (h.lostUsd.value === null || !nearlyEqual(h.lostUsd.value, h.onScreenUsd.value - h.sellNowUsd.value))
      bad(["lostUsd"], "lostUsd is onScreenUsd minus sellNowUsd");
  } else if (h.lostUsd.value !== null) bad(["lostUsd"], "lostUsd is unknown when onScreenUsd or sellNowUsd is");

  // Cross-check v2: the screen price is CoinGecko's, the probe only flags.
  const cc = h.crossCheck;
  if (h.priceUsd.value !== null && "source" in h.priceUsd && h.priceUsd.source !== "coingecko")
    bad(["priceUsd", "source"], "the screen price is always the CoinGecko price");
  if (cc.kind === "disagree")
    bad(
      ["crossCheck", "kind"],
      '"disagree" (show the lower price) is no longer used: on screen is always the CoinGecko price',
    );
  if (h.screenAboveSmallSale !== (cc.kind === "screen_above"))
    bad(["screenAboveSmallSale"], "the flag is set exactly when the screen price is above the probe sale");
  if (cc.kind === "screen_above" && h.onScreenUsd.value !== null && h.onScreenUsd.value < CROSS_CHECK_MIN_BAG_USD) {
    bad(
      ["crossCheck", "kind"],
      `a bag worth under $${CROSS_CHECK_MIN_BAG_USD} on screen is never flagged (its whole sale is the probe)`,
    );
  }
  if (cc.kind === "agree" || cc.kind === "screen_above" || cc.kind === "quote_above") {
    if (h.priceUsd.value !== null && !relClose(cc.coingeckoUnitUsd, h.priceUsd.value))
      bad(["crossCheck", "coingeckoUnitUsd"], "the cross-check compares the row’s own CoinGecko price");
    const verdict = crossCheckVerdict(cc.coingeckoUnitUsd, cc.smallQuoteUnitUsd);
    if (verdict.kind !== cc.kind)
      bad(["crossCheck", "kind"], `the two prices make this "${verdict.kind}", not "${cc.kind}"`);
    else if (cc.kind !== "agree" && (cc.abovePct === null) !== (verdict.abovePct === null))
      bad(["crossCheck", "abovePct"], "abovePct is null exactly when the probe got nothing");
    else if (
      cc.kind !== "agree" &&
      cc.abovePct !== null &&
      verdict.abovePct !== null &&
      !relClose(cc.abovePct, verdict.abovePct)
    )
      bad(["crossCheck", "abovePct"], "abovePct is the higher price over the lower one");
  }
  return v;
}

// ---------------------------------------------------------------- wallet report

export function checkWalletReport(r: WalletReport): Violation[] {
  const v: Violation[] = [];
  const bad = (path: (string | number)[], message: string) => v.push({ path, message });

  // One snapshot, one row per token.
  r.holdings.forEach((h, i) => {
    if (h.snapshotId !== r.snapshotId) bad(["holdings", i, "snapshotId"], "every row shares the report snapshot id");
    v.push(...at(["holdings", i], checkHolding(h)));
  });
  const mints = r.holdings.map((h) => h.token.mint);
  if (new Set(mints).size !== mints.length) bad(["holdings"], "each token appears once");

  // Example basket: clearly labelled, never a real address, example amounts only there.
  const isExample = r.address === EXAMPLE_ADDRESS;
  if (isExample !== (r.example !== null))
    bad(["example"], "the example placeholder address and the example label go together");
  r.holdings.forEach((h, i) => {
    if ((h.amount.source === "example") !== isExample)
      bad(["holdings", i, "amount", "source"], "example amounts appear only in the example basket, and only there");
  });

  // Totals: rows sum to the totals, the breakdown sums to the gap.
  const t = r.totals;
  const inT = r.holdings.filter((h) => h.inTotals);
  const screen = sumKnown(inT.map((h) => h.onScreenUsd));
  const sell = sumKnown(inT.map((h) => h.sellNowUsd));
  const noBuyers = sumKnown(inT.filter((h) => h.quote.kind === "no_route").map((h) => h.onScreenUsd));
  const slips = inT
    .filter((h) => h.quote.kind === "quoted")
    .reduce((s, h) => s + ((h.onScreenUsd.value ?? 0) - (h.sellNowUsd.value ?? 0)), 0);
  const check = (path: (string | number)[], got: number | null, want: number | null, what: string) => {
    if (got === null && want === null) return;
    if (got === null || want === null) return bad(path, `${what}: known on one side only`);
    if (!nearlyEqual(got, want)) bad(path, `${what}: ${got} != ${want}`);
  };
  if (inT.length === 0) {
    if (t.onScreenUsd.value !== null && t.onScreenUsd.value !== 0)
      bad(["totals", "onScreenUsd"], "no rows in the totals: on screen is 0 or unknown");
    if (t.ifSoldNowUsd.value !== null && t.ifSoldNowUsd.value !== 0)
      bad(["totals", "ifSoldNowUsd"], "no rows in the totals: if sold now is 0 or unknown");
  } else {
    check(["totals", "onScreenUsd"], t.onScreenUsd.value, screen, "rows sum to the on-screen total");
    check(["totals", "ifSoldNowUsd"], t.ifSoldNowUsd.value, sell, "rows sum to the if-sold-now total");
    check(
      ["totals", "gap", "noBuyersUsd"],
      t.gap.noBuyersUsd.value,
      noBuyers,
      "no-buyers part is the on-screen value of rows with no route",
    );
    check(
      ["totals", "gap", "priceSlipsUsd"],
      t.gap.priceSlipsUsd.value,
      slips,
      "price-slips part is the gap on rows with a route",
    );
  }
  if (t.onScreenUsd.value !== null && t.ifSoldNowUsd.value !== null) {
    check(
      ["totals", "gap", "totalUsd"],
      t.gap.totalUsd.value,
      t.onScreenUsd.value - t.ifSoldNowUsd.value,
      "gap is on screen minus if sold now",
    );
    if (t.onScreenUsd.value > 0) {
      if (t.pctReal.value === null) bad(["totals", "pctReal"], "% real is known when both totals are");
      else
        check(
          ["totals", "pctReal", "raw"],
          t.pctReal.raw,
          (t.ifSoldNowUsd.value / t.onScreenUsd.value) * 100,
          "% real is if sold now / on screen x 100",
        );
    }
  }
  if ((r.partialTotals === null) !== r.progress.complete)
    bad(["partialTotals"], "the running figures are sent exactly while the report is partial");
  if (new Set(r.insights.map((x) => x.kind)).size !== r.insights.length)
    bad(["insights"], "each kind of insight appears once");
  if (t.gap.totalUsd.value !== null && t.gap.priceSlipsUsd.value !== null && t.gap.noBuyersUsd.value !== null) {
    check(
      ["totals", "gap"],
      t.gap.priceSlipsUsd.value + t.gap.noBuyersUsd.value,
      t.gap.totalUsd.value,
      "breakdown sums to the gap",
    );
  }

  // Fees inside the quotes: the totals add up the rows.
  const quotedIn = inT.filter((h) => h.feesInQuote !== null);
  const legs = quotedIn.reduce(
    (a, h) => ({
      withFee: a.withFee + h.feesInQuote!.poolLegs.withFee,
      total: a.total + h.feesInQuote!.poolLegs.total,
    }),
    { withFee: 0, total: 0 },
  );
  if (t.fees.poolFeeLegs.withFee !== legs.withFee || t.fees.poolFeeLegs.total !== legs.total)
    bad(["totals", "fees", "poolFeeLegs"], "pool fee legs add up the rows in the totals");
  if (t.fees.poolFeesUsd.value !== null) {
    const pool = quotedIn.reduce((s, h) => s + (h.feesInQuote!.poolUsd.value ?? 0), 0);
    check(["totals", "fees", "poolFeesUsd"], t.fees.poolFeesUsd.value, pool, "pool fees add up the rows in the totals");
  }
  if (t.fees.transferFeesUsd.value !== null && quotedIn.length) {
    check(
      ["totals", "fees", "transferFeesUsd"],
      t.fees.transferFeesUsd.value,
      sumKnown(quotedIn.map((h) => h.feesInQuote!.transferUsd)),
      "transfer fees add up the rows in the totals",
    );
  }

  // Progress: a partial report says how many rows are still on their way.
  const p = r.progress;
  const waiting = r.holdings.filter((h) => h.quote.kind === "not_quoted" && h.quote.reason === "pending").length;
  if (p.rowsDone > p.rowsToQuote) bad(["progress", "rowsDone"], "rows done are some of the rows to quote");
  if (p.rowsToQuote - p.rowsDone !== waiting)
    bad(["progress"], "rows still to quote match the rows whose quote is on its way");
  if (p.complete !== (waiting === 0))
    bad(["progress", "complete"], "a report is complete exactly when no quote is on its way");
  if (p.complete !== (p.pollAfterMs === null))
    bad(["progress", "pollAfterMs"], "only a partial report asks to poll again");
  if (p.lastQuoteAt !== undefined && p.lastQuoteAt !== null) {
    if (!r.quotedFrom || !r.quotedTo || p.lastQuoteAt < r.quotedFrom || p.lastQuoteAt > r.quotedTo)
      bad(["progress", "lastQuoteAt"], "the last quote landed inside the quote window");
    const answers = r.holdings.flatMap((h) =>
      h.quote.kind === "quoted" || h.quote.kind === "no_route" ? [h.quote.at] : [],
    );
    if (answers.some((t) => t > p.lastQuoteAt!))
      bad(["progress", "lastQuoteAt"], "no answered quote is newer than the last one");
  }
  if (p.lastQuoteAt === null && r.holdings.some((h) => h.quote.kind === "quoted" || h.quote.kind === "no_route"))
    bad(["progress", "lastQuoteAt"], "a report with answered quotes says when the last one landed");

  // Counts match the rows.
  const c = t.counts;
  if (c.holdings !== r.holdings.length) bad(["totals", "counts", "holdings"], "holdings count matches the rows");
  if (c.inTotals !== inT.length) bad(["totals", "counts", "inTotals"], "in-totals count matches the rows");
  if (c.notInTotals !== r.holdings.length - inT.length)
    bad(["totals", "counts", "notInTotals"], "not-in-totals count matches the rows");
  for (const [status, n] of Object.entries(c.byStatus)) {
    if (n !== r.holdings.filter((h) => h.status === status).length)
      bad(["totals", "counts", "byStatus", status], "status count matches the rows");
  }

  // Quote window covers every quote.
  const quoteTimes = r.holdings.flatMap((h) => (h.quote.kind === "not_quoted" ? [] : [h.quote.at]));
  if (quoteTimes.length && (r.quotedFrom === null || r.quotedTo === null))
    bad(["quotedFrom"], "a report with quotes has a quote window");
  if (r.quotedFrom && r.quotedTo) {
    if (r.quotedFrom > r.quotedTo) bad(["quotedFrom"], "quote window starts before it ends");
    quoteTimes.forEach((ts) => {
      if (ts < r.quotedFrom! || ts > r.quotedTo!) bad(["quotedTo"], `quote at ${ts} falls outside the quote window`);
    });
  }

  // Share payload: built from this report, percentage only.
  if (r.share !== undefined) {
    const p = r.totals.pctReal;
    const due = r.progress.complete && p.value !== null;
    if ((r.share !== null) !== due)
      bad(["share"], "a share payload comes exactly with a complete report whose % real is known");
    if (r.share && p.value !== null) {
      if (r.share.pctReal !== sharePctOf(p.value, p.priceLag) || r.share.priceLag !== p.priceLag)
        bad(["share", "pctReal"], "the share card shows the report’s % real, rounded down");
      if (r.share.example !== (r.example !== null))
        bad(["share", "example"], "the share card says when it is the example basket");
      if (r.share.snapshotAt !== r.snapshotAt) bad(["share", "snapshotAt"], "the share card carries the report’s time");
      if (r.share.tokenCount !== r.holdings.length)
        bad(["share", "tokenCount"], "the share card counts the report’s tokens");
      const leak = r.share.leak;
      if (leak && (p.priceLag || r.share.pctReal > SHARE_LEAK_MAX_PCT_REAL))
        bad(["share", "leak"], "a leak is named only at 95% real or less, with no price lag");
      if (leak?.symbol && !r.holdings.some((h) => h.token.symbol.trim() === leak.symbol))
        bad(["share", "leak", "symbol"], "the leak names one of the report’s tokens");
    }
  }

  v.push(...findNonFinite(r), ...findBlankLabels(r));
  return v;
}

// ---------------------------------------------------------------- token detail

export function checkTokenDetail(d: TokenDetail): Violation[] {
  const v: Violation[] = [];
  const bad = (path: (string | number)[], message: string) => v.push({ path, message });
  if (d.holding.snapshotId !== d.snapshotId) bad(["holding", "snapshotId"], "the row shares the snapshot id");
  if (d.holding.token.mint !== d.token.mint) bad(["holding", "token", "mint"], "the row is for this token");
  v.push(...at(["holding"], checkHolding(d.holding)));
  if ((d.address === EXAMPLE_ADDRESS) !== (d.example !== null))
    bad(["example"], "the example placeholder address and the example label go together");
  if ("points" in d.curve) {
    const curve = d.curve;
    if (curve.snapshotId !== d.snapshotId) bad(["curve", "snapshotId"], "the curve shares the snapshot id");
    curve.points.forEach((p, i) => {
      const prev = curve.points[i - 1];
      if (prev && !(p.sizeUsd > prev.sizeUsd)) bad(["curve", "points", i, "sizeUsd"], "curve sizes go up, each once");
      if (prev && !(p.pctOfBag > prev.pctOfBag))
        bad(["curve", "points", i, "pctOfBag"], "curve sizes go up, each once");
    });
  }
  const ids = d.tiles.map((t) => t.id);
  if (new Set(ids).size !== ids.length) bad(["tiles"], "each tile appears once");
  v.push(...findNonFinite(d), ...findBlankLabels(d));
  return v;
}

// ---------------------------------------------------------------- round trip

export function checkRoundTrip(c: RoundTripCheck): Violation[] {
  const v: Violation[] = [];
  const bad = (path: (string | number)[], message: string) => v.push({ path, message });
  // USDC is what the round trip buys with, so it has nothing to quote: every row says so, and only USDC's do.
  const base = c.token.mint === USDC_MINT;
  const sameAsBase = (q: RoundTripCheck["rows"][number]["buy"]) =>
    q.kind === "not_quoted" && q.reason === "same_as_base";
  c.rows.forEach((row, i) => {
    if (base && !(sameAsBase(row.buy) && sameAsBase(row.sell)))
      bad(["rows", i], "USDC's round trip trades USDC for USDC, so no row is quoted (same_as_base)");
    if (!base && (sameAsBase(row.buy) || sameAsBase(row.sell)))
      bad(["rows", i], "same_as_base is only for the round trip's own currency, USDC");
    if (sameAsBase(row.buy) && row.backOutUsd.value !== null)
      bad(["rows", i, "backOutUsd"], "with nothing to check, nothing is known to come back (not 0)");
  });
  c.rows.forEach((row, i) => {
    const prev = c.rows[i - 1];
    if (prev && !(row.putInUsd > prev.putInUsd)) bad(["rows", i, "putInUsd"], "rows go up by amount, each amount once");
    if (row.buy.kind === "error" || row.sell.kind === "error") {
      if (row.backOutUsd.value !== null)
        bad(["rows", i, "backOutUsd"], "a failed quote leaves the result unknown, not 0");
    }
    if (row.buy.kind === "quoted" && row.sell.kind === "no_route" && row.backOutUsd.value !== 0) {
      bad(["rows", i, "backOutUsd"], "no route back means nothing comes back (a measured 0)");
    }
    if (row.backOutUsd.value !== null && row.comesBackPct.value !== null) {
      if (!relClose(row.comesBackPct.value, (row.backOutUsd.value / row.putInUsd) * 100))
        bad(["rows", i, "comesBackPct"], "comes back % is back out / put in x 100");
    }
    if ((row.backOutUsd.value === null) !== (row.comesBackPct.value === null))
      bad(["rows", i, "comesBackPct"], "comes back % is known exactly when back out is");
    if (row.backOutUsd.value === null ? row.lossUsd.value !== null : row.lossUsd.value === null)
      bad(["rows", i, "lossUsd"], "the loss is known exactly when back out is");
    else if (
      row.backOutUsd.value !== null &&
      row.lossUsd.value !== null &&
      !nearlyEqual(row.lossUsd.value, row.putInUsd - row.backOutUsd.value)
    )
      bad(["rows", i, "lossUsd"], "the loss is put in minus back out");
  });
  const sel = c.rows.find((r) => r.putInUsd === c.selectedUsd);
  if (!sel) bad(["selectedUsd"], "the selected amount is one of the rows");
  else if (c.noRouteStatus !== undefined && sel.buy.kind !== "no_route" && sel.sell.kind !== "no_route") {
    bad(["noRouteStatus"], "Dead or No buyers only when the selected amount found no route");
  }
  v.push(...findNonFinite(c), ...findBlankLabels(c));
  return v;
}
