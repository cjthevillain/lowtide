/**
 * TokenDetail: one row of a wallet snapshot, plus the exit-door curve (about 16 real sell quotes of growing size,
 * taken for this page and kept on the snapshot), the stat tiles and the "What we see" lines.
 *
 * The curve's first and last points ARE the row's cross-check probe and full-sale quotes, so the row and the curve
 * agree. Every point is valued at the CoinGecko price, like the row's "On screen".
 * The door measured on the curve is written back to the snapshot row, so the wallet report shows the same door.
 */
import {
  ATTRIBUTION,
  PoolActivity,
  type CurvePoint,
  type MinReceived,
  type Reason,
  type RouteStep,
  type SourceHealth,
  type Tile,
  type TokenDetail,
  type Unknown,
} from "@/contracts";
import { SELLS_IN_FULL_LINE, creatorIsHigh, poolIsNew, poolMoneyForSale, top10IsHigh } from "@/contracts/rules";
import { usdOf } from "./amounts";
import { bestPool, curvePlan, exitDoorOf, idlePool, probeRaw, type DoorSample } from "./classify";
import { EXAMPLE_LABEL } from "./example-basket";
import { errorReason, feeEstimatesOf, freshnessOf, holdingOf, iso, quoteOutUsd } from "./report";
import { poolFeeEstimate, saleFeesOf } from "./sale-fees";
import type { CgInfo, CgPoolMeta, CoinGecko } from "./sources/coingecko";
import type { Jupiter, QuoteResult, RouteLeg } from "./sources/jupiter";
import { WSOL_MINT } from "./sources/rpc";
import { USDC_MINT, type Row, type WalletSnapshot } from "./snapshot";
import { usdWords } from "@/lib/format";
import { ageWords, cleanLabel, pctRealWords, pctWords, poolAgeHours } from "./words";

/** Token-page quotes go ahead of wallet rows in the queue. */
export const TOKEN_PAGE_PRIORITY = 1e15;

type CurveQuote = { raw: bigint; pctOfBag: number; q: QuoteResult };
const curves = new WeakMap<Row, Promise<CurveQuote[]>>();
type PoolLookups = Awaited<ReturnType<CoinGecko["poolData"]>>;

/** Whether the curve for this row has been asked for already (the next visit costs no quotes). */
export function hasCurve(r: Row): boolean {
  return curves.has(r);
}

/** The curve's quotes for a row, taken once per snapshot row and shared by every visitor of the page. */
export function curveQuotes(jup: Jupiter, r: Row, deadline: number): Promise<CurveQuote[]> {
  let p = curves.get(r);
  if (!p) {
    const probe = r.smallRaw ?? probeRaw(r.amountRaw, r.facts.decimals, r.price.usd ?? 0);
    const plan = curvePlan(r.amountRaw, probe);
    p = Promise.all(
      plan.map(async (pt) => {
        const reuse = pt.raw === r.amountRaw ? r.full : pt.raw === r.smallRaw ? r.small : null;
        const q =
          reuse ??
          (await jup.quote(r.mint, r.outMint, pt.raw, { priority: TOKEN_PAGE_PRIORITY, deadline, tag: r.mint }));
        return { raw: pt.raw, pctOfBag: pt.pctOfBag, q };
      }),
    );
    curves.set(r, p);
  }
  return p;
}

/** The token page's line for the whole-bag sale, with the same whole % as the row's pill (rounded down). */
export const fullSaleWords = (pctReceived: number) =>
  `Selling the whole bag pays ${pctRealWords(pctReceived)} of the screen price.`;

