/**
 * "Check before you buy": put X USDC in (a Jupiter buy quote, USDC -> token), then sell exactly what comes out
 * straight back (token -> USDC), both quoted now. Amounts are in USDC on both legs, valued at $1 each, so the result reads
 * "$500 in, $460 back, if the price stays the same". Jupiter's quotes already net out pool fees and, for Token-2022
 * tokens, the transfer fee, so a fee charged on the way in and again on the way out shows up in the result.
 */
import {
  ATTRIBUTION,
  NOT_TRADABLE_WORDS,
  ROUND_TRIP_ASSUMPTION_TEXT,
  SAME_AS_BASE_LINE,
  type QuoteOutcome,
  type Reason,
  type RoundTripCheck,
  type RoundTripRow,
  type TokenRef,
} from "@/contracts";
import { USDC_MINT } from "@/contracts/constants";
import { ROUND_TRIP_SIZES_USD, roundTripTone } from "@/contracts/rules";
import { unitsOf, usdOf } from "./amounts";
import { errorReason, iso } from "./sourced";
import { noRouteReasonOf, type Jupiter, type QuoteOptions, type QuoteResult, type RouteQuote } from "./sources/jupiter";
import { USDC_DECIMALS, newSnapshotId } from "./snapshot";
import { formatComesBackPct, usdWords } from "@/contracts/format";
import { pctWords } from "./words";

export const CHECK_PRIORITY = 1e14;

export type CheckInputs = {
  token: TokenRef;
  decimals: number;
  tokenPriceUsd: number;
  transferBps: number | null;
  factsAt: number;
};

/** The sizes a check quotes: the standard ones plus the amount asked about, sorted, each once. */
export function checkSizes(selected: number): number[] {
  return [...new Set([...ROUND_TRIP_SIZES_USD, selected])].sort((a, b) => a - b).slice(0, 8);
}

export async function roundTripOf(
  jup: Jupiter,
  mint: string,
  selectedUsd: number,
  inp: CheckInputs,
  deps: { now: () => number; random: () => number; sourceHealth: () => RoundTripCheck["sourceHealth"] },
): Promise<RoundTripCheck> {
  const start = deps.now();
  const opts = { priority: CHECK_PRIORITY, deadline: start + 20_000, tag: `check:${mint}` };
  // USDC -> USDC is no trade, and Jupiter turns it down; asked anyway, it would read as Jupiter failing.
  const rows =
    mint === USDC_MINT
      ? checkSizes(selectedUsd).map(sameAsBaseRow)
      : await Promise.all(
          checkSizes(selectedUsd).map(async (usd) => withLoss(await roundTripRowOf(jup, mint, usd, inp, opts))),
        );
  const sel = rows.find((r) => r.putInUsd === selectedUsd)!;
  return {
    kind: "round_trip_check",
    schemaVersion: 1,
    snapshotId: newSnapshotId(start, deps.random),
    snapshotAt: iso(start),
    token: inp.token,
    assumption: ROUND_TRIP_ASSUMPTION_TEXT,
    selectedUsd,
    rows,
    reasons: checkLinesOf(sel, inp, iso(deps.now())),
    sourceHealth: deps.sourceHealth(),
    attribution: { ...ATTRIBUTION },
  };
}

/** What a size loses: put in minus back out, both in USDC at $1 (below 0 when more comes back); unknown with back out. */
function withLoss(row: Omit<RoundTripRow, "lossUsd">): RoundTripRow {
  const back = row.backOutUsd;
  return {
    ...row,
    lossUsd:
      back.value === null
        ? { value: null, reason: back.reason, note: "What comes back is not known." }
        : { value: row.putInUsd - back.value, source: "lowtide", from: ["jupiter"], at: back.at },
  };
}

/** USDC's row: nothing to buy or sell back, so nothing is quoted and nothing is known to come back (never 0). */
function sameAsBaseRow(putInUsd: number): RoundTripRow {
  const none = { value: null, reason: "not_applicable", note: SAME_AS_BASE_LINE } as const;
  const notQuoted = { kind: "not_quoted", reason: "same_as_base" } as const;
  return { putInUsd, buy: notQuoted, sell: notQuoted, backOutUsd: none, comesBackPct: none, lossUsd: none };
}

