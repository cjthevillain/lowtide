/**
 * "Check before you buy": put X USDC in (a Jupiter buy quote, USDC -> token), then sell exactly what comes out
 * straight back (token -> USDC), both quoted now. Amounts are in USDC on both legs, so the result reads
 * "$500 in, $460 back, if the price stays the same". Jupiter's quotes already net out pool fees and, for Token-2022
 * tokens, the transfer fee, so a fee charged on the way in and again on the way out shows up in the result.
 */
import {
  ATTRIBUTION,
  NOT_TRADABLE_WORDS,
  ROUND_TRIP_ASSUMPTION_TEXT,
  type QuoteOutcome,
  type Reason,
  type RoundTripCheck,
  type RoundTripRow,
  type TokenRef,
} from "@/contracts";
import { ROUND_TRIP_SIZES_USD } from "@/contracts/rules";
import { unitsOf, usdOf } from "./amounts";
import { errorReason, iso } from "./report";
import { noRouteReasonOf, type Jupiter, type QuoteResult } from "./sources/jupiter";
import { USDC_DECIMALS, USDC_MINT, newSnapshotId } from "./snapshot";
import { formatComesBackPct, usdWords } from "@/lib/format";
import { pctWords } from "./words";

export const CHECK_PRIORITY = 1e14;

export type CheckInputs = {
  token: TokenRef;
  decimals: number;
  tokenPriceUsd: number;
  usdcPriceUsd: number;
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
  const deadline = start + 20_000;
  const opts = { priority: CHECK_PRIORITY, deadline, tag: `check:${mint}` };
  const quoted = (q: Extract<QuoteResult, { kind: "route" }>, outDecimals: number, outUsd: number): QuoteOutcome => ({
    kind: "quoted",
    source: "jupiter",
    at: iso(q.at),
    inMint: q.inMint,
    inAmountRaw: q.inAmount.toString(),
    outMint: q.outMint,
    outAmountRaw: q.outAmount.toString(),
    outDecimals,
    outUsd,
    routeLegs: q.legs.length || null,
    jupiterPriceImpactPct: q.priceImpactPct,
    slippageBps: q.slippageBps,
  });
  const outcomeOf = (
    q: QuoteResult,
    outDecimals: number,
    outUsd: (q: Extract<QuoteResult, { kind: "route" }>) => number,
  ): QuoteOutcome =>
    q.kind === "route"
      ? quoted(q, outDecimals, outUsd(q))
      : q.kind === "no_route"
        ? {
            kind: "no_route",
            source: "jupiter",
            at: iso(q.at),
            inMint: q.inMint,
            inAmountRaw: q.inAmount.toString(),
            noRouteReason: noRouteReasonOf(q.code),
          }
        : { kind: "error", source: "jupiter", at: iso(q.at), error: q.error, message: q.message.slice(0, 280) || null };

  const rows: RoundTripRow[] = await Promise.all(
    checkSizes(selectedUsd).map(async (putInUsd): Promise<RoundTripRow> => {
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
      const sell = outcomeOf(sellQ, USDC_DECIMALS, (q) => usdOf(q.outAmount, USDC_DECIMALS, inp.usdcPriceUsd));
      if (sellQ.kind === "error") {
        const reason = errorReason(sellQ.error);
        return {
          putInUsd,
          buy,
          sell,
          backOutUsd: { value: null, reason, source: "jupiter", note: "The sell quote did not come back just now." },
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
    }),
  );

  const reasons: Reason[] = [];
  const at = iso(deps.now());
  const sel = rows.find((r) => r.putInUsd === selectedUsd)!;
  if (sel.backOutUsd.value !== null && sel.comesBackPct.value !== null) {
    reasons.push({
      code: "round_trip",
      tone: sel.comesBackPct.value >= 95 ? "good" : sel.comesBackPct.value >= 80 ? "warn" : "bad",
      text: `${usdWords(selectedUsd)} in comes back as ${usdWords(sel.backOutUsd.value)} (${formatComesBackPct(sel.comesBackPct.value)}), ${ROUND_TRIP_ASSUMPTION_TEXT}.`,
      source: "jupiter",
      at,
    });
  }
  // Jupiter's TOKEN_NOT_TRADABLE says it does not trade the token at all, not that it found no route for this size.
  const notTradable = (q: QuoteOutcome) => q.kind === "no_route" && q.noRouteReason === "not_tradable";
  if (sel.buy.kind === "no_route") {
    reasons.push({
      code: "no_buy_route",
      tone: "bad",
      text: notTradable(sel.buy) ? NOT_TRADABLE_WORDS.buy : "No route to buy this token right now.",
      source: "jupiter",
      at,
    });
  }
  if (sel.sell.kind === "no_route") {
    reasons.push({
      code: "no_sell_route",
      tone: "bad",
      text: notTradable(sel.sell)
        ? NOT_TRADABLE_WORDS.sellBack
        : "Nothing comes back: no route to sell it straight back right now.",
      source: "jupiter",
      at,
    });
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
  return {
    kind: "round_trip_check",
    schemaVersion: 1,
    snapshotId: newSnapshotId(start, deps.random),
    snapshotAt: iso(start),
    token: inp.token,
    assumption: ROUND_TRIP_ASSUMPTION_TEXT,
    selectedUsd,
    rows,
    reasons,
    sourceHealth: deps.sourceHealth(),
    attribution: { ...ATTRIBUTION },
  };
}
