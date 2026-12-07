/**
 * TokenDetail: one row of a wallet snapshot, plus the exit-door curve (token-curve.ts), the stat tiles and the
 * "What we see" lines. Built in phases: the curve, then the token's info and the page's pool, then the tiles and
 * lines from them, then the payload.
 */
import {
  ATTRIBUTION,
  PoolActivity,
  type Holding,
  type Reason,
  type SourceHealth,
  type Tile,
  type TokenDetail,
  type Unknown,
} from "@/contracts";
import {
  PRICE_PATH_MIN_CANDLES,
  SELLS_IN_FULL_LINE,
  creatorIsHigh,
  poolIsNew,
  poolMoneyForSale,
  top10IsHigh,
} from "@/contracts/rules";
import { bestPool, idlePool, liquidityOf } from "./classify";
import { EXAMPLE_LABEL } from "./example-basket";
import { holdingOf } from "./holding";
import { feeEstimatesOf } from "./report-totals";
import type { Row } from "./rows";
import type { WalletSnapshot } from "./snapshot";
import { errorReason, freshnessOf, iso } from "./sourced";
import { pricePathOf } from "./price-path";
import type { CgCandles, CgInfo, CgPoolMeta, CoinGecko } from "./sources/coingecko";
import type { Jupiter } from "./sources/jupiter";
import { curveOf, type PoolLookups } from "./token-curve";
import { usdWords } from "@/contracts/format";
import { FREEZE_LINE, MINT_LINE, creatorWords, top10Words } from "./token-checks";
import { ageWords, cleanLabel, pctRealWords, poolAgeHours } from "./words";

/** The most lines the token page carries (the contract's limit). */
const PAGE_REASONS_MAX = 10;

type PageDeps = { jup: Jupiter; cg: CoinGecko; now: () => number; sourceHealth: () => SourceHealth[] };

/** The token page's line for the whole-bag sale, with the same whole % as the row's pill (rounded down). */
export const fullSaleWords = (pctReceived: number) =>
  `Selling the whole bag pays ${pctRealWords(pctReceived)} of the screen price.`;

export async function tokenDetailOf(snap: WalletSnapshot, r: Row, deps: PageDeps): Promise<TokenDetail> {
  const deadline = deps.now() + 25_000;
  const { curve, times, pools } = await curveOf(snap, r, deps, deadline);
  // After the curve: its door is written back to the row, and the holding shows it.
  const holding = holdingOf(snap, r);
  const activity = poolActivityOf(r) ?? null;
  const [info, routePool, candles] = await Promise.all([
    deps.cg.tokenInfo(r.mint, deadline),
    pools.then((known) => poolForPage(deps.cg, r, deadline, known)),
    candlesFor(deps.cg, activity, deadline),
  ]);
  const now = deps.now();
  const infoValue = info.ok ? info.value : null;
  const tiles = tilesOf(
    infoValue,
    info.ok ? null : errorReason(info.error),
    routePool,
    now,
    liquidityOf(r)?.usd ?? null,
  );
  const reasons = pageLinesOf(holding.reasons, curve, r, routePool, infoValue, now);
  const pricePath = activity ? pricePathOf(candles, holding, now) : null;
  const cgTimes = [
    r.price.at,
    ...(infoValue ? [infoValue.at] : []),
    ...(routePool ? [routePool.at] : []),
    ...(pricePath ? [Date.parse(pricePath.at)] : []),
  ];
  const jupTimes = [...times, ...(r.full ? [r.full.at] : [])];
  return {
    kind: "token_detail",
    schemaVersion: 1,
    snapshotId: snap.id,
    snapshotAt: iso(snap.holdingsAt || snap.createdAt),
    address: snap.address as TokenDetail["address"],
    example: snap.example ? { label: EXAMPLE_LABEL, recordedAt: null } : null,
    token: holding.token,
    holding,
    price: { usd: holding.priceUsd, change24hPct: holding.change24hPct },
    curve,
    tiles,
    reasons,
    poolActivity: activity && { ...activity, pricePath },
    fees: pageFeesOf(snap, r, holding, now),
    freshness: {
      coingecko: freshnessOf("coingecko", Math.max(...cgTimes), now),
      jupiter: freshnessOf("jupiter", jupTimes.length ? Math.max(...jupTimes) : null, now),
      solana_rpc: freshnessOf("solana_rpc", snap.example ? r.factsAt : snap.holdingsAt, now),
    },
    sourceHealth: deps.sourceHealth(),
    attribution: { ...ATTRIBUTION },
  };
}

