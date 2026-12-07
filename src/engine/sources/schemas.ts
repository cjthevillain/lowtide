/**
 * zod schemas for the parts of each upstream response the engine reads. Only the fields we use are listed (zod drops
 * the rest), so a new field upstream changes nothing, and a missing or retyped field becomes a `bad_response` source
 * error instead of a crash or a wrong number.
 */
import { z } from "zod";

/** A decimal number sent as a string or a number. */
export const NumLike = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) {
    ctx.addIssue({ code: "custom", message: "not a finite number" });
    return z.NEVER;
  }
  return n;
});
export const NumLikeNullable = z
  .union([NumLike, z.null()])
  .optional()
  .transform((v) => v ?? null);
const RawStr = z.string().regex(/^(0|[1-9][0-9]*)$/);
const B58 = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);

// ---------------------------------------------------------------- Solana JSON-RPC

export const RpcError = z.object({ error: z.object({ code: z.number(), message: z.string() }) });
export const rpcResult = <T extends z.ZodType>(result: T) => z.object({ result });

/**
 * Lamports as the RPC sends them: a JSON integer, up to a u64. zod's `int()` takes safe integers only (up to 2^53 - 1),
 * so a balance above about 9,007,199 SOL failed the answer and the wallet read as "Balances are down". Above 2^53 a JSON
 * number is no longer exact: such a balance reads within a few lamports of the true one.
 */
export const Lamports = z.number().nonnegative().refine(Number.isInteger, "a whole number of lamports");
export const GetBalance = rpcResult(z.object({ context: z.object({ slot: z.number() }), value: Lamports }));

const TokenAccountExtension = z.object({ extension: z.string(), state: z.unknown().optional() });
export const ParsedTokenAccount = z.object({
  pubkey: B58,
  account: z.object({
    lamports: z.number().int().nonnegative(),
    owner: B58,
    data: z.object({
      program: z.string(),
      parsed: z.object({
        type: z.string(),
        info: z.object({
          mint: B58,
          state: z.string(),
          tokenAmount: z.object({ amount: RawStr, decimals: z.number().int().min(0).max(255) }),
          extensions: z.array(TokenAccountExtension).optional(),
        }),
      }),
    }),
  }),
});
export type ParsedTokenAccount = z.infer<typeof ParsedTokenAccount>;
export const GetTokenAccountsByOwner = rpcResult(
  z.object({ context: z.object({ slot: z.number() }), value: z.array(ParsedTokenAccount) }),
);

const TransferFee = z.object({
  epoch: z.number().int().nonnegative(),
  maximumFee: z.union([z.number(), z.string()]),
  transferFeeBasisPoints: z.number().int().min(0).max(10_000),
});
export const MintExtension = z.object({ extension: z.string(), state: z.unknown().optional() });
export const TransferFeeConfigState = z.object({ newerTransferFee: TransferFee, olderTransferFee: TransferFee });
export const TokenMetadataState = z.object({ name: z.string(), symbol: z.string() });
export const ParsedMintAccount = z.object({
  owner: B58,
  lamports: z.number(),
  data: z.union([
    z.object({
      program: z.string(),
      parsed: z.object({
        type: z.string(),
        info: z.object({
          decimals: z.number().int().min(0).max(255),
          supply: RawStr,
          mintAuthority: z.string().nullable().optional(),
          freezeAuthority: z.string().nullable().optional(),
          extensions: z.array(MintExtension).optional(),
        }),
      }),
    }),
    // Not a parsable mint (base64 fallback): kept so one odd account does not fail the batch.
    z.tuple([z.string(), z.string()]),
  ]),
});
export const GetMultipleMints = rpcResult(
  z.object({ context: z.object({ slot: z.number() }), value: z.array(ParsedMintAccount.nullable()) }),
);
/**
 * Accounts read with a one-byte data slice at offset 165 (base64): the owner, the size (`space`, sent by current RPC
 * nodes) and, for an account longer than 165 bytes, the byte where Token-2022 says mint (1) or token account (2).
 */
