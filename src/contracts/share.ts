/**
 * SharePayload: what a share card or a Blink may show. Percentage only: no amounts, no address, no balances.
 * The schema is strict, so a payload with any extra field (an amount, an address) fails to parse.
 */
import { z } from "zod";
import { Attribution, HttpsUrl, IsoUtc } from "./primitives";

export const SharePayload = z.strictObject({
  kind: z.literal("share"),
  schemaVersion: z.literal(1),
  /** Whole-number % real (0-100). */
  pctReal: z.number().int().min(0).max(100),
  /** The quote beat the screen price; the card says "≈100". */
  priceLag: z.boolean(),
  /** "and 8 more tokens". */
  tokenCount: z.number().int().nonnegative(),
  /** Up to three public token logos for the card. */
  logos: z.array(HttpsUrl).max(3),
  snapshotAt: IsoUtc,
  example: z.boolean(),
  attribution: Attribution,
});
export type SharePayload = z.infer<typeof SharePayload>;