export async function tokenDetailOf(
  snap: WalletSnapshot,
  r: Row,
  deps: { jup: Jupiter; cg: CoinGecko; now: () => number; sourceHealth: () => SourceHealth[] },
): Promise<TokenDetail> {
  const deadline = deps.now() + 25_000;
  let curve: TokenDetail["curve"];
  const curveTimes: number[] = [];
  // The pools of every quoted size's route, read in one call (the page's own pool comes from the same answer).
  let curvePools: Promise<PoolLookups> = Promise.resolve(new Map());
  const holdingNow = () => holdingOf(snap, r);

  if (r.plan === "quote" && r.done && r.full) {
    const price = r.price.usd ?? 0;
    const quotes = await curveQuotes(deps.jup, r, deadline);
    // Each quoted point's amount and route legs: its fees are priced once the route's pools are read.
    const feeInputs = new Map<CurvePoint, { raw: bigint; legs: RouteLeg[] }>();
    const keys = quotes.flatMap((c) => (c.q.kind === "route" ? c.q.legs.map((l) => l.ammKey) : []));
    if (keys.length) curvePools = deps.cg.poolData([...new Set(keys)], deadline);
    const points: CurvePoint[] = [];
    const samples: DoorSample[] = [];
    // A size whose quote failed or could not be priced: an error point on the curve and an error sample for the door.
    const failed = (
      c: (typeof quotes)[number],
      sizeUsd: number,
      at: string,
      errorReason: DoorSample["errorReason"],
    ) => {
      points.push({
        sizeRaw: c.raw.toString(),
        sizeUsd,
        pctOfBag: c.pctOfBag,
        outcome: "error",
        receivedUsd: null,
        pctReceived: null,
        at,
        minReceived: null,
        route: null,
      });
      samples.push({
        pctOfBag: c.pctOfBag,
        amountRaw: c.raw,
        screenUsd: sizeUsd,
        outcome: "error",
        keepsPct: null,
        at,
        errorReason,
      });
    };
    for (const c of quotes) {
      const sizeUsd = usdOf(c.raw, r.facts.decimals, price);
      if (points.length && !(sizeUsd > points.at(-1)!.sizeUsd)) continue;
      curveTimes.push(c.q.at);
      const at = iso(c.q.at);
      if (c.q.kind === "route") {
        const out = quoteOutUsd(snap, c.q);
        if (out === null) {
          failed(c, sizeUsd, at, "no_price");
        } else {
          const pct = sizeUsd > 0 ? (out / sizeUsd) * 100 : 0;
          const point: CurvePoint = {
            sizeRaw: c.raw.toString(),
            sizeUsd,
            pctOfBag: c.pctOfBag,
            outcome: "quoted",
            receivedUsd: out,
            pctReceived: pct,
            at,
            minReceived: minReceivedOf(snap, c.q),
            route: routeStepsOf(snap, c.q),
          };
          points.push(point);
          feeInputs.set(point, { raw: c.raw, legs: c.q.legs });
          samples.push({
            pctOfBag: c.pctOfBag,
            amountRaw: c.raw,
            screenUsd: sizeUsd,
            outcome: "quoted",
            keepsPct: pct,
            at,
          });
        }
      } else if (c.q.kind === "no_route") {
        points.push({
          sizeRaw: c.raw.toString(),
          sizeUsd,
          pctOfBag: c.pctOfBag,
          outcome: "no_route",
          receivedUsd: 0,
          pctReceived: 0,
          at,
          minReceived: null,
          route: null,
        });
        samples.push({
          pctOfBag: c.pctOfBag,
          amountRaw: c.raw,
          screenUsd: sizeUsd,
          outcome: "no_route",
          keepsPct: 0,
          at,
        });
      } else {
        failed(c, sizeUsd, at, errorReason(c.q.error));
      }
    }
    if (points.length >= 2) {
      const pools = await curvePools;
      for (const [point, { raw, legs }] of feeInputs) {
        // The same helper as the row's feesInQuote, so the whole-bag point and the row agree.
        const fees = saleFeesOf(raw, r.facts.decimals, price, r.transfer, poolFeesOf(snap, legs, pools, deps.now()));
        point.poolFeeUsd = fees.poolUsd;
        point.poolFeeLegs = fees.poolLegs;
        point.transferFeeUsd = fees.transferUsd;
        point.transferFeeCapRaw = fees.transferCapRaw?.toString() ?? null;
      }
      curve = {
        snapshotId: snap.id,
        source: "jupiter",
        line: 95,
        points: points.slice(0, 24),
        at: iso(Math.max(...curveTimes)),
      };
      if (r.full.kind !== "error") r.curveDoor = exitDoorOf(samples, true);
    } else
      curve = { value: null, reason: "not_applicable", note: "This balance is too small to sample at several sizes." };
  } else {
    curve = curveUnknown(r);
  }

  const holding = holdingNow();
  const [info, routePool] = await Promise.all([
    deps.cg.tokenInfo(r.mint, deadline),
    curvePools.then((known) => poolForPage(deps.cg, r, deadline, known)),
  ]);
  const now = deps.now();
  const liquidity =
    r.totalReserve && Number.isFinite(r.totalReserve.usd) && r.totalReserve.usd >= 0 ? r.totalReserve.usd : null;
  const tiles = tilesOf(
    info.ok ? info.value : null,
    info.ok ? null : errorReason(info.error),
    routePool,
    now,
    liquidity,
  );
  const reasons: Reason[] = [...holding.reasons];
  const say = (code: string, tone: Reason["tone"], text: string, source: Reason["source"], at: number) => {
    if (reasons.length < 10 && !reasons.some((x) => x.code === code))
      reasons.push({ code, tone, text, source, at: iso(at) });
  };
  if ("points" in curve) {
    const full = curve.points.at(-1)!;
    if (full.outcome === "quoted" && full.pctReceived !== null)
      say(
        "full_sale",
        full.pctReceived >= SELLS_IN_FULL_LINE ? "good" : "warn",
        fullSaleWords(full.pctReceived),
        "jupiter",
        Date.parse(full.at),
      );
    const door = r.curveDoor;
    if (door?.kind === "part_of_bag" && door.measured) {
      say(
        "exit_door",
        "neutral",
        `Up to ${usdWords(door.measured.usd)} sells while keeping ${SELLS_IN_FULL_LINE}% of the screen price.`,
        "jupiter",
        Date.parse(door.at),
      );
    }
  }
  // The same hours as the Pool age tile, so the line and the tile say the same age.
  const ageHours = poolAgeHours(routePool?.createdAt, now);
  if (routePool && ageHours !== null)
    say(
      "pool_age",
      poolIsNew(ageHours) ? "warn" : "neutral",
      `The pool opened ${ageWords(ageHours)}.`,
      "coingecko",
      routePool.at,
    );
  if (info.ok && info.value) {
    const i = info.value;
    if (i.top10Pct !== null)
      say(
        "top10",
        top10IsHigh(i.top10Pct) ? "warn" : "neutral",
        `The top 10 wallets hold ${pctWords(i.top10Pct)} of the supply.`,
        "coingecko",
        i.at,
      );
    if (i.creatorPct !== null && i.creatorPct > 0)
      say(
        "creator_share",
        creatorIsHigh(i.creatorPct) ? "warn" : "neutral",
        `The creator holds ${pctWords(i.creatorPct)} of the supply.`,
        "coingecko",
        i.at,
      );
  }
  if (r.facts.mintAuthority)
    say("mint_authority", "warn", "Someone can still mint more of this token.", "solana_rpc", r.factsAt);
  if (r.facts.freezeAuthority)
    say("freeze_authority", "warn", "The token issuer can freeze accounts that hold it.", "solana_rpc", r.factsAt);

  const cgTimes = [r.price.at, ...(info.ok && info.value ? [info.value.at] : []), ...(routePool ? [routePool.at] : [])];
  const jupTimes = [...curveTimes, ...(r.full ? [r.full.at] : [])];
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
    ai: null,
    poolActivity: poolActivityOf(r),
    fees: feeEstimatesOf(
      snap,
      holding.inTotals ? [holding] : [],
      r.plan === "quote" && !r.done,
      holding.quote.kind === "quoted" || holding.quote.kind === "no_route" ? holding.quote.at : iso(now),
    ),
    freshness: {
      coingecko: freshnessOf("coingecko", Math.max(...cgTimes), now),
      jupiter: freshnessOf("jupiter", jupTimes.length ? Math.max(...jupTimes) : null, now),
      solana_rpc: freshnessOf("solana_rpc", snap.example ? r.factsAt : snap.holdingsAt, now),
    },
    sourceHealth: deps.sourceHealth(),
    attribution: { ...ATTRIBUTION },
  };
}

