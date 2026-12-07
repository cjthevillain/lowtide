/**
 * TokenInfo for "Check before you buy": who the token is (name, symbol, logo, program), its CoinGecko price, a short
 * pool summary, and the lookalike, transfer-fee and authority lines. No quotes here: the round trip is check.ts.
 * The engine gathers the inputs (engine.ts, tokenInfo); this file only shapes and words them.
 */
import {
  ATTRIBUTION,
  IDLE_NOBODY_BELOW_USD,
  SolanaAddress,
  idlePoolWords,
  TOKEN_INFO_POOLS_LISTED_MAX,
  TOKEN_INFO_TOP_POOLS,
  type PoolSummary,
  type Reason,
  type SourceHealth,
  type TokenInfo,
  type TokenRef,
  type Unknown,
} from "@/contracts";
import { idlePool } from "./classify";
import type { LookalikeHit } from "./lookalike";
import { lookalikeRefOf, lookalikeWords } from "./holding-reasons";
import { errorReason, freshnessOf, iso } from "./sourced";
import type { CgPoolMeta, CgPrice, CgToken, Lookup } from "./sources/coingecko";
import type { MintFacts } from "./sources/rpc";
import type { CallResult } from "./upstream";
import { poolIsNew, poolMoneyForSale } from "@/contracts/rules";
import { usdWords } from "@/contracts/format";
import { ageWords, cleanLabel, pctWords, poolAgeHours } from "./words";

export type TokenInfoInput = {
  token: TokenRef;
  facts: MintFacts;
  factsAt: number;
  price: Lookup<CgPrice> | undefined;
  data: Lookup<CgToken> | undefined;
  /** CoinGecko's pool list for the token (null: not listed), or the failed call. */
  pools: CallResult<CgPoolMeta[] | null>;
  lookalike: LookalikeHit | null;
  /** The transfer fee in force, or null when it could not be read. */
  transferBps: number | null;
};

const notListed: Unknown = { value: null, reason: "not_listed", source: "coingecko" };

function cgValue(v: number | null | undefined, at: number): TokenInfo["pools"]["totalReserveUsd"] {
  return v !== null && v !== undefined && Number.isFinite(v) && v >= 0
    ? { value: v, source: "coingecko", at: iso(at) }
    : notListed;
}

function poolOf(p: CgPoolMeta): PoolSummary {
  return {
    address: p.address,
    name: cleanLabel(p.name) ?? "Pool",
    dex: cleanLabel(p.dex, 40),
    reserveUsd: cgValue(p.reserveUsd, p.at),
    volume24hUsd: cgValue(p.volume24hUsd, p.at),
    createdAt: p.createdAt && Number.isFinite(Date.parse(p.createdAt)) ? new Date(p.createdAt).toISOString() : null,
    feePct: p.feePct,
    idle: idlePool(p),
  };
}

/** The most lines Check's token info carries (the contract's limit). */
const INFO_REASONS_MAX = 6;

/** The token's pools as Check shows them: the listed ones, valid and unique, biggest first. */
type PoolView = { pools: TokenInfo["pools"]; unique: CgPoolMeta[]; countFromList: number | null };

export function tokenInfoOf(inp: TokenInfoInput, sourceHealth: SourceHealth[], now: number): TokenInfo {
  const p = inp.price;
  const view = poolsOf(inp, now);
  const d = inp.data?.kind === "ok" ? inp.data.value : null;
  const cgTimes = [p?.kind === "ok" ? p.value.at : null, d?.at ?? null, inp.pools.ok ? inp.pools.at : null].filter(
    (x): x is number => x !== null,
  );
  return {
    kind: "token_info",
    schemaVersion: 1,
    at: iso(now),
    token: inp.token,
    price: priceOf(p),
    pools: view.pools,
    lookalikeOf: inp.lookalike ? lookalikeRefOf(inp.lookalike) : null,
    transferFeeBps:
      inp.transferBps !== null
        ? { value: inp.transferBps, source: "solana_rpc", at: iso(inp.factsAt) }
        : {
            value: null,
            reason: "source_error",
            source: "solana_rpc",
            note: "The transfer fee in force could not be read.",
          },
    reasons: infoLinesOf(inp, view, now),
    freshness: {
      coingecko: freshnessOf("coingecko", cgTimes.length ? Math.max(...cgTimes) : null, now),
      solana_rpc: freshnessOf("solana_rpc", inp.factsAt, now),
    },
    sourceHealth,
    attribution: { ...ATTRIBUTION },
  };
}

function priceOf(p: TokenInfoInput["price"]): TokenInfo["price"] {
  if (p?.kind === "ok" && p.value.priceUsd !== null)
    return {
      usd: { value: p.value.priceUsd, source: "coingecko", at: iso(p.value.at) },
      change24hPct:
        p.value.change24hPct !== null
          ? { value: p.value.change24hPct, source: "coingecko", at: iso(p.value.at) }
          : { value: null, reason: "no_price", source: "coingecko" },
    };
  const missing: Unknown =
    p?.kind === "error"
      ? { value: null, reason: errorReason(p.error.error), source: "coingecko" }
      : p?.kind === "ok"
        ? { value: null, reason: "no_price", source: "coingecko", at: iso(p.value.at) }
        : { value: null, reason: "not_listed", source: "coingecko", ...(p ? { at: iso(p.at) } : {}) };
  return { usd: missing, change24hPct: missing };
}

