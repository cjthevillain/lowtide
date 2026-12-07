/**
 * Building blocks shared by every contract. The rules that matter most live here:
 *  - every number carries its source and the time it was read (`Known`),
 *  - a number we could not read is `{ value: null, reason }` (`Unknown`), never 0,
 *  - raw token amounts are decimal strings (BigInt-safe), never JS numbers,
 *  - labels are never blank.
 */
import { z } from "zod";
import { isSolanaAddress } from "./address";
import {
  ATTRIBUTION,
  COINGECKO_API_URL,
  COINGECKO_ATTRIBUTION_TEXT,
  EXAMPLE_ADDRESS,
  EXAMPLE_ADDRESSES,
  SOURCE_IDS,
  U64_MAX,
} from "./constants";

export { ATTRIBUTION, COINGECKO_API_URL, COINGECKO_ATTRIBUTION_TEXT, EXAMPLE_ADDRESS, SOURCE_IDS };

// ---------------------------------------------------------------- sources and time

/**
 * Where a value came from.
 *  coingecko   CoinGecko API, Pro or Demo plan (on-chain endpoints): prices, pools, holders, token info.
 *  jupiter     Jupiter swap quotes (lite-api): what a sale or a buy pays out right now.
 *  solana_rpc  Solana JSON-RPC: balances, token programs, transfer fees, rent, network fees.
 *  lowtide     Worked out by our engine from other sourced values; `from` lists the inputs.
 *  example     An amount we chose for the labelled example basket. Never used for a real wallet.
 */
export const SourceId = z.enum(SOURCE_IDS);
export type SourceId = z.infer<typeof SourceId>;

/** The three outside services we call. */
export const ExternalSource = z.enum(["coingecko", "jupiter", "solana_rpc"]);
export type ExternalSource = z.infer<typeof ExternalSource>;

/** An ISO 8601 UTC timestamp ending in Z, e.g. 2026-12-02T14:01:07.123Z. */
export const IsoUtc = z.iso.datetime();
export type IsoUtc = z.infer<typeof IsoUtc>;

/** One id for one snapshot. Every row, quote and tile of a report carries the report's id. */
export const SnapshotId = z.string().regex(/^snap_[0-9A-Za-z_-]{6,64}$/, "snapshot id looks like snap_<id>");
export type SnapshotId = z.infer<typeof SnapshotId>;

// ---------------------------------------------------------------- identifiers and amounts

/** A base58 Solana public key (32 bytes). Used for wallets and token mints. */
export const SolanaAddress = z
  .string()
  .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "not a Solana address")
  .refine(isSolanaAddress, "not a Solana address");
export type SolanaAddress = z.infer<typeof SolanaAddress>;

/** A wallet report is for a real address or for an example basket (then `example` must be set). */
export const WalletAddress = z.union([SolanaAddress, z.enum(EXAMPLE_ADDRESSES)]);
export type WalletAddress = z.infer<typeof WalletAddress>;

/** A raw on-chain token amount (u64) as a decimal string. Parse with BigInt, never with Number. */
export const RawAmount = z
  .string()
  .regex(/^(0|[1-9][0-9]*)$/, "raw amount is a whole number as a string")
  .refine((s) => !/^[0-9]+$/.test(s) || BigInt(s) <= U64_MAX, "raw amount exceeds u64");
export type RawAmount = z.infer<typeof RawAmount>;

/** SPL mint decimals (u8). */
export const Decimals = z.number().int().min(0).max(255);

// ---------------------------------------------------------------- text

/** A label shown to people: trimmed, never blank, one line. */
export const Label = z
  .string()
  .max(80)
  .refine((s) => s.trim().length > 0, "label is blank")
  .refine((s) => !/[\r\n]/.test(s), "label is one line");

/** A plain-English sentence shown to people: never blank, short. */
export const PlainText = z
  .string()
  .max(280)
  .refine((s) => s.trim().length > 0, "text is blank");

/** An https URL (logos, links). */
export const HttpsUrl = z.url().refine((u) => u.startsWith("https://"), "must be https");

// ---------------------------------------------------------------- known and unknown values

/**
 * Why a value is missing. The UI shows "Not available" (plus a short note when there is one), never 0.
 *  not_listed      the source does not know this token
 *  no_price        listed, but no usable price
 *  source_error    the source answered with an error
 *  rate_limited    the source said "too many requests" and backoff ran out
 *  timeout         the source did not answer in time
 *  stale           we have a value but it is too old to show as current
 *  not_requested   we chose not to ask (dust, frozen account, nothing to sell)
 *  not_applicable  the number makes no sense here (clean-up for the example basket)
 *  not_recorded    a recorded fixture does not contain it
 *  not_implemented the engine does not compute it yet
 *  pending         still being read; a partial report fills it in on a later poll (see WalletReport.progress)
 */
export const UnknownReason = z.enum([
  "not_listed",
  "no_price",
  "source_error",
  "rate_limited",
  "timeout",
  "stale",
  "not_requested",
  "not_applicable",
  "not_recorded",
  "not_implemented",
  "pending",
]);
export type UnknownReason = z.infer<typeof UnknownReason>;

/** A value we could not read. `value` is always null so code cannot mistake it for 0. */
export const Unknown = z.object({
  value: z.null(),
  reason: UnknownReason,
  /** The source we asked, when we asked one. */
  source: SourceId.optional(),
  at: IsoUtc.optional(),
  note: PlainText.optional(),
});
export type Unknown = z.infer<typeof Unknown>;