function pageFeesOf(snap: WalletSnapshot, r: Row, holding: Holding, now: number): TokenDetail["fees"] {
  const at = holding.quote.kind === "quoted" || holding.quote.kind === "no_route" ? holding.quote.at : iso(now);
  return feeEstimatesOf(snap, holding.inTotals ? [holding] : [], r.plan === "quote" && !r.done, at);
}

/**
 * The page's lines: the row's own, then the whole-bag sale and the door from the curve, the pool's age, the holder
 * shares and the token's authorities. A code appears once; at most PAGE_REASONS_MAX lines.
 */
function pageLinesOf(
  rowLines: Reason[],
  curve: TokenDetail["curve"],
  r: Row,
  pool: CgPoolMeta | null,
  info: CgInfo | null,
  now: number,
): Reason[] {
  const reasons: Reason[] = [...rowLines];
  const say = (code: string, tone: Reason["tone"], text: string, source: Reason["source"], at: number) => {
    if (reasons.length < PAGE_REASONS_MAX && !reasons.some((x) => x.code === code))
      reasons.push({ code, tone, text, source, at: iso(at) });
  };
  const full = "points" in curve ? curve.points.at(-1) : undefined;
  if (full?.outcome === "quoted" && full.pctReceived !== null) {
    const tone = full.pctReceived >= SELLS_IN_FULL_LINE ? "good" : "warn";
    say("full_sale", tone, fullSaleWords(full.pctReceived), "jupiter", Date.parse(full.at));
  }
  const door = r.curveDoor;
  if ("points" in curve && door?.kind === "part_of_bag" && door.measured) {
    const text = `Up to ${usdWords(door.measured.usd)} sells while keeping ${SELLS_IN_FULL_LINE}% of the screen price.`;
    say("exit_door", "neutral", text, "jupiter", Date.parse(door.at));
  }
  // The same hours as the Pool age tile, so the line and the tile say the same age.
  const ageHours = poolAgeHours(pool?.createdAt, now);
  if (pool && ageHours !== null)
    say(
      "pool_age",
      poolIsNew(ageHours) ? "warn" : "neutral",
      `The pool opened ${ageWords(ageHours)}.`,
      "coingecko",
      pool.at,
    );
  if (info && info.top10Pct !== null) {
    const text = top10Words(info.top10Pct);
    say("top10", top10IsHigh(info.top10Pct) ? "warn" : "neutral", text, "coingecko", info.at);
  }
  if (info && info.creatorPct !== null && info.creatorPct > 0) {
    const text = creatorWords(info.creatorPct);
    say("creator_share", creatorIsHigh(info.creatorPct) ? "warn" : "neutral", text, "coingecko", info.at);
  }
  if (r.facts.mintAuthority) say("mint_authority", "warn", MINT_LINE, "solana_rpc", r.factsAt);
  if (r.facts.freezeAuthority) say("freeze_authority", "warn", FREEZE_LINE, "solana_rpc", r.factsAt);
  return reasons;
}

/**
 * The page pool's candles for its price path: one CoinGecko call, asked only when the pool made at least
 * PRICE_PATH_MIN_CANDLES trades in 24 hours (with fewer, there cannot be that many candles). A failed call is no path.
 */
