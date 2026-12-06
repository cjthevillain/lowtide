/**
 * MarketLists: the two lists on Check's starting screen, "Trading now on Solana" and "New pools on Solana", from CoinGecko's
 * on-chain trending_pools and new_pools (first page, with both tokens of each pool). Served by GET /api/market-lists. No
 * quotes: a tap on a row runs Check for that token, and only then are quotes asked for.
 *
 * Row rules (the engine applies them, the contract checks them): at most MARKET_LIST_ROWS rows in CoinGecko's order;
 * each row lists the side of its pool that is not SOL (wrapped SOL), USDC or USDT, and a pool with only those is left
 * out; one row per token; no token whose name or symbol reads as a number or a percentage ("34%"), since it would
 * read like one of our own figures.
 */
import { z } from "zod";
import { addIssues, findBlankLabels, findNonFinite, type Violation } from "./invariants";
import { Attribution, HttpsUrl, IsoUtc, Label, SolanaAddress, Unknown, Usd } from "./primitives";
import { MARKET_LIST_ROWS, marketListSkips } from "./rules";
import { SourceHealthList } from "./source-health";

export const MarketListKind = z.enum(["trending", "new"]);
export type MarketListKind = z.infer<typeof MarketListKind>;

export const MarketListRow = z.object({
  /** The listed side of the pool (not SOL, USDC or USDT): the token a tap checks. */
  token: z.object({ mint: SolanaAddress, symbol: Label, name: Label, logoUrl: HttpsUrl.nullable() }),
  pool: z.object({
    address: SolanaAddress,
    /** CoinGecko's pool name, for example "BB84 / SOL". */
    name: Label,
    reserveUsd: Usd,
    /** When the pool opened; null when CoinGecko does not say. */
    createdAt: IsoUtc.nullable(),
  }),
  /** The pool's 24h volume. */
  volume24hUsd: Usd,
  /**
   * The Lookalike check: true when the token's symbol or name matches a bigger coin's while its mint is different
   * (shown as a pill, never used to hide the row). Null when CoinGecko's coin list could not be read.
   */
  lookalike: z.boolean().nullable(),
  /**
   * The Token-2022 transfer fee in force, in basis points (0 = none; shown as a "Transfer fee x%" pill when above 0),
   * from the engine's mint reads. Null when the mint could not be read.
   */
  transferFeeBps: z.number().int().min(0).max(10_000).nullable(),
});
export type MarketListRow = z.infer<typeof MarketListRow>;

export const MarketList = z.object({
  kind: MarketListKind,
  source: z.literal("coingecko"),
  /** When CoinGecko's list was read. */
  at: IsoUtc,
  rows: z.array(MarketListRow).max(MARKET_LIST_ROWS),
});
export type MarketList = z.infer<typeof MarketList>;

export const MarketListsShape = z.object({
  kind: z.literal("market_lists"),
  schemaVersion: z.literal(1),
  at: IsoUtc,
  /** Each list, or Unknown when CoinGecko's list could not be read (the screen says "Not available right now"). */
  trending: z.union([MarketList, Unknown]),
  new: z.union([MarketList, Unknown]),
  sourceHealth: SourceHealthList,
  attribution: Attribution,
});
export type MarketLists = z.infer<typeof MarketListsShape>;

export function checkMarketLists(m: MarketLists): Violation[] {
  const v: Violation[] = [];
  const bad = (path: (string | number)[], message: string) => v.push({ path, message });
  for (const key of ["trending", "new"] as const) {
    const list = m[key];
    if (!("rows" in list)) continue;
    if (list.kind !== key) bad([key, "kind"], "each list sits under its own name");
    list.rows.forEach((r, i) => {
      if (marketListSkips(r.token))
        bad([key, "rows", i, "token"], "no SOL, USDC or USDT, and no token whose name reads as a number or a %");
      if (list.rows.findIndex((x) => x.token.mint === r.token.mint) !== i)
        bad([key, "rows", i, "token", "mint"], "one row per token");
    });
  }
  v.push(...findNonFinite(m), ...findBlankLabels(m));
  return v;
}

export const MarketLists = MarketListsShape.superRefine((m, ctx) => addIssues(ctx, checkMarketLists(m)));
