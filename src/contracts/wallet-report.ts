/**
 * WalletReport: what a wallet (or the labelled example basket) is really worth if sold now.
 * Filled by the engine, rendered by the app and the landing. Served by GET /api/wallet/$address.
 */
import { z } from "zod";
import { addIssues, checkHolding, checkWalletReport } from "./invariants";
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
  SourceId,
  TokenRef,
  Unknown,
  UnknownReason,
  Usd,
  WalletAddress,
  measured,
} from "./primitives";
import { WALLET_HOLDINGS_MAX } from "./constants";
import { CHANGE_24H_MOVERS_MIN_PCT } from "./rules";
import { QuoteOutcome } from "./quote";
import { SharePayload } from "./share";
import { SourceHealthList } from "./source-health";

export { WALLET_HOLDINGS_MAX };

export { SELLS_IN_FULL_LINE } from "./rules";

/**
 * The status pill on each row.
 *  sells_in_full  a full sale keeps 95% or more of the screen price
 *  price_slips    a full sale keeps less than 95%: the price moves as you sell
 *  no_buyers      we asked for a sell quote and no route came back, but a pool still holds real money
 *  dead           no route came back, and there is no pool or the best pool is empty and idle
 *                 (reserve under DEAD_RESERVE_USD and 24h volume under DEAD_VOLUME_24H_USD, see rules.ts)
 *  lookalike      same name or symbol as a bigger token, different address
 *  unavailable    the quote call failed; we do not know (shown as "Not available", never as "No buyers")
 *  checking       the sell quote is still on its way (only in a partial report; poll again)
 *  not_checked    we did not ask for a quote: the row is under the dust line, or the account is frozen
 *
 * Precedence: a failed quote is always `unavailable`; otherwise a lookalike is always `lookalike`.
 */
export const StatusPill = z.enum([
  "sells_in_full",
  "price_slips",
  "no_buyers",
  "dead",
  "lookalike",
  "unavailable",
  "checking",
  "not_checked",
]);
export type StatusPill = z.infer<typeof StatusPill>;

/**
 * Exit door: how much of the bag sells while keeping about 95% of the screen price, measured from the SAME snapshot.
 *  whole_bag    the full bag stays above the line
 *  part_of_bag  only part does; `measured` is the largest sampled size above the line (null when the snapshot
 *               has too few quotes to place the door; the UI then says "Part of bag")
 *  none         even the smallest sampled size falls below the line, or there is no route
 *  unknown      quotes failed or were not taken
 */
export const ExitDoor = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("whole_bag"), source: z.literal("jupiter"), at: IsoUtc }),
  z.object({
    kind: z.literal("part_of_bag"),
    source: z.literal("jupiter"),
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
  z.object({ kind: z.literal("none"), source: z.literal("jupiter"), at: IsoUtc }),
  z.object({ kind: z.literal("unknown"), reason: UnknownReason }),
]);
export type ExitDoor = z.infer<typeof ExitDoor>;

/**
 * Cross-check of the CoinGecko price against a tiny Jupiter probe sale (unit prices, USD per whole token). Rules in
 * rules.ts (CROSS_CHECK_LINE_PCT, CROSS_CHECK_PROBE_USD, CROSS_CHECK_RULE_PARTS). It never changes "On screen", which is
 * always the CoinGecko price x the amount.
 *  agree         neither price is more than 10% above the other
 *  screen_above  CoinGecko is more than 10% above what the probe gets: the row is flagged (screenAboveSmallSale)
 *  quote_above   the probe gets more than 10% above CoinGecko: the screen price is behind (price-lag handling)
 *  not_checked   the probe did not come back, found no route, or was not taken
 *  disagree      engine v1 only (it showed the lower price). Never sent since engine v2; the schema rejects it.
 *
 * Fields: `diffPct` is the probe's price relative to CoinGecko ((probe - coingecko) / coingecko x 100, negative when
 * the probe gets less). `probeUsd` is the probe's size at the CoinGecko price. `abovePct` is how much higher the
 * higher price is than the lower one, in percent (null when the probe got nothing at all).
 */