/** A value with its source and read time. Derived values (`source: 'lowtide'`) list their inputs in `from`. */
export function knownOf<T extends z.ZodType>(value: T) {
  return z
    .object({
      value,
      source: SourceId,
      at: IsoUtc,
      from: z
        .array(SourceId.exclude(["lowtide"]))
        .min(1)
        .optional(),
    })
    .refine((k) => k.source !== "lowtide" || (k.from?.length ?? 0) > 0, {
      message: "a derived value (source lowtide) lists its inputs in `from`",
      path: ["from"],
    });
}

/** Known or unknown. */
export function measured<T extends z.ZodType>(value: T) {
  return z.union([knownOf(value), Unknown]);
}

export const Usd = measured(z.number().nonnegative());
export type Usd = z.infer<typeof Usd>;
/** A signed USD amount (a gap can be negative when a quote beats the screen price). */
export const SignedUsd = measured(z.number());
export type SignedUsd = z.infer<typeof SignedUsd>;
export const Percent = measured(z.number());
export type Percent = z.infer<typeof Percent>;
export const Count = measured(z.number().int().nonnegative());
export type Count = z.infer<typeof Count>;

/** True when a measured value is known. Narrowing helper for UI and engine code. */
export function isKnown<V>(m: { value: V | null }): m is { value: V } & typeof m {
  return m.value !== null;
}

// ---------------------------------------------------------------- % real

/**
 * Sell-now value as a share of the on-screen value. Over 100 means the quote beat the (lagging) screen price:
 * `value` is capped at 100 (shown as "≈100") and `priceLag` is set so the UI adds a note. `raw` keeps the measured ratio.
 */
export const PctReal = z
  .object({
    value: z.number().min(0).max(100),
    raw: z.number().nonnegative(),
    priceLag: z.boolean(),
    source: z.literal("lowtide"),
    from: z.array(SourceId.exclude(["lowtide"])).min(1),
    at: IsoUtc,
  })
  .refine((p) => p.priceLag === p.raw > 100, {
    message: "priceLag is set exactly when raw is over 100",
    path: ["priceLag"],
  })
  .refine((p) => Math.abs(p.value - Math.min(p.raw, 100)) < 1e-9, {
    message: "value is raw capped at 100",
    path: ["value"],
  });
export type PctReal = z.infer<typeof PctReal>;
export const PctRealOrUnknown = z.union([PctReal, Unknown]);
export type PctRealOrUnknown = z.infer<typeof PctRealOrUnknown>;

// ---------------------------------------------------------------- freshness, reasons, attribution

/** How fresh a source's data is in this payload. The UI words it ("Live · updated 12s ago"). */
export const FreshnessState = z.enum(["live", "recent", "stale", "unknown"]);
export const Freshness = z.object({
  source: ExternalSource,
  /**
   * When this source was read for the payload: for prices and quotes the oldest on screen, so a fresh one never hides an
   * old one; else the newest value. Null when nothing was read.
   */
  fetchedAt: IsoUtc.nullable(),
  /** The refresh target for this source (see docs/ARCHITECTURE.md, caching plan). */
  targetTtlSec: z.number().int().positive(),
  state: FreshnessState,
});
export type Freshness = z.infer<typeof Freshness>;

export const FreshnessBySource = z
  .object({ coingecko: Freshness, jupiter: Freshness, solana_rpc: Freshness })
  .refine((f) => Object.entries(f).every(([k, v]) => v.source === k), "each freshness entry names its own source");
export type FreshnessBySource = z.infer<typeof FreshnessBySource>;

/** Tone of a "What we see" line: the dot colour (good = up, warn = warn, bad = down, neutral = text). */
export const Tone = z.enum(["good", "warn", "bad", "neutral"]);
export type Tone = z.infer<typeof Tone>;

/** One plain-English observation ("The pool opened 16 hours ago."), with the source of the fact behind it. */
export const Reason = z.object({
  code: z.string().regex(/^[a-z0-9_]{2,40}$/),
  tone: Tone,
  text: PlainText,
  source: SourceId,
  at: IsoUtc,
});
export type Reason = z.infer<typeof Reason>;

/** Every payload that carries CoinGecko data carries this, and the UI shows it wherever the data appears. */
export const Attribution = z.object({
  text: z.literal(COINGECKO_ATTRIBUTION_TEXT),
  url: z.literal(COINGECKO_API_URL),
  quotes: z.literal("Jupiter"),
});
export type Attribution = z.infer<typeof Attribution>;

/** Set on payloads built from the labelled example basket. The UI shows `label` next to the numbers. */
export const ExampleInfo = z.object({
  label: Label.refine((s) => /\bexample\b/i.test(s), "example label says it is an example"),
  recordedAt: IsoUtc.nullable(),
});
export type ExampleInfo = z.infer<typeof ExampleInfo>;

/** A token as shown in a header or a row. */
export const TokenRef = z.object({
  mint: SolanaAddress,
  symbol: Label,
  name: Label,
  logoUrl: HttpsUrl.nullable(),
  tokenProgram: z.enum(["spl_token", "token_2022"]),
});
export type TokenRef = z.infer<typeof TokenRef>;
