/**
 * WalletReport: what a wallet (or the labelled example basket) is really worth if sold now.
 * Filled by the engine, rendered by the app and the landing. Served by GET /api/wallet/$address.
 */
import { z } from 'zod';
import { addIssues, checkHolding, checkWalletReport } from './invariants';
import {
  Attribution,
  Count,
  Decimals,
  ExampleInfo,
  FreshnessBySource,
  IsoUtc,
  Label,
  Percent,
  PctRealOrUnknown,
  RawAmount,
  Reason,
  SignedUsd,
  SnapshotId,
  SolanaAddress,
  TokenRef,
  Unknown,
  UnknownReason,
  Usd,
  WalletAddress,
  measured,
} from './primitives';
import { QuoteOutcome } from './quote';
import { SourceHealthList } from './source-health';

export { SELLS_IN_FULL_LINE } from './rules';

/**
 * The status pill on each row.
 *  sells_in_full  a full sale keeps 95% or more of the screen price
 *  price_slips    a full sale keeps less than 95%: the price moves as you sell
 *  no_buyers      we asked for a sell quote and no route came back
 *  dead           the pool is empty and a sale returns close to nothing
 *  lookalike      same name or symbol as a bigger token, different address
 *  unavailable    the quote call failed; we do not know (shown as "Not available", never as "No buyers")
 */
export const StatusPill = z.enum(['sells_in_full', 'price_slips', 'no_buyers', 'dead', 'lookalike', 'unavailable']);
export type StatusPill = z.infer<typeof StatusPill>;

/**
 * Exit door: how much of the bag sells while keeping about 95% of the screen price, measured from the SAME snapshot.
 *  whole_bag    the full bag stays above the line
 *  part_of_bag  only part does; `measured` is the largest sampled size above the line (null when the snapshot
 *               has too few quotes to place the door; the UI then says "Part of bag")
 *  none         even the smallest sampled size falls below the line, or there is no route
 *  unknown      quotes failed or were not taken
 */
export const ExitDoor = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('whole_bag'), source: z.literal('jupiter'), at: IsoUtc }),
  z.object({
    kind: z.literal('part_of_bag'),
    source: z.literal('jupiter'),
    at: IsoUtc,
    measured: z
      .object({
        amountRaw: RawAmount,
        /** On-screen value of that amount. */
        usd: z.number().nonnegative(),
        pctOfBag: z.number().gt(0).lt(100),
      })
      .nullable(),
  }),
  z.object({ kind: z.literal('none'), source: z.literal('jupiter'), at: IsoUtc }),
  z.object({ kind: z.literal('unknown'), reason: UnknownReason }),
]);
export type ExitDoor = z.infer<typeof ExitDoor>;

/**
 * Cross-check of the CoinGecko price against a small Jupiter quote (unit price, USD per whole token).
 * When they disagree beyond the threshold the engine shows the LOWER value and the UI says so.
 */
export const CrossCheck = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('agree'),
    coingeckoUnitUsd: z.number().nonnegative(),
    smallQuoteUnitUsd: z.number().nonnegative(),
    diffPct: z.number(),
    at: IsoUtc,
  }),
  z.object({
    kind: z.literal('disagree'),
    coingeckoUnitUsd: z.number().nonnegative(),
    smallQuoteUnitUsd: z.number().nonnegative(),
    diffPct: z.number(),
    at: IsoUtc,
    shown: z.literal('lower'),
  }),
  z.object({ kind: z.literal('not_checked'), reason: UnknownReason }),
]);
export type CrossCheck = z.infer<typeof CrossCheck>;

/** Why a row is left out of the totals (the UI lists these rows apart, never as 0). */
export const NotInTotalsReason = z.enum(['no_price', 'quote_failed', 'frozen', 'not_quoted']);
export type NotInTotalsReason = z.infer<typeof NotInTotalsReason>;

