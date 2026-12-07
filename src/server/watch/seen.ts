/**
 * What one check of a wallet saw, in the terms the Watch rules use, and what a watch remembers between checks.
 */
import { z } from "zod";
import {
  Decimals,
  IsoUtc,
  RawAmount,
  SourceId,
  TokenRef as TokenRefSchema,
  WATCH_PCT_MAX_UNCHECKED_PCT,
  type TokenRef,
  type WalletReport,
} from "@/contracts";

// ---------------------------------------------------------------- what a check saw

/** A value read in a check, with its source and time (the contract's Known shape, numbers only). */
const Seen = z.object({
  value: z.number().nonnegative(),
  source: SourceId,
  at: IsoUtc,
  from: z.array(SourceId).optional(),
});
export type Seen = z.infer<typeof Seen>;

/** A balance as read: the raw amount (a u64 string) and the mint's decimals. */
const Amount = z.object({ raw: RawAmount, decimals: Decimals });
export type Amount = z.infer<typeof Amount>;

export type TokenSeen = {
  mint: string;
  token: TokenRef;
  /** The balance this check read (null when unknown). */
  amount: Amount | null;
  /** The bag at the CoinGecko price (null when there was no price). */
  screen: Seen | null;
  /** The full sale: a route and what it gets, no route (gets 0, Jupiter said so), or null when we could not tell. */
  sale: { kind: "route" | "no_route"; gets: Seen } | null;
  /** The money in all the token's pools (CoinGecko total reserve), null when unknown. */
  pools: { usd: number; at: number } | null;
};

export type WalletSeen = {
  at: number;
  /** Whether every row's quote came back (the report is complete). Tokens leaving are judged on complete checks only. */
  complete: boolean;
  /**
   * Every mint the wallet holds any of, as this check read the balances: rows the report could not price or name are
   * in here too, so a row missing from `tokens` is not taken for a token that left. Null when not known (then nothing
   * is judged gone).
   */
  held: string[] | null;
  tokens: TokenSeen[];
  /** % real of the wallet, when this check can be judged on it (see the header); else null. */
  pctReal: Seen | null;
  screenUsd: number | null;
  sellUsd: number | null;
};

const known = (v: { value: number | null; source?: string; at?: string; from?: string[] }): Seen | null =>
  v.value === null || v.source === undefined || v.at === undefined
    ? null
    : Seen.parse({ value: v.value, source: v.source, at: v.at, ...(v.from ? { from: v.from } : {}) });

/** What one finished report says, in the terms the rules use. `held`: every mint the balances showed (Engine.watchView). */
export function seenIn(
  report: WalletReport,
  pools: Map<string, { usd: number; at: number }>,
  now: number,
  held: ReadonlySet<string> | null = null,
): WalletSeen {
  const tokens: TokenSeen[] = report.holdings.map((h) => ({
    mint: h.token.mint,
    token: h.token,
    amount: { raw: h.amount.raw, decimals: h.amount.decimals },
    screen: known(h.onScreenUsd),
    sale:
      h.quote.kind === "quoted" || h.quote.kind === "no_route"
        ? (() => {
            const gets = known(h.sellNowUsd);
            return gets ? { kind: h.quote.kind === "quoted" ? ("route" as const) : ("no_route" as const), gets } : null;
          })()
        : null,
    pools: pools.get(h.token.mint) ?? null,
  }));
  // % real is judged only on a complete check where the rows we could not quote are a small part of the screen value.
  const priced = report.holdings.filter(
    (h) => h.onScreenUsd.value !== null && (h.inTotals || h.notInTotalsReason === "quote_failed"),
  );
  const screenAll = priced.reduce((s, h) => s + h.onScreenUsd.value!, 0);
  const unchecked = priced.filter((h) => !h.inTotals).reduce((s, h) => s + h.onScreenUsd.value!, 0);
  const judged =
    report.progress.complete && screenAll > 0 && (unchecked / screenAll) * 100 < WATCH_PCT_MAX_UNCHECKED_PCT;
  const pct = report.totals.pctReal;
  return {
    at: now,
    complete: report.progress.complete,
    held: held ? [...new Set([...held, ...tokens.map((t) => t.mint)])] : null,
    tokens,
    pctReal: judged && pct.value !== null ? known(pct) : null,
    screenUsd: report.totals.onScreenUsd.value,
    sellUsd: report.totals.ifSoldNowUsd.value,
  };
}

// ---------------------------------------------------------------- what a watch remembers

const SaleState = z.enum(["route", "no_route"]);
const TokenMemory = z.object({
  /** Route or no route, as last alerted (or as first seen). */
  sale: SaleState.nullable(),
  /** A different state seen on the latest checks in a row, and how many. */
  pending: z.object({ sale: SaleState, count: z.number().int().positive() }).nullable(),
  /** The latest full sale with a route: the "before" of a no_buyers alert. */
  lastRoute: Seen.nullable(),
  /** The latest full sale with no route: the "before" of a buyers_returned alert. */
  lastNoRoute: Seen.nullable(),
  /** Pool totals in the window, oldest first. */
  pools: z.array(z.object({ usd: z.number().nonnegative(), at: z.number() })).max(256),
  /** The bag on screen when last seen with a price (USD). */
  screenUsd: z.number().nonnegative().nullable(),
  /**
   * The last check that had this token as a row: the token, the balance and the bag on screen (the "before" of
   * token_left). A watch saved before this field existed reads as null until its next check.
   */
  last: z
    .object({ token: TokenRefSchema, amount: Amount.nullable(), screen: Seen.nullable() })
    .nullable()
    .default(null),
  /** Complete checks in a row whose balances showed none of it (token_left at WATCH_CONFIRM_CHECKS). */
  gone: z.number().int().nonnegative().default(0),
});
export type TokenMemory = z.infer<typeof TokenMemory>;

/** One reading of the whole wallet: the screen value of every token held (USD), how many tokens, when (ms). */
export const WalletReading = z.object({
  usd: z.number().nonnegative(),
  tokens: z.number().int().nonnegative(),
  at: z.number(),
});
export type WalletReading = z.infer<typeof WalletReading>;

export const WatchMemory = z.object({
  tokens: z.record(z.string(), TokenMemory),
  /** The % real line state: the line it was judged against, whether it was below, and the reading. */
  pct: z.object({ line: z.number().int(), below: z.boolean(), seen: Seen }).nullable(),
  /** Cool-down: alert key (kind:mint or kind:wallet) -> when it was last alerted (ms). */
  sent: z.record(z.string(), z.number()),
  /**
   * The wallet_emptied state: the last judged reading at or above WATCH_MIN_BAG_USD (the "before"), the judged checks
   * in a row under it since, and whether the wallet is empty as last alerted (or as first seen).
   */
  wallet: z
    .object({ before: WalletReading.nullable(), under: z.number().int().nonnegative(), empty: z.boolean() })
    .nullable()
    .default(null),
});
export type WatchMemory = z.infer<typeof WatchMemory>;

export const emptyMemory = (): WatchMemory => ({ tokens: {}, pct: null, sent: {}, wallet: null });
