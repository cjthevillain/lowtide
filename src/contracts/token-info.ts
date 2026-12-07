/**
 * TokenInfo: the quick look for "Check before you buy". Paste a token address, get its name, symbol, logo, CoinGecko
 * price and a short pool summary, before any quote is asked (the round trip is GET /api/check). Served by
 * GET /api/token-info/$mint. Every number comes from CoinGecko (price, pools) or Solana RPC (token program, transfer
 * fee); none of it is a quote.
 */
import { z } from "zod";
import { addIssues, findBlankLabels, findNonFinite, type Violation } from "./invariants";
import { TOKEN_CHECK_COUNT } from "./rules";
import {
  Attribution,
  Count,
  ExternalSource,
  Freshness,
  IsoUtc,
  Label,
  Percent,
  Reason,
  SolanaAddress,
  TokenRef,
  Usd,
  measured,
} from "./primitives";
import { SourceHealthList } from "./source-health";
import { LookalikeRef } from "./wallet-report";

/** How many pools TokenInfo lists at most. */
export const TOKEN_INFO_TOP_POOLS = 3;
/** CoinGecko's token pool list is read one page deep: this many pools at most. */
export const TOKEN_INFO_POOLS_LISTED_MAX = 20;

/** One pool as CoinGecko lists it. */
export const PoolSummary = z.object({
  address: SolanaAddress,
  /** CoinGecko's pool name, for example "JUP / SOL". */
  name: Label,
  /** CoinGecko's DEX id, for example "raydium" or "orca"; null when it is not listed. */
  dex: Label.nullable(),
  reserveUsd: Usd,
  volume24hUsd: Usd,
  createdAt: IsoUtc.nullable(),
  /** The pool fee as CoinGecko lists it, in percent; null when it is not listed (true for most pools). */
  feePct: z.number().min(0).max(100).nullable(),
  /**
   * True when the pool claims real money (a reserve of DEAD_RESERVE_USD or more) but traded under DEAD_VOLUME_24H_USD
   * in 24 hours: money on paper with no trades.
   */
  idle: z.boolean().optional(),
});
export type PoolSummary = z.infer<typeof PoolSummary>;

/** The seven checks of Check's verdict, in the order it shows them. */
export const TOKEN_CHECK_IDS = [
  "pool_age",
  "price_24h",
  "top10",
  "creator",
  "lookalike",
  "transfer_tax",
  "authorities",
] as const;
export const TokenCheckId = z.enum(TOKEN_CHECK_IDS);

/** The reason codes a check's line can use; a check that stands out has exactly one line. */
export const TOKEN_CHECK_LINE_CODES: Record<z.infer<typeof TokenCheckId>, readonly string[]> = {
  pool_age: ["pool_age"],
  price_24h: ["price_move"],
  top10: ["top10"],
  creator: ["creator_share"],
  lookalike: ["lookalike"],
  transfer_tax: ["transfer_fee"],
  authorities: ["mint_authority", "freeze_authority", "mint_freeze_authority"],
};

/** One check of the verdict: its value in words ("17 hours", "Up 573.5%"), or null when it could not be read. */
export const TokenCheck = z
  .object({
    id: TokenCheckId,
    label: Label,
    value: Label.nullable(),
    standsOut: z.boolean(),
    source: ExternalSource,
  })
  .refine((c) => c.value !== null || !c.standsOut, "a check that could not be read never stands out");
export type TokenCheck = z.infer<typeof TokenCheck>;

