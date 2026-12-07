/**
 * TokenDetail: one token inside a wallet report (or the example basket). Served by GET /api/token/$mint?address=...
 * Shows: you hold, price and 24h, the exit-door curve from about 16 real quotes, tiles, "What we see", and the sell
 * review entry point.
 */
import { z } from "zod";
import { addIssues, checkTokenDetail } from "./invariants";
import {
  Attribution,
  ExampleInfo,
  FreshnessBySource,
  IsoUtc,
  Label,
  Percent,
  RawAmount,
  Reason,
  SnapshotId,
  SolanaAddress,
  TokenRef,
  Unknown,
  Usd,
  WalletAddress,
  measured,
} from "./primitives";
import { MinReceived, RouteStep } from "./quote";
import { CURVE_POINTS_MAX, CURVE_POINTS_MIN, PRICE_PATH_MIN_CANDLES, SELLS_IN_FULL_LINE } from "./rules";
import { SourceHealthList } from "./source-health";
import { FeeEstimates, HoldingShape } from "./wallet-report";

/**
 * One sampled sale size on the exit-door curve. x = size (on-screen USD), y = share of the screen price received.
 *  quoted    received and pctReceived are known
 *  no_route  nothing comes back at this size (received 0, pctReceived 0)
 *  error     the quote failed; the point is a gap in the line, not a drop to 0
 */
export const CurvePoint = z
  .object({
    sizeRaw: RawAmount,
    sizeUsd: z.number().nonnegative(),
    /** Share of the bag this size is (0-100]. */
    pctOfBag: z.number().gt(0).max(100),
    outcome: z.enum(["quoted", "no_route", "error"]),
    receivedUsd: z.number().nonnegative().nullable(),
    pctReceived: z.number().nonnegative().nullable(),
    at: IsoUtc,
    /**
     * Jupiter's minimum out at this size (otherAmountThreshold, at QUOTE_SLIPPAGE_BPS): the least the swap would
     * accept. Set (or null when Jupiter did not send it) for a quoted point; null for no route or a failed quote.
     * Sent by the engine since v2.
     */
    minReceived: MinReceived.nullable().optional(),
    /** The route Jupiter found at this size, step by step; null for no route or a failed quote. Since engine v2. */
    route: z.array(RouteStep).min(1).max(16).nullable().optional(),
    /**
     * The fees already inside this size's quote (estimates in USD at CoinGecko prices, part of "Price slips as you
     * sell", never taken off again), priced exactly like the row's feesInQuote. Quoted points only.
     * poolFeeUsd: the pool fees of the route's legs whose CoinGecko pool lists pool_fee_percentage; null when none
     * does or the pools could not be read. poolFeeLegs: how many legs list a fee, of how many (null when not read).
     */
    poolFeeUsd: z.number().nonnegative().nullable().optional(),
    poolFeeLegs: z
      .object({ withFee: z.number().int().nonnegative(), total: z.number().int().positive() })
      .refine((l) => l.withFee <= l.total, "no more legs with a fee than legs")
      .nullable()
      .optional(),
    /** The Token-2022 transfer fee on this size (0 for a token with none); null when the fee in force is unknown. */
    transferFeeUsd: z.number().nonnegative().nullable().optional(),
    /** The mint's maximum transfer fee (raw), set only when that cap is what applies at this size. */
    transferFeeCapRaw: RawAmount.nullable().optional(),
  })
  .refine(
    (p) =>
      p.outcome === "quoted"
        ? p.receivedUsd !== null && p.pctReceived !== null
        : p.outcome === "no_route"
          ? p.receivedUsd === 0 && p.pctReceived === 0
          : p.receivedUsd === null && p.pctReceived === null,
    "curve point values match its outcome (errors are gaps, never zeros)",
  )
  .refine(
    (p) => p.outcome === "quoted" || ((p.minReceived ?? null) === null && (p.route ?? null) === null),
    "only a quoted point has a minimum out and a route",
  )
  .refine(
    (p) =>
      p.outcome === "quoted" ||
      [p.poolFeeUsd, p.poolFeeLegs, p.transferFeeUsd, p.transferFeeCapRaw].every((v) => (v ?? null) === null),
    "only a quoted point carries the fees inside its quote",
  )
  .refine(
    (p) => (p.poolFeeUsd ?? null) === null || (p.poolFeeLegs?.withFee ?? 0) > 0,
    "a pool fee comes from at least one leg that lists one",
  )
  .refine(
    (p) => !p.minReceived || p.receivedUsd === null || p.minReceived.usd <= p.receivedUsd * (1 + 1e-9),
    "the minimum out is not more than the quote",
  );
export type CurvePoint = z.infer<typeof CurvePoint>;

export const ExitCurve = z.object({
  snapshotId: SnapshotId,
  source: z.literal("jupiter"),
  /** The Sells in full line drawn across the chart. */
  line: z.literal(SELLS_IN_FULL_LINE),
  points: z.array(CurvePoint).min(CURVE_POINTS_MIN).max(CURVE_POINTS_MAX),
  at: IsoUtc,
});
export type ExitCurve = z.infer<typeof ExitCurve>;