/** Jupiter's minimum out for a quote (otherAmountThreshold), valued at the sale currency's CoinGecko price. */
export function minReceivedOf(snap: WalletSnapshot, q: Extract<QuoteResult, { kind: "route" }>): MinReceived | null {
  const c = snap.quoteCurrency.get(q.outMint);
  if (q.minOut === null || !c) return null;
  return {
    raw: q.minOut.toString(),
    mint: q.outMint,
    decimals: c.decimals,
    usd: usdOf(q.minOut, c.decimals, c.usd),
    slippageBps: q.slippageBps,
  };
}

/** The route of a quote, step by step, with the symbols the snapshot knows. */
export function routeStepsOf(snap: WalletSnapshot, q: Extract<QuoteResult, { kind: "route" }>): RouteStep[] | null {
  if (!q.legs.length) return null;
  // USDC and SOL, a token of this wallet, else the symbol CoinGecko's coin list gives the mint (USDT...); null if none.
  const symbolOf = (mint: string) =>
    mint === USDC_MINT
      ? "USDC"
      : mint === WSOL_MINT
        ? "SOL"
        : (snap.rowFor(mint)?.token.symbol ??
          cleanLabel(snap.coinIndex?.bySolanaMint.get(mint)?.symbol.toUpperCase(), 40));
  return q.legs.slice(0, 16).map((l) => ({
    venue: cleanLabel(l.label, 60) ?? "Unknown venue",
    pool: l.ammKey,
    inMint: l.inputMint,
    outMint: l.outputMint,
    inSymbol: symbolOf(l.inputMint),
    outSymbol: symbolOf(l.outputMint),
    inAmountRaw: l.inAmount.toString(),
    outAmountRaw: l.outAmount.toString(),
    percent: l.percent,
  }));
}

