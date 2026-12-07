/**
 * A snapshot's rows from what it read: one row per held mint that CoinGecko prices (or whose name makes it a
 * lookalike), with its plan (quote, dust, frozen or unpriced) and the cross-check probe's size. Mints with no facts,
 * no name, or no price and no lookalike are only counted.
 */
import type { ExitDoor, TokenRef } from "@/contracts/client";
import { USDC_MINT, WSOL_MINT } from "@/contracts/constants";
import { usdOf } from "./amounts";
import type { Balance, Holdings } from "./balances";
import { isDust, probeRaw } from "./classify";
import { findLookalike, type LookalikeHit } from "./lookalike";
import type { PoolFeeEstimate } from "./sale-fees";
import type { CgPoolMeta, CgPrice, CgToken, CoinIndex, Lookup } from "./sources/coingecko";
import type { QuoteResult } from "./sources/jupiter";
import { transferInForce, type MintFacts } from "./sources/rpc";
import type { CallResult } from "./upstream";
import { cleanLabel } from "./words";

export type Plan = "quote" | "dust" | "frozen" | "unpriced";

export type Row = {
  mint: string;
  token: TokenRef;
  facts: MintFacts;
  amountRaw: bigint;
  amountSource: "solana_rpc" | "example";
  amountAt: number;
  frozen: boolean;
  /** Part of the balance in frozen accounts when other accounts of the same mint are not frozen (not counted). */
  frozenPartRaw: bigint;
  /** Token-2022 transfer fee in force; null when the epoch could not be read. */
  transfer: { bps: number; maxFee: bigint } | null;
  factsAt: number;
  price: { usd: number | null; change24hPct: number | null; at: number; status: "ok" | "not_listed" | "error" };
  topPools: CgPoolMeta[];
  /** CoinGecko's total reserve across the token's pools (tokens/multi total_reserve_in_usd); null when unknown. */
  totalReserve: { usd: number; at: number } | null;
  /**
   * The token's pool list (tokens/{mint}/pools, first page), read only for a row whose full sale found no route while
   * its one named top pool looks empty: the Dead rule then looks at every listed pool, not only that one.
   */
  poolList: CgPoolMeta[] | null;
  lookalike: LookalikeHit | null;
  onScreenCg: number | null;
  plan: Plan;
  outMint: string;
  /** The cross-check probe's size when it is a sale of its own; null when the full sale is the probe (small bags). */
  smallRaw: bigint | null;
  full: QuoteResult | null;
  small: QuoteResult | null;
  poolFees: PoolFeeEstimate | null;
  done: boolean;
  /** Set by the token page once its curve is measured: the door from about 16 sizes. */
  curveDoor: ExitDoor | null;
};

/** Everything read for the rows in step 2 of a snapshot. */
export type RowSources = {
  facts: ReadonlyMap<string, MintFacts | null>;
  factsAt: number;
  prices: Map<string, Lookup<CgPrice>>;
  tokens: Map<string, Lookup<CgToken>>;
  coinIndex: CoinIndex | null;
  epoch: CallResult<number>;
};

/** How the snapshot read its amounts, and the things its rows share. */
export type RowSetting = {
  example: boolean;
  holdingsAt: number;
  probes: boolean;
  now: () => number;
};

/** The rows, biggest on-screen value first, and how many held mints could not be shown. */
export function rowsOf(
  holdings: Holdings,
  read: RowSources,
  setting: RowSetting,
): { rows: Row[]; unpricedAccounts: number } {
  const rows: Row[] = [];
  let unpricedAccounts = 0;
  for (const [mint, balance] of holdings.balances) {
    const row = rowOf(mint, balance, holdings.nativeRaw, read, setting);
    if (row) rows.push(row);
    else unpricedAccounts++;
  }
  rows.sort((a, b) => (b.onScreenCg ?? -1) - (a.onScreenCg ?? -1));
  return { rows, unpricedAccounts };
}

/** The SOL row is mostly native SOL: it reads Solana, not CoinGecko's "Wrapped SOL" (kept when wrapped SOL is most of it). */
function labelsOf(
  mint: string,
  balance: Balance,
  nativeRaw: bigint,
  f: MintFacts,
  meta: CgToken | null,
): { symbol: string | null; name: string | null } {
  const native = mint === WSOL_MINT && nativeRaw > 0n && nativeRaw * 2n >= balance.raw;
  if (native) return { symbol: "SOL", name: "Solana" };
  const symbol = cleanLabel(meta?.symbol ?? f.metadata?.symbol, 40) ?? cleanLabel(meta?.name ?? f.metadata?.name, 40);
  return { symbol, name: cleanLabel(meta?.name ?? f.metadata?.name) ?? symbol };
}

function rowOf(mint: string, balance: Balance, nativeRaw: bigint, read: RowSources, setting: RowSetting): Row | null {
  const f = read.facts.get(mint) ?? null;
  if (!f) return null;
  const t = read.tokens.get(mint);
  const meta = t?.kind === "ok" ? t.value : null;
  const { symbol, name } = labelsOf(mint, balance, nativeRaw, f, meta);
  const p = read.prices.get(mint);
  const priceUsd = p?.kind === "ok" ? p.value.priceUsd : null;
  const lookalike = read.coinIndex ? findLookalike(read.coinIndex, mint, symbol, name) : null;
  if (!symbol || !name || (priceUsd === null && !lookalike)) return null;
  const frozen = balance.raw === 0n && balance.frozenRaw > 0n;
  const amountRaw = frozen ? balance.frozenRaw : balance.raw;
  const onScreenCg = priceUsd !== null ? usdOf(amountRaw, f.decimals, priceUsd) : null;
  const plan: Plan = frozen
    ? "frozen"
    : priceUsd === null || onScreenCg === null
      ? "unpriced"
      : isDust(onScreenCg)
        ? "dust"
        : "quote";
  const small =
    plan === "quote" && setting.probes && priceUsd !== null ? probeRaw(amountRaw, f.decimals, priceUsd) : null;
  return {
    mint,
    token: { mint, symbol, name, logoUrl: meta?.logoUrl ?? null, tokenProgram: f.program },
    facts: f,
    amountRaw,
    amountSource: setting.example ? "example" : "solana_rpc",
    amountAt: setting.holdingsAt,
    frozen,
    frozenPartRaw: frozen ? 0n : balance.frozenRaw,
    transfer: transferInForce(f, read.epoch),
    factsAt: read.factsAt,
    price: {
      usd: priceUsd,
      change24hPct: p?.kind === "ok" ? p.value.change24hPct : null,
      at: p?.kind === "ok" ? p.value.at : p?.kind === "not_listed" ? p.at : setting.now(),
      status: p?.kind === "ok" ? "ok" : p?.kind === "not_listed" ? "not_listed" : "error",
    },
    topPools: meta?.topPools ?? [],
    totalReserve: meta && meta.totalReserveUsd !== null ? { usd: meta.totalReserveUsd, at: meta.at } : null,
    poolList: null,
    lookalike,
    onScreenCg,
    plan,
    outMint: mint === USDC_MINT ? WSOL_MINT : USDC_MINT,
    smallRaw: small !== null && small < amountRaw ? small : null,
    full: null,
    small: null,
    poolFees: null,
    done: plan !== "quote",
    curveDoor: null,
  };
}