const CrossCheckPrices = {
  coingeckoUnitUsd: z.number().nonnegative(),
  smallQuoteUnitUsd: z.number().nonnegative(),
  diffPct: z.number(),
  at: IsoUtc,
};
export const CrossCheck = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agree"), ...CrossCheckPrices, probeUsd: z.number().positive().optional() }),
  z.object({
    kind: z.literal("screen_above"),
    ...CrossCheckPrices,
    probeUsd: z.number().positive(),
    abovePct: z.number().positive().nullable(),
  }),
  z.object({
    kind: z.literal("quote_above"),
    ...CrossCheckPrices,
    probeUsd: z.number().positive(),
    abovePct: z.number().positive(),
  }),
  z.object({ kind: z.literal("disagree"), ...CrossCheckPrices, shown: z.literal("lower") }),
  z.object({ kind: z.literal("not_checked"), reason: UnknownReason }),
]);
export type CrossCheck = z.infer<typeof CrossCheck>;

/**
 * The bigger coin a lookalike copies. `mint` is its Solana mint, or null when CoinGecko lists no Solana address for it
 * (a Solana token called "BTC" copies Bitcoin, which has none). `coingeckoId` names the coin on CoinGecko; the engine
 * always sends it (since engine v2), and it is required when `mint` is null.
 */
export const LookalikeRef = z
  .object({
    mint: SolanaAddress.nullable(),
    symbol: Label,
    name: Label,
    coingeckoId: z
      .string()
      .regex(/^[0-9a-z][0-9a-z._-]{0,99}$/i, "a CoinGecko coin id")
      .optional(),
  })
  .refine((l) => l.mint !== null || l.coingeckoId !== undefined, {
    message: "a lookalike of a coin with no Solana mint names the coin (coingeckoId)",
    path: ["coingeckoId"],
  });
export type LookalikeRef = z.infer<typeof LookalikeRef>;

/** Why a row is left out of the totals (the UI lists these rows apart, never as 0). */
export const NotInTotalsReason = z.enum(["no_price", "quote_failed", "frozen", "not_quoted"]);
export type NotInTotalsReason = z.infer<typeof NotInTotalsReason>;

