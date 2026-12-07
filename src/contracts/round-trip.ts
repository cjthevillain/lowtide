/**
 * RoundTripCheck: "Check before you buy". Buy X USD of a token, then sell it straight back, both quoted now.
 * The copy always says "if the price stays the same". Served by GET /api/check?mint=...&usd=...
 */
import { z } from "zod";
import { addIssues, checkRoundTrip } from "./invariants";
import { Attribution, IsoUtc, Reason, SignedUsd, SnapshotId, SolanaAddress, TokenRef, Usd } from "./primitives";
import { QuoteOutcome } from "./quote";
import { SourceHealthList } from "./source-health";

import { ROUND_TRIP_ASSUMPTION_TEXT, ROUND_TRIP_MAX_USD } from "./constants";

export { ROUND_TRIP_ASSUMPTION_TEXT };

/** Query for GET /api/check. */
export const RoundTripRequest = z.object({
  mint: SolanaAddress,
  usd: z.coerce.number().positive().max(ROUND_TRIP_MAX_USD),
});
export type RoundTripRequest = z.infer<typeof RoundTripRequest>;

export const RoundTripRow = z.object({
  putInUsd: z.number().positive(),
  /** USDC -> token. */
  buy: QuoteOutcome,
  /** token -> USDC, for exactly what the buy returns. */
  sell: QuoteOutcome,
  backOutUsd: Usd,
  /** backOut / putIn x 100. */
  comesBackPct: Usd,
  /** putIn - backOut: what the round trip loses (below 0 when more comes back). Unknown when backOut is. */
  lossUsd: SignedUsd,
});
export type RoundTripRow = z.infer<typeof RoundTripRow>;

export const RoundTripCheckShape = z.object({
  kind: z.literal("round_trip_check"),
  schemaVersion: z.literal(1),
  snapshotId: SnapshotId,
  snapshotAt: IsoUtc,
  token: TokenRef,
  assumption: z.literal(ROUND_TRIP_ASSUMPTION_TEXT),
  /** The amount the person asked about; it is one of the rows. */
  selectedUsd: z.number().positive(),
  /** Sorted by putInUsd, each size once (for example 50, 100, 500, 1,000). */
  rows: z.array(RoundTripRow).min(1).max(8),
  reasons: z.array(Reason).max(10),
  /**
   * Only when the selected amount found no route (to buy, or to sell back): Dead or No buyers, by the wallet rows'
   * rule (rules.ts) from the token's pools on CoinGecko. Absent when its pools could not be read.
   */
  noRouteStatus: z.enum(["dead", "no_buyers"]).optional(),
  sourceHealth: SourceHealthList,
  attribution: Attribution,
});
export const RoundTripCheck = RoundTripCheckShape.superRefine((c, ctx) => addIssues(ctx, checkRoundTrip(c)));
export type RoundTripCheck = z.infer<typeof RoundTripCheckShape>;