export const HoldingShape = z.object({
  snapshotId: SnapshotId,
  token: TokenRef,
  /** Balance. `example` only inside the labelled example basket. */
  amount: z.object({
    raw: RawAmount,
    decimals: Decimals,
    source: z.enum(['solana_rpc', 'example']),
    at: IsoUtc,
  }),
  /** CoinGecko on-chain price per whole token, and its 24h change in percent. */
  priceUsd: Usd,
  change24hPct: Percent,
  /** amount x CoinGecko price: what most wallet apps show. */
  onScreenUsd: Usd,
  /** What a Jupiter quote for the whole amount pays now. Known 0 for no route; unknown when the quote failed. */
  sellNowUsd: Usd,
  pctReal: PctRealOrUnknown,
  quote: QuoteOutcome,
  crossCheck: CrossCheck,
  status: StatusPill,
  exitDoor: ExitDoor,
  /** Set exactly when status is lookalike: the bigger token this one copies. */
  lookalikeOf: z.object({ mint: SolanaAddress, symbol: Label, name: Label }).nullable(),
  /** Token-2022 transfer fee in basis points (0 for classic SPL tokens). */
  transferFeeBps: measured(z.number().int().min(0).max(10_000)),
  frozen: z.boolean(),
  inTotals: z.boolean(),
  notInTotalsReason: NotInTotalsReason.nullable(),
  /** Short "What we see" lines for this row. */
  reasons: z.array(Reason).max(8),
});
export const Holding = HoldingShape.superRefine((h, ctx) => addIssues(ctx, checkHolding(h)));
export type Holding = z.infer<typeof HoldingShape>;

/** Fee estimates shown next to the totals. "If sold now" does not subtract them (pool fees are already in quotes). */
export const FeeEstimates = z.object({
  networkFeeLamports: measured(z.number().int().nonnegative()),
  networkFeeUsd: Usd,
  transferFeesUsd: Usd,
  inIfSoldNow: z.literal(false),
});
export type FeeEstimates = z.infer<typeof FeeEstimates>;

export const Totals = z.object({
  /** Sum of onScreenUsd over rows in the totals (CoinGecko). */
  onScreenUsd: Usd,
  /** Sum of sellNowUsd over rows in the totals (Jupiter): the hero number. */
  ifSoldNowUsd: Usd,
  pctReal: PctRealOrUnknown,
  /** onScreen - ifSoldNow = priceSlips + noBuyers. */
  gap: z.object({
    totalUsd: SignedUsd,
    /** "Price slips as you sell": the gap on rows that have a route (price impact plus pool fees). */
    priceSlipsUsd: SignedUsd,
    /** "No buyers right now": the on-screen value of rows with no route. */
    noBuyersUsd: Usd,
  }),
  fees: FeeEstimates,
  counts: z.object({
    holdings: z.number().int().nonnegative(),
    inTotals: z.number().int().nonnegative(),
    notInTotals: z.number().int().nonnegative(),
    byStatus: z.object({
      sells_in_full: z.number().int().nonnegative(),
      price_slips: z.number().int().nonnegative(),
      no_buyers: z.number().int().nonnegative(),
      dead: z.number().int().nonnegative(),
      lookalike: z.number().int().nonnegative(),
      unavailable: z.number().int().nonnegative(),
    }),
  }),
});
export type Totals = z.infer<typeof Totals>;

/** Empty token accounts that can be closed for their rent (measured per account, never the rent constant). */
export const Cleanup = z.union([
  z.object({
    emptyAccounts: z.number().int().nonnegative(),
    frozenSkipped: z.number().int().nonnegative(),
    reclaimableLamports: RawAmount,
    source: z.literal('solana_rpc'),
    at: IsoUtc,
  }),
  Unknown,
]);
export type Cleanup = z.infer<typeof Cleanup>;

export const WalletReportShape = z.object({
  kind: z.literal('wallet_report'),
  schemaVersion: z.literal(1),
  snapshotId: SnapshotId,
  /** When the snapshot was put together. */
  snapshotAt: IsoUtc,
  /** First and last quote time in this snapshot ("Quoted 2 Dec 2026, 14:01 to 14:04 UTC"). Null when no quotes. */
  quotedFrom: IsoUtc.nullable(),
  quotedTo: IsoUtc.nullable(),
  address: WalletAddress,
  /** Set only for the labelled example basket (then address is the placeholder). */
  example: ExampleInfo.nullable(),
  freshness: FreshnessBySource,
  sourceHealth: SourceHealthList,
  totals: Totals,
  /** Sorted by the engine: biggest gap first. */
  holdings: z.array(HoldingShape).max(500),
  cleanup: Cleanup,
  /** Token accounts the engine found but did not price (count only), e.g. unknown mints. */
  unpricedAccounts: Count,
  attribution: Attribution,
});
export const WalletReport = WalletReportShape.superRefine((r, ctx) => addIssues(ctx, checkWalletReport(r)));
export type WalletReport = z.infer<typeof WalletReportShape>;