export const HoldingShape = z.object({
  snapshotId: SnapshotId,
  token: TokenRef,
  /** Balance. `example` only inside the labelled example basket. */
  amount: z.object({
    raw: RawAmount,
    decimals: Decimals,
    source: z.enum(["solana_rpc", "example"]),
    at: IsoUtc,
  }),
  /** CoinGecko on-chain price per whole token, and its 24h change in percent. Always CoinGecko's when known. */
  priceUsd: Usd,
  change24hPct: Percent,
  /** amount x CoinGecko price: what most wallet apps show. Never lowered by the cross-check. */
  onScreenUsd: Usd,
  /** What a Jupiter quote for the whole amount pays now. Known 0 for no route; unknown when the quote failed. */
  sellNowUsd: Usd,
  /**
   * What selling the whole amount loses against the screen: onScreenUsd - sellNowUsd. Below 0 when the sale beats the
   * screen price. Unknown when either of them is.
   */
  lostUsd: SignedUsd,
  pctReal: PctRealOrUnknown,
  quote: QuoteOutcome,
  crossCheck: CrossCheck,
  /**
   * The flag: the screen price is more than 10% above what even a $1 sale gets right now (crossCheck.kind is
   * `screen_above`; "What we see" says so). Set exactly then. Sent by the engine since v2.
   */
  screenAboveSmallSale: z.boolean(),
  status: StatusPill,
  exitDoor: ExitDoor,
  /** Set exactly when status is lookalike: the bigger token this one copies (see LookalikeRef). */
  lookalikeOf: LookalikeRef.nullable(),
  /** Token-2022 transfer fee in basis points (0 for classic SPL tokens). */
  transferFeeBps: measured(z.number().int().min(0).max(10_000)),
  /**
   * Fees already inside this row's sell quote, as estimates (they are part of "Price slips as you sell"; never
   * subtract them again). Set exactly when the quote found a route.
   */
  feesInQuote: z
    .object({
      /** Token-2022 transfer fee on the sale at the row's price. Jupiter's quote already nets it out (measured). */
      transferUsd: Usd,
      /** Pool fees on the route legs whose pool lists a fee (CoinGecko pool_fee_percentage). Unknown when none does. */
      poolUsd: Usd,
      poolLegs: z.object({ withFee: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
    })
    .nullable(),
  frozen: z.boolean(),
  inTotals: z.boolean(),
  notInTotalsReason: NotInTotalsReason.nullable(),
  /** Short "What we see" lines for this row. */
  reasons: z.array(Reason).max(8),
  /**
   * The money in the token's biggest pool on CoinGecko (its named top pool, plus its pool list when that was read):
   * the wallet's "What we see" says it for a token with no sell route. Left out when no pool reserve is known.
   */
  biggestPoolReserveUsd: Usd.optional(),
  /**
   * The token's liquidity as CoinGecko totals it (`total_reserve_in_usd`), the same number Check shows as Liquidity.
   * A pool's reserve counts both of its tokens at CoinGecko's last price, so a pool whose token side nobody buys can
   * claim far more than the token's liquidity. Left out when CoinGecko has none.
   */
  liquidityUsd: Usd.optional(),
  /**
   * True when that biggest pool claims real money (a reserve of DEAD_RESERVE_USD or more) but traded under
   * DEAD_VOLUME_24H_USD in 24 hours: money on paper with no trades.
   */
  biggestPoolIdle: z.boolean().optional(),
  /**
   * What traded through that biggest pool in 24 hours (CoinGecko), for the idle pool's words ("only $0.42 traded
   * there"). Left out when CoinGecko has no volume for it.
   */
  biggestPoolVolume24hUsd: Usd.optional(),
});
export const Holding = HoldingShape.superRefine((h, ctx) => addIssues(ctx, checkHolding(h)));
export type Holding = z.infer<typeof HoldingShape>;

/**
 * Fee estimates shown next to the totals. None of them is subtracted from "If sold now" again:
 *  - the network fee is paid on top, in SOL, once per sale (rows with a route);
 *  - Token-2022 transfer fees and pool fees are already inside the quotes (part of "Price slips as you sell").
 *    Jupiter's outAmount nets out the transfer fee: checked on 2 Dec 2026 by simulating a sale of a token with a
 *    2.69% fee (see docs/ARCHITECTURE.md).
 */
export const FeeEstimates = z.object({
  /** All sales together: (base fee + priority fee estimate) x the number of rows with a route. */
  networkFeeLamports: measured(z.number().int().nonnegative()),
  networkFeeUsd: Usd,
  /** The network fee for ONE sale (base fee + priority fee estimate), paid in SOL. */
  networkFeePerSaleLamports: measured(z.number().int().nonnegative()),
  networkFeePerSaleUsd: Usd,
  /** Sum of feesInQuote.transferUsd over the rows in the totals (already inside the quotes). */
  transferFeesUsd: Usd,
  /** Sum of the known feesInQuote.poolUsd over the rows in the totals (already inside the quotes). */
  poolFeesUsd: Usd,
  /** Route legs with a listed pool fee, out of all legs in those quotes. */
  poolFeeLegs: z.object({ withFee: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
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
      checking: z.number().int().nonnegative(),
      not_checked: z.number().int().nonnegative(),
    }),
  }),
});
export type Totals = z.infer<typeof Totals>;

/** At most this many empty accounts are listed one by one in Cleanup.accounts (the biggest rent first). */
export const CLEANUP_ACCOUNTS_MAX = 1000;