export const TokenInfoShape = z.object({
  kind: z.literal("token_info"),
  schemaVersion: z.literal(1),
  /** When this answer was put together (values carry their own read times). */
  at: IsoUtc,
  token: TokenRef,
  /** CoinGecko's price and 24h change; Unknown (`not_listed` / `no_price`) when CoinGecko has none. */
  price: z.object({ usd: Usd, change24hPct: Percent }),
  pools: z.object({
    /**
     * How many pools CoinGecko lists for the token on the first page of its list (at most TOKEN_INFO_POOLS_LISTED_MAX).
     * 0 means it lists none. Unknown when the list could not be read, or CoinGecko does not list the token.
     */
    count: Count,
    /** True when that first page is full: the token may have more pools than `count`. */
    countCapped: z.boolean(),
    /**
     * The token's liquidity and 24h volume as CoinGecko totals them for the token (`total_reserve_in_usd`,
     * `volume_usd.h24`). Not the sum of the pools below: a pool's reserve counts both of its tokens.
     */
    totalReserveUsd: Usd,
    volume24hUsd: Usd,
    /** Up to TOKEN_INFO_TOP_POOLS of the listed pools, largest reserve first. */
    top: z.array(PoolSummary).max(TOKEN_INFO_TOP_POOLS),
  }),
  /** The bigger coin this token copies (the wallet's lookalike rule), or null. */
  lookalikeOf: LookalikeRef.nullable(),
  /** The Token-2022 transfer fee in force (0 for a plain SPL token), from Solana RPC. */
  transferFeeBps: measured(z.number().int().min(0).max(10_000)),
  /** CoinGecko's holder facts: how many hold it, the top 10 wallets' share and the creator's share (percent). */
  holders: z.object({ count: Count, top10Pct: Percent, creatorPct: Percent }).optional(),
  /**
   * "What we see", plain English: lines that are not among the seven checks first (not listed, no price, no pools,
   * an idle pool), then the lines of the checks that stand out, in the checks' order.
   */
  reasons: z.array(Reason).max(12),
  /**
   * Check's verdict: the seven checks, and how many things stand out (the lines that are not checks, plus each check
   * that stands out once, even with two lines). Null when it could not be put together.
   */
  verdict: z
    .object({ checks: z.array(TokenCheck).length(TOKEN_CHECK_COUNT), standsOut: z.number().int().nonnegative() })
    .nullable()
    .optional(),
  freshness: z
    .object({ coingecko: Freshness, solana_rpc: Freshness })
    .refine(
      (f) => f.coingecko.source === "coingecko" && f.solana_rpc.source === "solana_rpc",
      "each freshness entry names its own source",
    ),
  sourceHealth: SourceHealthList,
  attribution: Attribution,
});

export function checkTokenInfo(t: TokenInfo): Violation[] {
  const v: Violation[] = [];
  const bad = (path: (string | number)[], message: string) => v.push({ path, message });
  const p = t.pools;
  if (p.count.value !== null && p.top.length > p.count.value)
    bad(["pools", "top"], "the pools listed are among the pools counted");
  if (p.countCapped !== (p.count.value === TOKEN_INFO_POOLS_LISTED_MAX))
    bad(["pools", "countCapped"], "countCapped is set exactly when the list is full");
  p.top.forEach((pool, i) => {
    const prev = p.top[i - 1];
    if (prev && (pool.reserveUsd.value ?? -1) > (prev.reserveUsd.value ?? -1))
      bad(["pools", "top", i], "pools go from the largest reserve down");
    if (p.top.findIndex((x) => x.address === pool.address) !== i) bad(["pools", "top", i, "address"], "each pool once");
  });
  if (t.price.usd.value !== null && "source" in t.price.usd && t.price.usd.source !== "coingecko")
    bad(["price", "usd"], "the price is CoinGecko’s");
  if (t.verdict) {
    const v = t.verdict;
    if (v.checks.some((c, i) => c.id !== TOKEN_CHECK_IDS[i])) bad(["verdict", "checks"], "the seven checks, in order");
    const checkCodes = new Set(Object.values(TOKEN_CHECK_LINE_CODES).flat());
    const others = t.reasons.filter((r) => !checkCodes.has(r.code)).length;
    if (v.standsOut !== others + v.checks.filter((c) => c.standsOut).length)
      bad(["verdict", "standsOut"], "what stands out is the other lines plus the checks that stand out");
    v.checks.forEach((c, i) => {
      const lines = t.reasons.filter((r) => TOKEN_CHECK_LINE_CODES[c.id].includes(r.code)).length;
      if (lines !== (c.standsOut ? 1 : 0))
        bad(["verdict", "checks", i], "a check that stands out has exactly one line, and one that does not has none");
    });
  }
  if (t.lookalikeOf && t.lookalikeOf.mint === t.token.mint)
    bad(["lookalikeOf", "mint"], "a token is never a lookalike of itself");
  v.push(...findNonFinite(t), ...findBlankLabels(t));
  return v;
}

export const TokenInfo = TokenInfoShape.superRefine((t, ctx) => addIssues(ctx, checkTokenInfo(t)));
export type TokenInfo = z.infer<typeof TokenInfoShape>;