export const GetAccountKinds = rpcResult(
  z.object({
    context: z.object({ slot: z.number() }),
    value: z.array(
      z
        .object({
          owner: B58,
          space: z.number().int().nonnegative().optional(),
          data: z.tuple([z.string(), z.literal("base64")]),
        })
        .nullable(),
    ),
  }),
);
export const GetMultipleRaw = rpcResult(
  z.object({
    context: z.object({ slot: z.number() }),
    value: z.array(z.object({ owner: B58, data: z.tuple([z.string(), z.literal("base64")]) }).nullable()),
  }),
);
export const GetEpochInfo = rpcResult(z.object({ epoch: z.number().int().nonnegative() }));
export const GetLatestBlockhash = rpcResult(z.object({ value: z.object({ blockhash: B58 }) }));
export const GetFeeForMessage = rpcResult(z.object({ value: z.number().int().nonnegative().nullable() }));
export const GetRecentPrioritizationFees = rpcResult(
  z.array(z.object({ slot: z.number(), prioritizationFee: z.number().nonnegative() })),
);

// ---------------------------------------------------------------- CoinGecko (on-chain and coins)

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
/**
 * HTML entities in a name or symbol as CoinGecko sends some ("Fish &amp; Chips"), decoded once: named (&amp; &lt; &gt;
 * &quot; &apos; &nbsp;) and numeric (&#39; &#x27;). One pass, so "&amp;amp;" reads "&amp;". Anything else stays as sent.
 */
export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#[0-9]{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,4});/gi, (all, body: string) => {
    if (body[0] !== "#") return NAMED_ENTITIES[body.toLowerCase()] ?? all;
    const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : all;
  });
}
/** A CoinGecko name or symbol, with its HTML entities decoded. */
const CgText = z.string().transform(decodeEntities);

const NullableStrMap = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
export const CgSimpleTokenPrice = z.object({
  data: z.object({
    attributes: z.object({
      token_prices: NullableStrMap,
      h24_price_change_percentage: NullableStrMap.optional(),
      h24_volume_usd: NullableStrMap.optional(),
      total_reserve_in_usd: NullableStrMap.optional(),
    }),
  }),
});

/** One trading window of a pool: trades and the distinct wallets behind them. */
const CgTradeWindow = z.object({
  buys: z.number().int().nonnegative(),
  sells: z.number().int().nonnegative(),
  buyers: z.number().int().nonnegative(),
  sellers: z.number().int().nonnegative(),
});
/**
 * A pool's trades per window (pool activity on the token page). Read leniently: an odd or missing value makes the
 * whole block null (the card then hides), never a failed pools answer.
 */
const CgPoolTransactions = z
  .object({ m5: CgTradeWindow, h1: CgTradeWindow, h6: CgTradeWindow, h24: CgTradeWindow })
  .nullable()
  .optional()
  .catch(null)
  .transform((v) => v ?? null);
/** The pool's base token price change per window, in percent (each one null when missing or odd). */
const CgPoolPriceChange = z
  .object({ m5: NumLikeNullable.catch(null), h1: NumLikeNullable.catch(null), h6: NumLikeNullable.catch(null) })
  .nullable()
  .optional()
  .catch(null)
  .transform((v) => v ?? null);

const CgPoolAttributes = z.object({
  address: B58,
  name: CgText,
  reserve_in_usd: NumLikeNullable,
  volume_usd: z.object({ h24: NumLikeNullable }).partial().nullable().optional(),
  pool_created_at: z.string().nullable().optional(),
  pool_fee_percentage: NumLikeNullable,
  transactions: CgPoolTransactions,
  price_change_percentage: CgPoolPriceChange,
});
const CgRelId = z.object({ data: z.object({ id: z.string() }).nullable() }).optional();
export const CgPool = z.object({
  id: z.string(),
  type: z.literal("pool"),
  attributes: CgPoolAttributes,
  relationships: z.object({ dex: CgRelId, base_token: CgRelId.catch(undefined) }).optional(),
});
export type CgPool = z.infer<typeof CgPool>;

export const CgTokensMulti = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      attributes: z.object({
        address: B58,
        name: CgText.nullable(),
        symbol: CgText.nullable(),
        decimals: z.number().int().nullable().optional(),
        image_url: z.string().nullable().optional(),
        coingecko_coin_id: z.string().nullable().optional(),
        price_usd: NumLikeNullable,
        total_reserve_in_usd: NumLikeNullable,
        volume_usd: z.object({ h24: NumLikeNullable }).partial().nullable().optional(),
      }),
      relationships: z
        .object({ top_pools: z.object({ data: z.array(z.object({ id: z.string() })) }).optional() })
        .optional(),
    }),
  ),
  included: z.array(z.unknown()).optional(),
});

