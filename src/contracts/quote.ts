import { z } from "zod";
import { Decimals, ExternalSource, IsoUtc, Label, PlainText, RawAmount, SolanaAddress } from "./primitives";

/** Jupiter's two kinds of "no route": none for this amount, or it does not trade the token at all. */
export const NoRouteReason = z.enum(["no_route", "not_tradable"]);
export type NoRouteReason = z.infer<typeof NoRouteReason>;

/** What went wrong when a source call failed. Never the same thing as "no buyers". */
export const SourceErrorCode = z.enum(["rate_limited", "timeout", "http_error", "bad_response", "network"]);
export type SourceErrorCode = z.infer<typeof SourceErrorCode>;

/**
 * The outcome of one Jupiter quote. Four different things, kept apart on purpose:
 *  quoted      a route came back; `outUsd` is what the sale pays (after price impact and pool fees)
 *  no_route    Jupiter answered and found no route: "No buyers right now". A real answer, worth 0.
 *  error       the call failed (429, timeout, 5xx...). We do NOT know the value. Never shown as "No buyers".
 *  not_quoted  we did not ask (no price to compare with, frozen account, dust, engine not built yet), or, with
 *              reason `pending`, we asked and the answer is not in yet (a partial report; poll again). Check uses
 *              `same_as_base` for USDC: its round trip would trade USDC for USDC, so there is nothing to quote.
 */
export const QuoteOutcome = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("quoted"),
    source: z.literal("jupiter"),
    at: IsoUtc,
    inMint: SolanaAddress,
    inAmountRaw: RawAmount,
    outMint: SolanaAddress,
    outAmountRaw: RawAmount,
    outDecimals: Decimals,
    /** outAmount in USD (out token amount x its CoinGecko price). */
    outUsd: z.number().nonnegative(),
    /** Number of route legs, when Jupiter reports them. */
    routeLegs: z.number().int().min(1).nullable(),
    /** Jupiter's own price-impact figure. Kept for QA only: never headline it. */
    jupiterPriceImpactPct: z.number().nullable(),
    slippageBps: z.number().int().min(0).max(10_000),
  }),
  z.object({
    kind: z.literal("no_route"),
    source: z.literal("jupiter"),
    at: IsoUtc,
    inMint: SolanaAddress,
    inAmountRaw: RawAmount,
    /**
     * Why no route came back: `not_tradable` when Jupiter said it does not trade the token at all (TOKEN_NOT_TRADABLE),
     * `no_route` when it looked and found no route for this amount. Both keep the status words "No buyers right now";
     * `not_tradable` gets its own line (NOT_TRADABLE_WORDS).
     */
    noRouteReason: NoRouteReason.optional(),
  }),
  z.object({
    kind: z.literal("error"),
    source: ExternalSource,
    at: IsoUtc,
    error: SourceErrorCode,
    message: PlainText.nullable(),
  }),
  z.object({
    kind: z.literal("not_quoted"),
    reason: z.enum(["no_price", "frozen", "dust", "nothing_to_sell", "not_implemented", "pending", "same_as_base"]),
  }),
]);
export type QuoteOutcome = z.infer<typeof QuoteOutcome>;

/**
 * One step of the route Jupiter found for a quote, in order. A split route has several steps on the same pair, each
 * with its share (`percent`) of that pair's input.
 */
export const RouteStep = z.object({
  /** Where the step trades: Jupiter's label for the venue ("Whirlpool", "Raydium CLMM", "Meteora DLMM"...). */
  venue: Label,
  /** The pool (or market) address. */
  pool: SolanaAddress,
  inMint: SolanaAddress,
  outMint: SolanaAddress,
  /** Symbols when Lowtide knows them (the token, USDC, SOL, other tokens of the same snapshot, CoinGecko's coin list); else null. */
  inSymbol: Label.nullable(),
  outSymbol: Label.nullable(),
  inAmountRaw: RawAmount,
  outAmountRaw: RawAmount,
  /** Share of this pair's input that goes through this step (0-100]; null when Jupiter does not say. */
  percent: z.number().gt(0).max(100).nullable(),
});
export type RouteStep = z.infer<typeof RouteStep>;

/** Jupiter's minimum out for a quote (otherAmountThreshold at the quote's slippage), in raw units and in USD. */
export const MinReceived = z.object({
  raw: RawAmount,
  mint: SolanaAddress,
  decimals: Decimals,
  /** At the sale currency's CoinGecko price. */
  usd: z.number().nonnegative(),
  slippageBps: z.number().int().min(0).max(10_000),
});
export type MinReceived = z.infer<typeof MinReceived>;