function curveUnknown(r: Row): Unknown {
  if (r.plan === "dust")
    return {
      value: null,
      reason: "not_requested",
      note: "Worth under one cent on screen, so we did not ask for quotes.",
    };
  if (r.plan === "frozen")
    return { value: null, reason: "not_applicable", note: "This account is frozen, so it cannot be sold." };
  if (r.plan === "unpriced")
    return { value: null, reason: "no_price", note: "There is no price to compare the quotes with." };
  return { value: null, reason: "pending", note: "Sell quotes are still coming in." };
}

/**
 * The pool fees of one quoted size's route, or null when a pool on it could not be read (then the fee is unknown,
 * not "none listed").
 */
function poolFeesOf(snap: WalletSnapshot, legs: RouteLeg[], pools: PoolLookups, now: number) {
  if (!legs.length || legs.some((l) => (pools.get(l.ammKey)?.kind ?? "error") === "error")) return null;
  return poolFeeEstimate(legs, pools, (m) => snap.priceOf(m), now);
}

/** The pool the full sale goes into first (its first route leg), else the biggest pool CoinGecko names for the token. */
async function poolForPage(cg: CoinGecko, r: Row, deadline: number, known: PoolLookups): Promise<CgPoolMeta | null> {
  const first = r.full?.kind === "route" ? r.full.legs[0]?.ammKey : null;
  if (first) {
    const got = known.get(first) ?? (await cg.poolData([first], deadline)).get(first);
    if (got?.kind === "ok") return got.value;
  }
  // The same pool the row's status line names ("The biggest pool holds…"): the top pools plus the pool list when read.
  const best = bestPool([...r.topPools, ...(r.poolList ?? [])]);
  return (best as CgPoolMeta | null) ?? null;
}

/**
 * The trades of the token's biggest pool (CoinGecko's top pool for it, already read with the wallet), when CoinGecko
 * sent every window and the token is the pool's base token (so the buys and sells are of this token). Anything else,
 * including numbers that do not add up, is null: the page then leaves the card out.
 */
export function poolActivityOf(r: Pick<Row, "mint" | "topPools">): TokenDetail["poolActivity"] {
  const pool = bestPool(r.topPools) as CgPoolMeta | null;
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