export const CgPoolsMulti = z.object({ data: z.array(CgPool) });

/** A token as CoinGecko includes it next to a pool list (include=base_token): the market lists on Check. */
export const CgIncludedToken = z.object({
  id: z.string(),
  type: z.literal("token"),
  attributes: z.object({
    address: B58,
    name: CgText.nullable(),
    symbol: CgText.nullable(),
    image_url: z.string().nullable().optional(),
  }),
});
/**
 * trending_pools and new_pools (first page) with include=base_token,quote_token. Each pool is read on its own (a
 * pool in an odd shape is left out, not the whole list); the volume is the pool's 24h volume.
 */
export const CgPoolList = z.object({
  data: z.array(z.unknown()),
  included: z.array(z.unknown()).optional(),
});
export const CgListedPool = z.object({
  id: z.string(),
  type: z.literal("pool"),
  attributes: z.object({
    address: B58,
    name: CgText,
    reserve_in_usd: NumLikeNullable,
    volume_usd: z.object({ h24: NumLikeNullable }).partial().nullable().optional(),
    pool_created_at: z.string().nullable().optional(),
  }),
  relationships: z.object({
    base_token: z.object({ data: z.object({ id: z.string() }) }),
    quote_token: z
      .object({ data: z.object({ id: z.string() }) })
      .nullable()
      .optional()
      .catch(null),
  }),
});

export const CgTokenInfo = z.object({
  data: z.object({
    attributes: z.object({
      holders: z
        .object({
          count: z.number().int().nullable().optional(),
          distribution_percentage: z.object({ top_10: NumLikeNullable }).partial().nullable().optional(),
        })
        .nullable()
        .optional(),
      developer_holding_percentage: NumLikeNullable,
      mint_authority: z.string().nullable().optional(),
      freeze_authority: z.string().nullable().optional(),
      is_honeypot: z.union([z.string(), z.boolean()]).nullable().optional(),
    }),
  }),
});

/** A pool's candles (pools/{pool}/ohlcv/minute): [unix seconds, open, high, low, close, volume], newest first. */
export const CgPoolOhlcv = z.object({
  data: z.object({
    attributes: z.object({ ohlcv_list: z.array(z.array(z.union([z.number(), z.string(), z.null()]))) }),
  }),
});

export const CgCoinsList = z.array(
  z.object({
    id: z.string(),
    symbol: CgText,
    name: CgText,
    platforms: z.record(z.string(), z.string().nullable()).nullable().optional(),
  }),
);
export const CgCoinsMarkets = z.array(
  z.object({ id: z.string(), symbol: CgText, name: CgText, market_cap_rank: z.number().nullable().optional() }),
);

// ---------------------------------------------------------------- Jupiter

export const JupQuote = z.object({
  inputMint: B58,
  inAmount: RawStr,
  outputMint: B58,
  outAmount: RawStr,
  /** The least the swap would accept at the quote's slippage (ExactIn). */
  otherAmountThreshold: RawStr.optional(),
  priceImpactPct: NumLikeNullable,
  slippageBps: z.number().int(),
  routePlan: z.array(
    z.object({
      // Jupiter sent no feeAmount or feeMint here on 2 and 3 Dec 2026 (see docs/ARCHITECTURE.md, pool fees).
      swapInfo: z.object({
        ammKey: B58,
        label: z.string().nullable().optional(),
        inputMint: B58,
        outputMint: B58,
        inAmount: RawStr,
        outAmount: RawStr,
      }),
      percent: z.number().nullable().optional(),
    }),
  ),
});
export type JupQuote = z.infer<typeof JupQuote>;
export const JupError = z.object({ error: z.string().optional(), errorCode: z.string().optional() });
/** Jupiter's "we looked and nobody trades it" answers: a real no-route, not a failure. */
export const JUP_NO_ROUTE_CODES = new Set([
  "NO_ROUTES_FOUND",
  "COULD_NOT_FIND_ANY_ROUTE",
  "TOKEN_NOT_TRADABLE",
  "ROUTE_NOT_FOUND",
]);
