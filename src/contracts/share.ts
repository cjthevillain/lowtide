/**
 * SharePayload: what a share card or a Blink may show. Percentages only, and at most one public token symbol. No
 * amounts, no address, no balances. The schema is strict, so a payload with any extra field (an amount, an address)
 * fails to parse.
 */
import { z } from "zod";
import { Attribution, IsoUtc } from "./primitives";
import { LEAK_STATUSES, SHARE_LEAK_MIN_GAP_PCT, SHARE_SIG_PATTERN, SHARE_SYMBOL_PATTERN } from "./share-leak";

/** The biggest leak, when one token is most of the gap (rules in share-leak.ts). Percentages and at most one symbol. */
export const ShareLeak = z.strictObject({
  /** null: the card says "One token". */
  symbol: z.string().regex(SHARE_SYMBOL_PATTERN).nullable(),
  gapSharePct: z.number().int().min(SHARE_LEAK_MIN_GAP_PCT).max(100),
  status: z.enum(LEAK_STATUSES),
  tokenPctReal: z.number().int().min(0).max(100),
  /** Signs the leak in the share link, so the card never shows a leak the server did not make. */
  sig: z.string().regex(SHARE_SIG_PATTERN),
});
export type ShareLeak = z.infer<typeof ShareLeak>;

export const SharePayload = z.strictObject({
  kind: z.literal("share"),
  schemaVersion: z.literal(1),
  /** Whole-number % real (0-100). */
  pctReal: z.number().int().min(0).max(100),
  /** The quote beat the screen price; the card says "≈100". */
  priceLag: z.boolean(),
  /** "and 8 more tokens". */
  tokenCount: z.number().int().nonnegative(),
  snapshotAt: IsoUtc,
  example: z.boolean(),
  attribution: Attribution,
  /** The biggest leak, signed; null when there is none or no signing secret is set. */
  leak: ShareLeak.nullable().optional(),
});
export type SharePayload = z.infer<typeof SharePayload>;