/** One empty token account that can be closed for its rent. */
export const CleanupAccount = z
  .object({
    /** The token account itself (closing it sends its rent back to the wallet). */
    account: SolanaAddress,
    mint: SolanaAddress,
    /** The token's symbol when this report knows it (the wallet holds more of it elsewhere); else null. */
    symbol: Label.nullable(),
    tokenProgram: z.enum(["spl_token", "token_2022"]),
    /** The rent this account holds, measured (lamports, a u64 string). */
    lamports: RawAmount,
    /**
     * Token-2022 only: the account still holds transfer fees withheld from tokens it received. A plain close fails
     * until they are moved to the mint (HarvestWithheldTokensToMint, which anyone may sign, can go first in the same
     * transaction). Sent by the engine since v2; false for SPL Token accounts.
     */
    hasWithheldFees: z.boolean().optional(),
  })
  .refine((a) => !a.hasWithheldFees || a.tokenProgram === "token_2022", {
    message: "only Token-2022 accounts withhold transfer fees",
    path: ["hasWithheldFees"],
  });
export type CleanupAccount = z.infer<typeof CleanupAccount>;

/** Empty token accounts that can be closed for their rent (measured per account, never the rent constant). */
export const Cleanup = z.union([
  z
    .object({
      emptyAccounts: z.number().int().nonnegative(),
      frozenSkipped: z.number().int().nonnegative(),
      reclaimableLamports: RawAmount,
      source: z.literal("solana_rpc"),
      at: IsoUtc,
      /**
       * The empty accounts one by one, biggest rent first (at most CLEANUP_ACCOUNTS_MAX). When every one is listed,
       * their lamports add up to reclaimableLamports. Frozen accounts are not listed. Sent by the engine since v2.
       */
      accounts: z.array(CleanupAccount).max(CLEANUP_ACCOUNTS_MAX).optional(),
      /**
       * reclaimableLamports in USD at SOL's CoinGecko price ("about $2.80 back"); left out when that price is not
       * known (the screen keeps the SOL amount).
       */
      reclaimableUsd: Usd.optional(),
      /**
       * What a plain close can close now: the empty accounts without withheld transfer fees, and their rent (measured,
       * every account counted, listed or not). The card and the sheet both print these.
       */
      closableAccounts: z.number().int().nonnegative(),
      closableLamports: RawAmount,
      /** closableLamports in USD at SOL's CoinGecko price; unknown when that price is not known. */
      closableUsd: Usd,
    })
    .superRefine((c, ctx) => {
      if (c.closableAccounts > c.emptyAccounts)
        ctx.addIssue({
          code: "custom",
          message: "the closable accounts are some of the empty accounts",
          path: ["closableAccounts"],
        });
      if (BigInt(c.closableLamports) > BigInt(c.reclaimableLamports))
        ctx.addIssue({
          code: "custom",
          message: "the closable rent is part of the reclaimable rent",
          path: ["closableLamports"],
        });
      if (!c.accounts) return;
      if (c.accounts.length > c.emptyAccounts)
        ctx.addIssue({
          code: "custom",
          message: "the listed accounts are some of the empty accounts",
          path: ["accounts"],
        });
      if (c.accounts.length === c.emptyAccounts) {
        const sum = c.accounts.reduce((a, x) => a + BigInt(x.lamports), 0n);
        if (sum.toString() !== c.reclaimableLamports)
          ctx.addIssue({
            code: "custom",
            message: "the listed accounts add up to the reclaimable rent",
            path: ["accounts"],
          });
        const closable = c.accounts.filter((x) => !x.hasWithheldFees);
        const closableSum = closable.reduce((a, x) => a + BigInt(x.lamports), 0n);
        if (closable.length !== c.closableAccounts || closableSum.toString() !== c.closableLamports)
          ctx.addIssue({
            code: "custom",
            message: "the closable accounts are the listed ones without withheld fees",
            path: ["closableAccounts"],
          });
      }
      if (new Set(c.accounts.map((x) => x.account)).size !== c.accounts.length)
        ctx.addIssue({ code: "custom", message: "each account is listed once", path: ["accounts"] });
    }),
  Unknown,
]);
export type Cleanup = z.infer<typeof Cleanup>;

/**
 * Progressive delivery. A wallet with many tokens needs many sell quotes, and the free quote API allows about 10 a
 * second for the whole server. The first answer comes back within a few seconds; if some quotes are still on their
 * way the report is partial: those rows say `checking`, and the client asks again with
 * `GET /api/wallet/$address?snapshot=<snapshotId>` after `pollAfterMs`. Every poll returns the SAME snapshot (same
 * balances, same prices) with more quotes filled in, until `complete`. Totals in a partial report cover the rows
 * quoted so far.
 */