/** The stat tiles under the chart ("Pool size", "24h volume", "Top 10 holders", "Creator share", ...). */
export const TileId = z.enum(["pool_size", "volume_24h", "top10_holders", "creator_share", "holders", "pool_age"]);
export const Tile = z
  .object({
    id: TileId,
    label: Label,
    value: measured(z.number()),
    unit: z.enum(["usd", "pct", "count", "hours"]),
    /**
     * Pool size only: the pool claims money but did not trade in 24 hours (classify.ts, idlePool). Its value is then
     * the money a sale could reach, never more than the token's liquidity (the figure the wallet and Check show), and
     * the tile says "No trades in 24 h".
     */
    idle: z.boolean().optional(),
  })
  .refine((t) => !t.idle || t.id === "pool_size", { message: "only the pool size tile can be idle", path: ["idle"] });
export type Tile = z.infer<typeof Tile>;

/** One window of a pool's trades: how many buys and sells, and how many distinct wallets made them. */
export const PoolTradeWindow = z
  .object({
    buys: z.number().int().nonnegative(),
    sells: z.number().int().nonnegative(),
    buyers: z.number().int().nonnegative(),
    sellers: z.number().int().nonnegative(),
  })
  .refine(
    (w) => w.buyers <= w.buys && w.sellers <= w.sells,
    "each wallet that bought made at least one buy, and each that sold one sale",
  );
export type PoolTradeWindow = z.infer<typeof PoolTradeWindow>;

/**
 * The pool's price over the last 24 hours, for the line at the top of Pool activity: CoinGecko's 15-minute candles
 * (their closes, oldest first), then the screen price now as the last point. Sent only with at least
 * PRICE_PATH_MIN_CANDLES candles in the last 24 hours.
 */
export const PricePath = z
  .object({
    source: z.literal("coingecko"),
    at: IsoUtc,
    closes: z
      .array(z.object({ t: IsoUtc, usd: z.number().positive() }))
      .min(PRICE_PATH_MIN_CANDLES)
      .max(96),
    /** The screen price (CoinGecko's, the holding's priceUsd): the line's last point. */
    nowUsd: z.number().positive(),
    /**
     * What selling the whole holding now pays per token: the screen price times If sold now over On screen. Null when
     * there is no full-sale quote, or when it is within PRICE_PATH_SALE_MIN_GAP_PCT of the screen price.
     */
    fullSaleUsd: z.number().positive().nullable(),
  })
  .refine((p) => p.closes.every((c, i) => i === 0 || c.t > p.closes[i - 1]!.t), "candles go from oldest to newest");
export type PricePath = z.infer<typeof PricePath>;

/**
 * Pool activity on the token page: the trades of the token's biggest pool (CoinGecko's top pool for the token, from
 * the tokens/multi answer the wallet already reads; no extra call). Sent only when CoinGecko gives every window and
 * the token is the pool's base token (the buys and sells are of it).
 */
export const PoolActivity = z
  .object({
    pool: z.object({
      address: SolanaAddress,
      /** CoinGecko's pool name, for example "DELIA / SOL". */
      name: Label,
      dex: Label.nullable(),
    }),
    source: z.literal("coingecko"),
    at: IsoUtc,
    trades: z.object({ m5: PoolTradeWindow, h1: PoolTradeWindow, h6: PoolTradeWindow, h24: PoolTradeWindow }),
    /** The token's price change in the pool over 5 minutes, 1 hour and 6 hours, in percent; null when not sent. */
    priceChangePct: z.object({ m5: z.number().nullable(), h1: z.number().nullable(), h6: z.number().nullable() }),
    /** The 24-hour price path (one more CoinGecko call, pools/{pool}/ohlcv); null when there is not enough of it. */
    pricePath: PricePath.nullable().optional(),
  })
  .superRefine((a, ctx) => {
    const t = a.trades;
    const order = [t.m5, t.h1, t.h6, t.h24];
    for (let i = 1; i < order.length; i++) {
      const [s, l] = [order[i - 1]!, order[i]!];
      if (s.buys > l.buys || s.sells > l.sells)
        ctx.addIssue({
          code: "custom",
          message: "a longer window holds every trade of a shorter one",
          path: ["trades"],
        });
    }
  });
export type PoolActivity = z.infer<typeof PoolActivity>;

export const TokenDetailShape = z.object({
  kind: z.literal("token_detail"),
  schemaVersion: z.literal(1),
  snapshotId: SnapshotId,
  snapshotAt: IsoUtc,
  address: WalletAddress,
  example: ExampleInfo.nullable(),
  token: TokenRef,
  /** The same row as in the wallet report (same snapshot). */
  holding: HoldingShape,
  price: z.object({ usd: Usd, change24hPct: Percent }),
  curve: z.union([ExitCurve, Unknown]),
  tiles: z.array(Tile).max(6),
  reasons: z.array(Reason).max(10),
  /**
   * Fees for selling this token, the same shape as the wallet totals' fees, for this one row: the network fee for its
   * sale (one sale when the whole bag has a route, else none; `networkFeePerSale*` is the fee for one sale either
   * way), and the transfer and pool fees already inside its quote. Nothing here is taken off "If sold now". Sent by
   * the engine since v2.
   */
  fees: FeeEstimates.optional(),
  /** The biggest pool's trades (see PoolActivity); null when CoinGecko did not send them. */
  poolActivity: PoolActivity.nullable().optional(),
  freshness: FreshnessBySource,
  sourceHealth: SourceHealthList,
  attribution: Attribution,
});
export const TokenDetail = TokenDetailShape.superRefine((t, ctx) => addIssues(ctx, checkTokenDetail(t)));
export type TokenDetail = z.infer<typeof TokenDetailShape>;