/** CoinGecko's pool list for the token; when it could not be read, the one top pool from the token data. */
function poolsOf(inp: TokenInfoInput, now: number): PoolView {
  const d = inp.data?.kind === "ok" ? inp.data.value : null;
  const list = inp.pools.ok ? inp.pools.value : null;
  const listed = list ?? d?.topPools ?? [];
  const seen = new Set<string>();
  const unique = listed.filter(
    (x) => SolanaAddress.safeParse(x.address).success && !seen.has(x.address) && seen.add(x.address),
  );
  unique.sort((a, b) => (b.reserveUsd ?? -1) - (a.reserveUsd ?? -1));
  const countFromList = inp.pools.ok && list !== null ? Math.min(list.length, TOKEN_INFO_POOLS_LISTED_MAX) : null;
  const dataMissing = (): Unknown =>
    inp.data?.kind === "error"
      ? { value: null, reason: errorReason(inp.data.error.error), source: "coingecko" }
      : notListed;
  const pools: TokenInfo["pools"] = {
    count:
      countFromList !== null
        ? { value: countFromList, source: "coingecko", at: iso(inp.pools.ok ? inp.pools.at : now) }
        : inp.pools.ok
          ? notListed
          : {
              value: null,
              reason: errorReason(inp.pools.error),
              source: "coingecko",
              note: "The pool list could not be read just now.",
            },
    countCapped: countFromList === TOKEN_INFO_POOLS_LISTED_MAX,
    totalReserveUsd: d ? cgValue(d.totalReserveUsd, d.at) : dataMissing(),
    volume24hUsd: d ? cgValue(d.volume24hUsd, d.at) : dataMissing(),
    top: unique.slice(0, TOKEN_INFO_TOP_POOLS).map(poolOf),
  };
  return { pools, unique, countFromList };
}

/** What we see: lookalike, price, pools (none, idle, age), transfer fee and authorities. A code appears once. */
function infoLinesOf(inp: TokenInfoInput, view: PoolView, now: number): Reason[] {
  const reasons: Reason[] = [];
  const say = (code: string, tone: Reason["tone"], text: string, source: Reason["source"], at: number) => {
    if (reasons.length < INFO_REASONS_MAX && !reasons.some((x) => x.code === code))
      reasons.push({ code, tone, text, source, at: iso(at) });
  };
  const p = inp.price;
  const d = inp.data?.kind === "ok" ? inp.data.value : null;
  const cgAt = d?.at ?? (p?.kind === "ok" ? p.value.at : p?.kind === "not_listed" ? p.at : now);
  if (inp.lookalike) say("lookalike", "bad", lookalikeWords(inp.lookalike), "coingecko", cgAt);
  if (p?.kind === "not_listed")
    say("not_listed", "neutral", "CoinGecko has no price for this token.", "coingecko", p.at);
  else if (p?.kind === "ok" && p.value.priceUsd === null) {
    const text = "CoinGecko lists this token but has no price for it right now.";
    say("no_price", "neutral", text, "coingecko", p.value.at);
  }
  if (view.countFromList === 0)
    say("no_pools", "bad", "CoinGecko lists no pool for this token.", "coingecko", inp.pools.ok ? inp.pools.at : now);
  const biggest = view.unique[0];
  // A largest pool that claims money but did not trade: what a sale could reach in it, never more than the token's
  // liquidity (the Liquidity figure above, and the wallet's own line), and what traded there.
  if (biggest && idlePool(biggest)) {
    const pool = poolMoneyForSale(biggest.reserveUsd, d?.totalReserveUsd ?? null);
    const vol = biggest.volume24hUsd;
    const traded = vol !== null && vol >= IDLE_NOBODY_BELOW_USD ? usdWords(vol) : null;
    if (pool !== null)
      say("pool_idle", "warn", idlePoolWords("largest", usdWords(pool), traded), "coingecko", biggest.at);
  }
  const hours = poolAgeHours(biggest?.createdAt, now);
  if (biggest && hours !== null) {
    const text = `The largest pool opened ${ageWords(hours)}.`;
    say("pool_age", poolIsNew(hours) ? "warn" : "neutral", text, "coingecko", biggest.at);
  }
  if (inp.transferBps && inp.transferBps > 0) {
    const text = `This token charges a ${pctWords(inp.transferBps / 100)} fee on every transfer, so it is paid on the way in and again on the way out.`;
    say("transfer_fee", "warn", text, "solana_rpc", inp.factsAt);
  }
  if (inp.facts.mintAuthority)
    say("mint_authority", "warn", "Someone can still mint more of this token.", "solana_rpc", inp.factsAt);
  if (inp.facts.freezeAuthority)
    say("freeze_authority", "warn", "The token issuer can freeze accounts that hold it.", "solana_rpc", inp.factsAt);
  return reasons;
}