/** One size: buy the token with `putInUsd` USDC, then sell exactly what came out straight back. */
async function roundTripRowOf(
  jup: Jupiter,
  mint: string,
  putInUsd: number,
  inp: CheckInputs,
  opts: QuoteOptions,
): Promise<Omit<RoundTripRow, "lossUsd">> {
  const inRaw = BigInt(Math.round(putInUsd * 10 ** USDC_DECIMALS));
  const buyQ = await jup.quote(USDC_MINT, mint, inRaw, opts);
  const buy = outcomeOf(buyQ, inp.decimals, (q) => usdOf(q.outAmount, inp.decimals, inp.tokenPriceUsd));
  if (buyQ.kind !== "route" || buyQ.outAmount === 0n) {
    const reason = buyQ.kind === "error" ? errorReason(buyQ.error) : "not_applicable";
    const note =
      buyQ.kind === "error" ? "The buy quote did not come back just now." : "No route to buy this token right now.";
    return {
      putInUsd,
      buy,
      sell: { kind: "not_quoted", reason: "nothing_to_sell" },
      backOutUsd: { value: null, reason, source: "jupiter", note },
      comesBackPct: { value: null, reason, note },
    };
  }
  const sellQ = await jup.quote(mint, USDC_MINT, buyQ.outAmount, opts);
  const sell = outcomeOf(sellQ, USDC_DECIMALS, (q) => unitsOf(q.outAmount, USDC_DECIMALS));
  if (sellQ.kind === "error") {
    const reason = errorReason(sellQ.error);
    const note = "The sell quote did not come back just now.";
    return {
      putInUsd,
      buy,
      sell,
      backOutUsd: { value: null, reason, source: "jupiter", note },
      comesBackPct: { value: null, reason },
    };
  }
  const back = sellQ.kind === "route" ? unitsOf(sellQ.outAmount, USDC_DECIMALS) : 0;
  return {
    putInUsd,
    buy,
    sell,
    backOutUsd: { value: back, source: "jupiter", at: iso(sellQ.at) },
    comesBackPct: { value: (back / putInUsd) * 100, source: "lowtide", from: ["jupiter"], at: iso(sellQ.at) },
  };
}

function outcomeOf(q: QuoteResult, outDecimals: number, outUsd: (q: RouteQuote) => number): QuoteOutcome {
  if (q.kind === "route")
    return {
      kind: "quoted",
      source: "jupiter",
      at: iso(q.at),
      inMint: q.inMint,
      inAmountRaw: q.inAmount.toString(),
      outMint: q.outMint,
      outAmountRaw: q.outAmount.toString(),
      outDecimals,
      outUsd: outUsd(q),
      routeLegs: q.legs.length || null,
      jupiterPriceImpactPct: q.priceImpactPct,
      slippageBps: q.slippageBps,
    };
  if (q.kind === "no_route")
    return {
      kind: "no_route",
      source: "jupiter",
      at: iso(q.at),
      inMint: q.inMint,
      inAmountRaw: q.inAmount.toString(),
      noRouteReason: noRouteReasonOf(q.code),
    };
  return { kind: "error", source: "jupiter", at: iso(q.at), error: q.error, message: q.message.slice(0, 280) || null };
}

/** What we see for the size asked about: the round trip, a missing buy or sell route, and a transfer fee. */
function checkLinesOf(sel: RoundTripRow, inp: CheckInputs, at: string): Reason[] {
  const reasons: Reason[] = [];
  if (sel.backOutUsd.value !== null && sel.comesBackPct.value !== null) {
    reasons.push({
      code: "round_trip",
      tone: roundTripTone(sel.comesBackPct.value),
      text: `${usdWords(sel.putInUsd)} in comes back as ${usdWords(sel.backOutUsd.value)} (${formatComesBackPct(sel.comesBackPct.value)}), ${ROUND_TRIP_ASSUMPTION_TEXT}.`,
      source: "jupiter",
      at,
    });
  }
  // Jupiter's TOKEN_NOT_TRADABLE says it does not trade the token at all, not that it found no route for this size.
  const notTradable = (q: QuoteOutcome) => q.kind === "no_route" && q.noRouteReason === "not_tradable";
  if (sel.buy.kind === "no_route") {
    const text = notTradable(sel.buy) ? NOT_TRADABLE_WORDS.buy : "No route to buy this token right now.";
    reasons.push({ code: "no_buy_route", tone: "bad", text, source: "jupiter", at });
  }
  if (sel.sell.kind === "no_route") {
    const text = notTradable(sel.sell)
      ? NOT_TRADABLE_WORDS.sellBack
      : "Nothing comes back: no route to sell it straight back right now.";
    reasons.push({ code: "no_sell_route", tone: "bad", text, source: "jupiter", at });
  }
  if (inp.transferBps && inp.transferBps > 0) {
    reasons.push({
      code: "transfer_fee",
      tone: "warn",
      text: `This token charges a ${pctWords(inp.transferBps / 100)} fee on every transfer, so it is paid on the way in and again on the way out.`,
      source: "solana_rpc",
      at: iso(inp.factsAt),
    });
  }
  return reasons;
}