export const Progress = z.object({
  complete: z.boolean(),
  /** Rows whose quotes are in (a route, no route or an error). */
  rowsDone: z.number().int().nonnegative(),
  /** Rows that get quotes in this snapshot (rows we chose not to quote are not counted). */
  rowsToQuote: z.number().int().nonnegative(),
  /** Ask again after this many milliseconds. Null exactly when complete. */
  pollAfterMs: z.number().int().positive().nullable(),
  /**
   * When the newest sell quote of this report landed: the latest quote that answered (a route or no route; the
   * cross-check probes included, failed calls not). Null before the first answer. Count "Updated Xs ago" from it.
   * It falls inside quotedFrom..quotedTo. Optional so older payloads parse.
   */
  lastQuoteAt: IsoUtc.nullable().optional(),
});
export type Progress = z.infer<typeof Progress>;

/**
 * The running figures while quotes come in (a partial report): the rows in the totals so far plus the rows still
 * checking, which count at their screen price until their quote arrives. The tide on screen drains from these. Rows
 * left out of the totals for good never count. Null once the report is complete (then the totals are the figures).
 */
export const PartialTotals = z.object({
  onScreenUsd: Usd,
  ifSoldNowUsd: Usd,
  pctReal: PctRealOrUnknown,
});
export type PartialTotals = z.infer<typeof PartialTotals>;

/**
 * Facts the "What we see" lines are worded from, worked out by the engine so every screen says the same.
 *  change_24h  the tokens' on-screen move over 24 hours, from each row's CoinGecko 24h change (same amounts assumed),
 *              over the rows in the totals with a known change. Left out when the rows without one hold more than
 *              CHANGE_24H_MISSING_MAX_SHARE of the on-screen value. `movers`: the one or two tokens that move it most
 *              in its own direction (the second only when the first makes up less than CHANGE_24H_MOVERS_ENOUGH_PCT
 *              and it adds at least CHANGE_24H_MOVER_MIN_ADD_PCT), with their whole-number share of that move (rounded
 *              down); null when they make up less than CHANGE_24H_MOVERS_MIN_PCT of it.
 */
export const Insight = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("change_24h"),
    pct: z.number(),
    movers: z
      .object({
        mints: z.array(SolanaAddress).min(1).max(2),
        sharePct: z.number().int().min(CHANGE_24H_MOVERS_MIN_PCT).max(100),
      })
      .nullable(),
    source: z.literal("lowtide"),
    from: z.array(SourceId.exclude(["lowtide"])).min(1),
    at: IsoUtc,
  }),
]);
export type Insight = z.infer<typeof Insight>;

export const WalletReportShape = z.object({
  kind: z.literal("wallet_report"),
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
  progress: Progress,
  freshness: FreshnessBySource,
  sourceHealth: SourceHealthList,
  totals: Totals,
  /** The running figures while the report fills in; null once it is complete. */
  partialTotals: PartialTotals.nullable(),
  /** Facts for "What we see"; each kind at most once, left out when its facts are missing. */
  insights: z.array(Insight).max(4),
  /** Sorted by the engine: biggest gap first. */
  holdings: z.array(HoldingShape).max(WALLET_HOLDINGS_MAX),
  cleanup: Cleanup,
  /** Token accounts the engine found but did not price (count only), e.g. unknown mints. */
  unpricedAccounts: Count,
  attribution: Attribution,
  /**
   * The share card's payload, built on the server from this report: percentage only, no amounts, no address (see
   * SharePayload). Null while the report is partial or when % real is unknown. Sent by the engine since v2.
   */
  share: SharePayload.nullable().optional(),
});
export const WalletReport = WalletReportShape.superRefine((r, ctx) => addIssues(ctx, checkWalletReport(r)));
export type WalletReport = z.infer<typeof WalletReportShape>;