async function candlesFor(cg: CoinGecko, activity: PoolActivity | null, deadline: number): Promise<CgCandles | null> {
  const day = activity?.trades.h24;
  if (!activity || !day || day.buys + day.sells < PRICE_PATH_MIN_CANDLES) return null;
  const r = await cg.poolCandles(activity.pool.address, deadline);
  return r.ok ? r.value : null;
}

/** The pool the full sale goes into first (its first route leg), else the biggest pool CoinGecko names for the token. */
async function poolForPage(cg: CoinGecko, r: Row, deadline: number, known: PoolLookups): Promise<CgPoolMeta | null> {
  const first = r.full?.kind === "route" ? r.full.legs[0]?.ammKey : null;
  if (first) {
    const got = known.get(first) ?? (await cg.poolData([first], deadline)).get(first);
    if (got?.kind === "ok") return got.value;
  }
  // The same pool the row's status line names ("The biggest pool holds…"): the top pools plus the pool list when read.
  return bestPool([...r.topPools, ...(r.poolList ?? [])]);
}

/**
 * The trades of the token's biggest pool (CoinGecko's top pool for it, already read with the wallet), when CoinGecko
 * sent every window and the token is the pool's base token (so the buys and sells are of this token). Anything else,
 * including numbers that do not add up, is null: the page then leaves the card out.
 */
export function poolActivityOf(r: Pick<Row, "mint" | "topPools">): TokenDetail["poolActivity"] {
  const pool = bestPool(r.topPools);
  if (!pool?.activity || pool.baseMint !== r.mint) return null;
  const name = cleanLabel(pool.name);
  if (!name) return null;
  const pc = pool.activity.priceChangePct;
  const parsed = PoolActivity.safeParse({
    pool: { address: pool.address, name, dex: cleanLabel(pool.dex, 40) },
    source: "coingecko",
    at: iso(pool.at),
    trades: pool.activity.trades,
    priceChangePct: { m5: pc.m5, h1: pc.h1, h6: pc.h6 },
  });
  return parsed.success ? parsed.data : null;
}

/**
 * The six tiles. A pool that claims money but did not trade (idlePool) shows what a sale could reach in it instead of
 * its paper reserve: never more than the token's liquidity, the same figure as the wallet's line and Check.
 */
function tilesOf(
  info: CgInfo | null,
  infoError: Unknown["reason"] | null,
  pool: CgPoolMeta | null,
  now: number,
  liquidityUsd: number | null,
): Tile[] {
  const cg = (
    value: number | null,
    at: number | undefined,
    missing: Unknown["reason"] = "not_listed",
  ): Tile["value"] =>
    value !== null && at !== undefined && Number.isFinite(value)
      ? { value, source: "coingecko", at: iso(at) }
      : { value: null, reason: infoError ?? missing, source: "coingecko" };
  const poolValue = (v: number | null): Tile["value"] =>
    pool && v !== null
      ? { value: v, source: "coingecko", at: iso(pool.at) }
      : { value: null, reason: "not_listed", source: "coingecko" };
  const ageHours = poolAgeHours(pool?.createdAt, now);
  const idle = idlePool(pool);
  const poolSize: Tile = idle
    ? {
        id: "pool_size",
        label: "Pool size",
        value: poolValue(poolMoneyForSale(pool!.reserveUsd, liquidityUsd)),
        unit: "usd",
        idle: true,
      }
    : { id: "pool_size", label: "Pool size", value: poolValue(pool?.reserveUsd ?? null), unit: "usd" };
  return [
    poolSize,
    { id: "volume_24h", label: "24h volume", value: poolValue(pool?.volume24hUsd ?? null), unit: "usd" },
    { id: "pool_age", label: "Pool age", value: poolValue(ageHours), unit: "hours" },
    { id: "holders", label: "Holders", value: cg(info?.holders ?? null, info?.at), unit: "count" },
    { id: "top10_holders", label: "Top 10 holders", value: cg(info?.top10Pct ?? null, info?.at), unit: "pct" },
    { id: "creator_share", label: "Creator share", value: cg(info?.creatorPct ?? null, info?.at), unit: "pct" },
  ];
}
