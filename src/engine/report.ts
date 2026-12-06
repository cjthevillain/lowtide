/**
 * Turns a snapshot into the WalletReport contract: one row per token, the totals, the gap breakdown, fees, freshness
 * and source health. Called for the first answer and for every poll; the snapshot decides the numbers, this file
 * only words and sums them. The result is parsed against the contract before it is served (see engine.ts).
 */
import {
  ATTRIBUTION,
  CLEANUP_ACCOUNTS_MAX,
  FRESHNESS_TTL_SEC,
  PRICE_LAG_NOTE,
  StatusPill,
  pctRealOf,
  sumKnown,
  type CrossCheck,
  type ExternalSource,
  type FeeEstimates,
  type Freshness,
  type Holding,
  type QuoteOutcome,
  type Reason,
  type SourceErrorCode,
  type SharePayload,
  type SourceHealth,
  type Unknown,
  type UnknownReason,
  type Usd,
  type WalletReport,
} from "@/contracts";
import {
  CROSS_CHECK_MIN_BAG_USD,
  DEAD_VOLUME_24H_USD,
  DUST_LINE_USD,
  poolMoneyForSale,
  sharePctOf,
} from "@/contracts/rules";
import { usdOf } from "./amounts";
import {
  bestPool,
  compareUnitPrices,
  exitDoorOf,
  idlePool,
  noRouteStatus,
  pctOfBag,
  routedStatus,
  unitPriceOf,
  type DoorSample,
} from "./classify";
import { EXAMPLE_LABEL } from "./example-basket";
import type { LookalikeHit } from "./lookalike";
import { saleFeesOf } from "./sale-fees";
import { noRouteReasonOf, type QuoteResult } from "./sources/jupiter";
import { WSOL_MINT } from "./sources/rpc";
import type { Row, WalletSnapshot } from "./snapshot";
import { usdWords } from "@/lib/format";
import { cleanLabel, higherWords, moreWords, pctWords, saleSizeWords } from "./words";

export const iso = (ms: number) => new Date(ms).toISOString();
type Src = "coingecko" | "jupiter" | "solana_rpc" | "example";

export function errorReason(e: SourceErrorCode): UnknownReason {
  return e === "rate_limited" ? "rate_limited" : e === "timeout" ? "timeout" : "source_error";
}

export function freshnessOf(source: ExternalSource, fetchedAt: number | null, now: number): Freshness {
  const ttl = FRESHNESS_TTL_SEC[source];
  if (fetchedAt === null) return { source, fetchedAt: null, targetTtlSec: ttl, state: "unknown" };
  const age = (now - fetchedAt) / 1000;
  return {
    source,
    fetchedAt: iso(fetchedAt),
    targetTtlSec: ttl,
    state: age <= ttl ? "live" : age <= ttl * 5 ? "recent" : "stale",
  };
}

/** USD value of a quote's output (USDC or wSOL) at the CoinGecko price of that currency; null when not priced. */
export function quoteOutUsd(
  snap: Pick<WalletSnapshot, "quoteCurrency">,
  q: Extract<QuoteResult, { kind: "route" }>,
): number | null {
  const c = snap.quoteCurrency.get(q.outMint);
  return c ? usdOf(q.outAmount, c.decimals, c.usd) : null;
}

/**
 * "All the money in this token's pools", for the line that says a screen value is bigger than it. CoinGecko has two
 * measures: the token's `total_reserve_in_usd` counts only this token's side of its pools, while a pool's
 * `reserve_in_usd` counts both of its tokens. So the token total can read below a single pool (Ted Crypto: $0.00000037
 * against a $0.0000008 pool), and the line would contradict "The biggest pool holds …". This takes the larger of the
 * token total and the sum of the pools CoinGecko names for the token (top pools and the pool list when read, each pool
 * once): both are CoinGecko's own numbers, and the result is never below the biggest of those pools. Null when neither
 * is known. (The Watch alerts keep comparing the token total with itself, unchanged.)
 */
export function poolMoneyOf(
  r: Pick<Row, "totalReserve" | "topPools" | "poolList">,
): { usd: number; at: number } | null {
  const seen = new Set<string>();
  let sum = 0;
  let at = 0;
  let counted = 0;
  for (const p of [...r.topPools, ...(r.poolList ?? [])]) {
    if (seen.has(p.address)) continue;
    seen.add(p.address);
    if (p.reserveUsd === null || !Number.isFinite(p.reserveUsd) || p.reserveUsd < 0) continue;
    sum += p.reserveUsd;
    at = Math.max(at, p.at);
    counted++;
  }
  const total =
    r.totalReserve && Number.isFinite(r.totalReserve.usd) && r.totalReserve.usd >= 0 ? r.totalReserve : null;
  if (!counted) return total;
  return total && total.usd >= sum ? total : { usd: sum, at };
}

/** One row of the report, as the contract wants it, from the snapshot's current state. */
export function holdingOf(snap: WalletSnapshot, r: Row): Holding {
  const amountSrc: Src = r.amountSource;
  const reasons: Reason[] = [];
  const say = (code: string, tone: Reason["tone"], text: string, source: Reason["source"], at: number) =>
    reasons.length < 8 && reasons.push({ code, tone, text, source, at: iso(at) });
  const cgPrice = r.price.usd;
  const priceUnknown: Unknown = {
    value: null,
    reason: r.price.status === "not_listed" ? "not_listed" : "no_price",
    source: "coingecko",
    at: iso(r.price.at),
  };
  const change: Holding["change24hPct"] =
    r.price.change24hPct !== null
      ? { value: r.price.change24hPct, source: "coingecko", at: iso(r.price.at) }
      : { ...priceUnknown, reason: r.price.status === "not_listed" ? "not_listed" : "no_price" };
  const transferFeeBps: Holding["transferFeeBps"] =
    r.transfer !== null
      ? { value: r.transfer.bps, source: "solana_rpc", at: iso(r.factsAt) }
      : {
          value: null,
          reason: "source_error",
          source: "solana_rpc",
          note: "The transfer fee in force could not be read.",
        };
  const lookalikeOf = r.lookalike ? lookalikeRefOf(r.lookalike) : null;
  if (r.lookalike) say("lookalike", "bad", lookalikeWords(r.lookalike), "coingecko", r.price.at);
  // A screen value no sale could ever reach: more than every pool of the token holds (it stays "On screen").
  const poolMoney = poolMoneyOf(r);
  if (r.onScreenCg !== null && r.onScreenCg >= DUST_LINE_USD && poolMoney && r.onScreenCg > poolMoney.usd) {
    say(
      "screen_above_pools",
      "warn",
      `Your screen value is bigger than all the money in this token's pools (${usdWords(poolMoney.usd)}).`,
      "coingecko",
      poolMoney.at,
    );
  }
  if (r.transfer && r.transfer.bps > 0) {
    say(
      "transfer_fee",
      "warn",
      `This token charges a ${pctWords(r.transfer.bps / 100)} fee on every transfer. Sell quotes already include it.`,
      "solana_rpc",
      r.factsAt,
    );
  }
  if (r.frozenPartRaw > 0n)
    say(
      "frozen_part",
      "neutral",
      "Part of this balance sits in a frozen account and is not counted.",
      "solana_rpc",
      r.amountAt,
    );

  // The biggest pool CoinGecko names for the token (its top pool, plus its pool list when that was read).
  const biggest = bestPool([...r.topPools, ...(r.poolList ?? [])]) as (typeof r.topPools)[number] | null;
  // The token's liquidity (CoinGecko's total for the token): the same number Check shows.
  const liquidity =
    r.totalReserve && Number.isFinite(r.totalReserve.usd) && r.totalReserve.usd >= 0 ? r.totalReserve : null;
  const base = {
    snapshotId: snap.id,
    token: r.token,
    amount: { raw: r.amountRaw.toString(), decimals: r.facts.decimals, source: r.amountSource, at: iso(r.amountAt) },
    change24hPct: change,
    transferFeeBps,
    frozen: r.frozen,
    reasons,
    ...(biggest && biggest.reserveUsd !== null && Number.isFinite(biggest.reserveUsd) && biggest.reserveUsd >= 0
      ? { biggestPoolReserveUsd: { value: biggest.reserveUsd, source: "coingecko" as const, at: iso(biggest.at) } }
      : {}),
    ...(liquidity
      ? { liquidityUsd: { value: liquidity.usd, source: "coingecko" as const, at: iso(liquidity.at) } }
      : {}),
    ...(biggest ? { biggestPoolIdle: idlePool(biggest) } : {}),
    ...(biggest && biggest.volume24hUsd !== null && Number.isFinite(biggest.volume24hUsd) && biggest.volume24hUsd >= 0
      ? { biggestPoolVolume24hUsd: { value: biggest.volume24hUsd, source: "coingecko" as const, at: iso(biggest.at) } }
      : {}),
  };
  const screenAtCg = (): Pick<Holding, "priceUsd" | "onScreenUsd"> =>
    cgPrice === null
      ? { priceUsd: priceUnknown, onScreenUsd: priceUnknown }
      : {
          priceUsd: { value: cgPrice, source: "coingecko", at: iso(r.price.at) },
          onScreenUsd: { value: r.onScreenCg!, source: "lowtide", from: [amountSrc, "coingecko"], at: iso(r.price.at) },
        };

  // Rows without a quote: not quoted on purpose, or still on their way.
  if (r.plan !== "quote" || !r.done) {
    const pending = r.plan === "quote";
    const reason: UnknownReason = pending ? "pending" : "not_requested";
    const notQuoted = pending ? "pending" : r.plan === "frozen" ? "frozen" : r.plan === "dust" ? "dust" : "no_price";
    if (r.plan === "frozen")
      say(
        "frozen",
        "neutral",
        "This account is frozen by the token issuer, so it cannot be sold.",
        "solana_rpc",
        r.amountAt,
      );
    if (r.plan === "dust")
      say(
        "dust",
        "neutral",
        `Worth under ${usdWords(DUST_LINE_USD)} on screen, so we did not ask for a quote.`,
        "coingecko",
        r.price.at,
      );
    if (r.plan === "unpriced")
      say("not_listed", "neutral", "CoinGecko has no price for this token.", "coingecko", r.price.at);
    return {
      ...base,
      ...screenAtCg(),
      sellNowUsd: { value: null, reason, source: "jupiter" },
      pctReal: { value: null, reason },
      quote: { kind: "not_quoted", reason: notQuoted },
      crossCheck: { kind: "not_checked", reason },
      screenAboveSmallSale: false,
      status: r.lookalike ? "lookalike" : pending ? "checking" : "not_checked",
      exitDoor: { kind: "unknown", reason },
      lookalikeOf,
      feesInQuote: null,
      inTotals: false,
      notInTotalsReason: r.plan === "frozen" ? "frozen" : r.plan === "unpriced" ? "no_price" : "not_quoted",
    };
  }

  // Quoted rows. On screen is the CoinGecko price x the amount, always; the cross-check only flags (rules.ts).
  const cg = cgPrice!;
  const small = r.small;
  const crossCheck = crossCheckOf(snap, r, cg);
  const onScreen = r.onScreenCg!;
  const { priceUsd, onScreenUsd } = screenAtCg();
  if (crossCheck.kind === "screen_above") {
    const probe = saleSizeWords(crossCheck.probeUsd);
    const text =
      crossCheck.abovePct === null
        ? `A ${probe} sale gets nothing right now, far below the screen price.`
        : `The screen price is ${higherWords(crossCheck.abovePct)} what even a ${probe} sale gets right now.`;
    say("screen_above_sale", "warn", text, "jupiter", Date.parse(crossCheck.at));
  }

  const full = r.full!;
  const screenOf = (raw: bigint) => usdOf(raw, r.facts.decimals, cg);
  const sample = (q: QuoteResult | null, raw: bigint | null, pct: number): DoorSample | null => {
    if (!q || raw === null) return null;
    if (q.kind === "route") {
      const out = quoteOutUsd(snap, q);
      return {
        pctOfBag: pct,
        amountRaw: raw,
        screenUsd: screenOf(raw),
        outcome: out === null ? "error" : "quoted",
        keepsPct: out === null ? null : (out / screenOf(raw)) * 100,
        at: iso(q.at),
      };
    }
    if (q.kind === "no_route")
      return {
        pctOfBag: pct,
        amountRaw: raw,
        screenUsd: screenOf(raw),
        outcome: "no_route",
        keepsPct: 0,
        at: iso(q.at),
      };
    return {
      pctOfBag: pct,
      amountRaw: raw,
      screenUsd: screenOf(raw),
      outcome: "error",
      keepsPct: null,
      at: iso(q.at),
      errorReason: errorReason(q.error),
    };
  };
  const samples = [
    sample(small, r.smallRaw, r.smallRaw !== null ? Math.min(pctOfBag(r.smallRaw, r.amountRaw), 99.999) : 0),
    sample(full, r.amountRaw, 100),
  ].filter((s): s is DoorSample => s !== null);
  const exitDoor = r.curveDoor ?? exitDoorOf(samples, false);

  const outUsd = full.kind === "route" ? quoteOutUsd(snap, full) : null;
  if (full.kind === "error" || (full.kind === "route" && outUsd === null)) {
    const reason: UnknownReason = full.kind === "error" ? errorReason(full.error) : "no_price";
    const at = full.at;
    say(
      "quote_failed",
      "neutral",
      "The sell quote did not come back just now. This is not the same as no buyers.",
      "jupiter",
      at,
    );
    const quote: QuoteOutcome =
      full.kind === "error"
        ? {
            kind: "error",
            source: "jupiter",
            at: iso(at),
            error: full.error,
            message: full.message.slice(0, 280) || null,
          }
        : {
            kind: "error",
            source: "coingecko",
            at: iso(at),
            error: "bad_response",
            message: "The sale currency has no price right now.",
          };
    return {
      ...base,
      priceUsd,
      onScreenUsd,
      sellNowUsd: { value: null, reason, source: "jupiter", at: iso(at) },
      pctReal: { value: null, reason },
      quote,
      crossCheck,
      screenAboveSmallSale: crossCheck.kind === "screen_above",
      status: "unavailable",
      exitDoor: exitDoor.kind === "unknown" ? exitDoor : { kind: "unknown", reason },
      lookalikeOf: null,
      feesInQuote: null,
      inTotals: false,
      notInTotalsReason: "quote_failed",
    };
  }

  if (full.kind === "no_route") {
    // The named top pool, and every pool of the token's list when it was read (snapshot.ts).
    const best = bestPool([...r.topPools, ...(r.poolList ?? [])]);
    const status = r.lookalike ? "lookalike" : noRouteStatus(best);
    // What the biggest pool holds for a sale: never more than the token's liquidity, so the wallet and Check agree.
    const poolMoney = best ? poolMoneyForSale(best.reserveUsd, liquidity?.usd ?? null) : null;
    if (!best) say("no_pool", "bad", "CoinGecko lists no pool for this token.", "coingecko", r.price.at);
    else if (status === "dead" || (r.lookalike && noRouteStatus(best) === "dead")) {
      say(
        "pool_empty",
        "bad",
        `The biggest pool holds ${usdWords(poolMoney ?? 0)} and traded under ${usdWords(DEAD_VOLUME_24H_USD)} in 24 hours.`,
        "coingecko",
        r.price.at,
      );
    } else {
      // TOKEN_NOT_TRADABLE is a no-route answer too; quote.noRouteReason keeps it apart.
      say("no_route", "bad", "No route came back for a sale of this size right now.", "jupiter", full.at);
      if (poolMoney !== null)
        say("pool_size", "neutral", `The biggest pool still holds ${usdWords(poolMoney)}.`, "coingecko", r.price.at);
    }
    const smallOut = small?.kind === "route" ? quoteOutUsd(snap, small) : null;
    if (small?.kind === "route" && smallOut !== null && smallOut > 0 && r.smallRaw !== null) {
      say(
        "small_sale_routes",
        "neutral",
        `A smaller sale, ${pctWords(pctOfBag(r.smallRaw, r.amountRaw))} of the bag, does find a route: it pays ${usdWords(smallOut)}.`,
        "jupiter",
        small.at,
      );
    }
    return {
      ...base,
      priceUsd,
      onScreenUsd,
      sellNowUsd: { value: 0, source: "jupiter", at: iso(full.at) },
      pctReal: pctRealOf(0, onScreen, iso(full.at), [amountSrc, "coingecko", "jupiter"]),
      quote: {
        kind: "no_route",
        source: "jupiter",
        at: iso(full.at),
        inMint: r.mint,
        inAmountRaw: r.amountRaw.toString(),
        noRouteReason: noRouteReasonOf(full.code),
      },
      crossCheck,
      screenAboveSmallSale: crossCheck.kind === "screen_above",
      status,
      exitDoor,
      lookalikeOf,
      feesInQuote: null,
      inTotals: true,
      notInTotalsReason: null,
    };
  }

  // A route: the sale pays outUsd.
  const sell = outUsd!;
  const fromSale: Exclude<Src, "example">[] = ["jupiter", "coingecko"];
  const pctReal = pctRealOf(sell, onScreen, iso(full.at), [amountSrc, "coingecko", "jupiter"]);
  const status = r.lookalike ? "lookalike" : pctReal.value !== null ? routedStatus(pctReal.raw) : "price_slips";
  if (pctReal.value !== null && pctReal.priceLag) say("price_lag", "neutral", PRICE_LAG_NOTE, "jupiter", full.at);
  else if (crossCheck.kind === "quote_above") {
    say(
      "screen_behind",
      "neutral",
      `A ${saleSizeWords(crossCheck.probeUsd)} sale gets ${moreWords(crossCheck.abovePct)} the screen price right now, so the screen price is behind.`,
      "jupiter",
      Date.parse(crossCheck.at),
    );
  }
  // The same helper prices the fees of every quoted size on the token page's curve.
  const pf = r.poolFees;
  const fees = saleFeesOf(r.amountRaw, r.facts.decimals, cg, r.transfer, pf);
  const transferUsd: Holding["priceUsd"] =
    fees.transferUsd === null
      ? { value: null, reason: "source_error", source: "solana_rpc", note: "The fee in force is not known." }
      : {
          value: fees.transferUsd,
          source: "lowtide",
          from: ["solana_rpc", "coingecko"],
          at: iso(r.factsAt),
        };
  const poolUsd: Holding["priceUsd"] =
    pf && fees.poolUsd !== null
      ? { value: fees.poolUsd, source: "lowtide", from: ["jupiter", "coingecko"], at: iso(pf.at) }
      : {
          value: null,
          reason: pf ? "not_listed" : "source_error",
          source: "coingecko",
          note: "No pool on this route lists its fee.",
        };
  return {
    ...base,
    priceUsd,
    onScreenUsd,
    sellNowUsd: { value: sell, source: "lowtide", from: fromSale, at: iso(full.at) },
    pctReal,
    quote: {
      kind: "quoted",
      source: "jupiter",
      at: iso(full.at),
      inMint: r.mint,
      inAmountRaw: r.amountRaw.toString(),
      outMint: full.outMint,
      outAmountRaw: full.outAmount.toString(),
      outDecimals: snap.quoteCurrency.get(full.outMint)!.decimals,
      outUsd: sell,
      routeLegs: full.legs.length || null,
      jupiterPriceImpactPct: full.priceImpactPct,
      slippageBps: full.slippageBps,
    },
    crossCheck,
    screenAboveSmallSale: crossCheck.kind === "screen_above",
    status,
    exitDoor,
    lookalikeOf,
    feesInQuote: {
      transferUsd,
      poolUsd,
      poolLegs: { withFee: pf?.withFee ?? 0, total: pf?.total ?? full.legs.length },
    },
    inTotals: true,
    notInTotalsReason: null,
  };
}

/** The bigger coin a lookalike copies, as the contract carries it. */
export function lookalikeRefOf(l: LookalikeHit): NonNullable<Holding["lookalikeOf"]> {
  return {
    mint: l.mint,
    symbol: cleanLabel(l.symbol.toUpperCase(), 40) ?? "Unknown",
    name: cleanLabel(l.name) ?? "Unknown",
    coingeckoId: l.id,
  };
}

/** "What we see" for a lookalike. */
export function lookalikeWords(l: LookalikeHit): string {
  const who = `${cleanLabel(l.name, 60) ?? "a bigger coin"} (${cleanLabel(l.symbol.toUpperCase(), 20) ?? "?"})`;
  return l.mint
    ? `Same ${l.matchedOn} as ${who}, a bigger token with a different address.`
    : `Same ${l.matchedOn} as ${who}, a bigger coin that CoinGecko lists with no Solana address.`;
}

/**
 * The cross-check of a quoted row (rules.ts, cross-check v2): the probe is the row's own small sale, or its full sale
 * when the bag is worth less than the probe size. A probe that failed or found no route leaves it not checked.
 */
export function crossCheckOf(
  snap: Pick<WalletSnapshot, "quoteCurrency"> & Partial<Pick<WalletSnapshot, "probes">>,
  r: Row,
  coingeckoUnitUsd: number,
): CrossCheck {
  // A bag worth under the probe size is its own probe: nothing separate to compare, so no flag (rules.ts).
  if (r.onScreenCg !== null && r.onScreenCg < CROSS_CHECK_MIN_BAG_USD)
    return { kind: "not_checked", reason: "not_applicable" };
  // Watch snapshots take no probe.
  if (snap.probes === false) return { kind: "not_checked", reason: "not_requested" };
  const probe = r.smallRaw !== null ? r.small : r.full;
  const raw = r.smallRaw ?? r.amountRaw;
  if (!probe) return { kind: "not_checked", reason: "not_requested" };
  if (probe.kind === "error") return { kind: "not_checked", reason: errorReason(probe.error) };
  if (probe.kind === "no_route") return { kind: "not_checked", reason: "not_applicable" };
  const out = quoteOutUsd(snap, probe);
  if (out === null) return { kind: "not_checked", reason: "no_price" };
  return compareUnitPrices(
    coingeckoUnitUsd,
    unitPriceOf(raw, r.facts.decimals, out),
    iso(probe.at),
    usdOf(raw, r.facts.decimals, coingeckoUnitUsd),
  );
}

/**
 * Fee estimates for a set of rows in the totals (the whole wallet, or the one row of a token page). None of them is
 * taken off "If sold now": the network fee is paid on top in SOL, once per sale (rows with a route); transfer and pool
 * fees are already inside the quotes.
 */
export function feeEstimatesOf(snap: WalletSnapshot, inT: Holding[], pending: boolean, at: string): FeeEstimates {
  const derived = (value: number, from: ("solana_rpc" | "coingecko" | "jupiter")[]) => ({
    value,
    source: "lowtide" as const,
    from,
    at,
  });
  const quoted = inT.filter((h) => h.feesInQuote !== null);
  const legs = quoted.reduce(
    (a, h) => ({
      withFee: a.withFee + h.feesInQuote!.poolLegs.withFee,
      total: a.total + h.feesInQuote!.poolLegs.total,
    }),
    { withFee: 0, total: 0 },
  );
  const transfer = quoted.length ? sumKnown(quoted.map((h) => h.feesInQuote!.transferUsd)) : 0;
  const pool = legs.withFee ? quoted.reduce((s, h) => s + (h.feesInQuote!.poolUsd.value ?? 0), 0) : null;
  const sol = snap.quoteCurrency.get(WSOL_MINT);
  const routed = inT.filter((h) => h.quote.kind === "quoted").length;
  const nf = snap.networkFee;
  const lamports = (sales: number): FeeEstimates["networkFeeLamports"] =>
    nf
      ? { value: nf.value.perSaleLamports * sales, source: "lowtide", from: ["solana_rpc"], at: iso(nf.at) }
      : { value: null, reason: "source_error", source: "solana_rpc" };
  const usd = (sales: number): FeeEstimates["networkFeeUsd"] =>
    nf && sol
      ? {
          value: ((nf.value.perSaleLamports * sales) / 1e9) * sol.usd,
          source: "lowtide",
          from: ["solana_rpc", "coingecko"],
          at: iso(Math.max(nf.at, sol.at)),
        }
      : { value: null, reason: nf ? "no_price" : "source_error", source: nf ? "coingecko" : "solana_rpc" };
  return {
    networkFeeLamports: lamports(routed),
    networkFeeUsd: usd(routed),
    networkFeePerSaleLamports: lamports(1),
    networkFeePerSaleUsd: usd(1),
    transferFeesUsd:
      transfer === null
        ? { value: null, reason: "source_error", source: "solana_rpc", note: "A transfer fee in force is not known." }
        : derived(transfer, ["solana_rpc", "coingecko"]),
    poolFeesUsd:
      pool === null
        ? {
            value: null,
            reason: pending ? "pending" : "not_listed",
            source: "coingecko",
            note: "No pool on these routes lists its fee.",
          }
        : derived(pool, ["jupiter", "coingecko"]),
    poolFeeLegs: legs,
    inIfSoldNow: false,
  };
}

/** The rent back in USD at SOL's CoinGecko price, when that price is known (else nothing: the screen keeps SOL). */
function reclaimUsdOf(
  snap: Pick<WalletSnapshot, "quoteCurrency">,
  lamports: bigint,
  at: number,
): { reclaimableUsd?: Usd } {
  const sol = snap.quoteCurrency.get(WSOL_MINT);
  if (!sol || !Number.isFinite(sol.usd)) return {};
  return {
    reclaimableUsd: {
      value: (Number(lamports) / 1e9) * sol.usd,
      source: "lowtide",
      from: ["solana_rpc", "coingecko"],
      at: iso(Math.max(at, sol.at)),
    },
  };
}

const gapOf = (h: Holding) =>
  h.onScreenUsd.value !== null && h.sellNowUsd.value !== null ? h.onScreenUsd.value - h.sellNowUsd.value : null;

/** The whole report for the snapshot as it stands now. */
export function walletReportOf(snap: WalletSnapshot, sourceHealth: SourceHealth[], now: number): WalletReport {
  const holdings = snap.rows.map((r) => holdingOf(snap, r));
  // Biggest gap first; rows without a known gap after them, biggest on screen first.
  holdings.sort((a, b) => {
    const ga = gapOf(a);
    const gb = gapOf(b);
    if (ga !== null && gb !== null) return gb - ga;
    if (ga !== null) return -1;
    if (gb !== null) return 1;
    return (b.onScreenUsd.value ?? -1) - (a.onScreenUsd.value ?? -1);
  });

  const amountSrc: Src = snap.example ? "example" : "solana_rpc";
  const inT = holdings.filter((h) => h.inTotals);
  const pending = snap.rows.some((r) => r.plan === "quote" && !r.done);
  const quoteTimes = holdings.flatMap((h) =>
    h.quote.kind === "quoted" || h.quote.kind === "no_route" || h.quote.kind === "error" ? [h.quote.at] : [],
  );
  for (const r of snap.rows) if (r.done && r.small && r.plan === "quote") quoteTimes.push(iso(r.small.at));
  quoteTimes.sort();
  const lastQuote = quoteTimes.at(-1) ?? null;
  // When the newest ANSWER landed (a route or no route; probes included, failed calls not): "Updated Xs ago".
  const answered = snap.rows.flatMap((r) =>
    r.plan === "quote" && r.done
      ? [r.full, r.small].flatMap((q) => (q && (q.kind === "route" || q.kind === "no_route") ? [q.at] : []))
      : [],
  );
  const lastQuoteAt = answered.length ? iso(Math.max(...answered)) : null;
  const totalsAt = lastQuote ?? iso(snap.createdAt);
  const derived = <V extends number>(value: V, from: Exclude<Src, never>[] = [amountSrc, "coingecko", "jupiter"]) => ({
    value,
    source: "lowtide" as const,
    from,
    at: totalsAt,
  });
  const none: Unknown = pending
    ? { value: null, reason: "pending", note: "Sell quotes are still coming in." }
    : { value: null, reason: "not_applicable", note: "Nothing here has both a price and a sell quote." };

  let totals: WalletReport["totals"];
  const fees = feeEstimatesOf(snap, inT, pending, totalsAt);
  const byStatus = Object.fromEntries(
    StatusPill.options.map((s) => [s, holdings.filter((h) => h.status === s).length]),
  ) as WalletReport["totals"]["counts"]["byStatus"];
  const counts = {
    holdings: holdings.length,
    inTotals: inT.length,
    notInTotals: holdings.length - inT.length,
    byStatus,
  };
  if (!inT.length) {
    totals = {
      onScreenUsd: none,
      ifSoldNowUsd: none,
      pctReal: none,
      gap: { totalUsd: none, priceSlipsUsd: none, noBuyersUsd: none },
      fees,
      counts,
    };
  } else {
    const screen = inT.reduce((s, h) => s + h.onScreenUsd.value!, 0);
    const sell = inT.reduce((s, h) => s + h.sellNowUsd.value!, 0);
    const noBuyers = inT.filter((h) => h.quote.kind === "no_route").reduce((s, h) => s + h.onScreenUsd.value!, 0);
    const slips = inT
      .filter((h) => h.quote.kind === "quoted")
      .reduce((s, h) => s + (h.onScreenUsd.value! - h.sellNowUsd.value!), 0);
    totals = {
      onScreenUsd: derived(screen, [amountSrc, "coingecko"]),
      ifSoldNowUsd: derived(sell, ["jupiter", "coingecko"]),
      pctReal: pctRealOf(sell, screen, totalsAt, [amountSrc, "coingecko", "jupiter"]),
      gap: { totalUsd: derived(screen - sell), priceSlipsUsd: derived(slips), noBuyersUsd: derived(noBuyers) },
      fees,
      counts,
    };
  }

  const toQuote = snap.rows.filter((r) => r.plan === "quote");
  const cgTimes = snap.rows.map((r) => r.price.at);
  for (const c of snap.quoteCurrency.values()) cgTimes.push(c.at);
  const jupTimes = quoteTimes.map((t) => Date.parse(t));
  const rpcAt = snap.example
    ? snap.rows.length
      ? Math.max(...snap.rows.map((r) => r.factsAt))
      : null
    : snap.holdingsAt;

  const report: WalletReport = {
    kind: "wallet_report",
    schemaVersion: 1,
    snapshotId: snap.id,
    snapshotAt: iso(snap.holdingsAt || snap.createdAt),
    quotedFrom: quoteTimes[0] ?? null,
    quotedTo: lastQuote,
    address: snap.address as WalletReport["address"],
    example: snap.example ? { label: EXAMPLE_LABEL, recordedAt: null } : null,
    progress: {
      complete: !pending,
      rowsDone: toQuote.filter((r) => r.done).length,
      rowsToQuote: toQuote.length,
      pollAfterMs: pending ? 1000 : null,
      lastQuoteAt,
    },
    freshness: {
      coingecko: freshnessOf("coingecko", cgTimes.length ? Math.max(...cgTimes) : null, now),
      jupiter: freshnessOf("jupiter", jupTimes.length ? Math.max(...jupTimes) : null, now),
      solana_rpc: freshnessOf("solana_rpc", rpcAt, now),
    },
    sourceHealth,
    totals,
    holdings,
    cleanup: snap.cleanup
      ? {
          emptyAccounts: snap.cleanup.emptyAccounts,
          frozenSkipped: snap.cleanup.frozenSkipped,
          reclaimableLamports: snap.cleanup.reclaimableLamports.toString(),
          source: "solana_rpc",
          at: iso(snap.cleanup.at),
          accounts: snap.cleanup.accounts.slice(0, CLEANUP_ACCOUNTS_MAX).map((a) => ({
            account: a.account,
            mint: a.mint,
            symbol: snap.rowFor(a.mint)?.token.symbol ?? (a.mint === WSOL_MINT ? "SOL" : null),
            tokenProgram: a.program,
            lamports: a.lamports.toString(),
            hasWithheldFees: a.withheld,
          })),
          ...reclaimUsdOf(snap, snap.cleanup.reclaimableLamports, snap.cleanup.at),
        }
      : { value: null, reason: "not_applicable", note: "The example basket has no token accounts to close." },
    unpricedAccounts: snap.example
      ? { value: null, reason: "not_applicable" }
      : {
          value: snap.unpricedAccounts,
          source: "lowtide",
          from: ["solana_rpc", "coingecko"],
          at: iso(snap.holdingsAt),
        },
    attribution: { ...ATTRIBUTION },
    share: null,
  };
  report.share = sharePayloadOf(report);
  return report;
}

/**
 * The share card's payload from a report: % real rounded down (100 with the price-lag flag), how many tokens, up to
 * three logos of the biggest rows in the totals, the time and whether it is the example. No amounts, no address.
 * Null while the report is partial or when % real is unknown.
 */
export function sharePayloadOf(r: WalletReport): SharePayload | null {
  const p = r.totals.pctReal;
  if (!r.progress.complete || p.value === null) return null;
  const logos = r.holdings
    .filter((h) => h.inTotals && h.token.logoUrl !== null && h.onScreenUsd.value !== null)
    .sort((a, b) => b.onScreenUsd.value! - a.onScreenUsd.value!)
    .map((h) => h.token.logoUrl!)
    .filter((l, i, all) => all.indexOf(l) === i)
    .slice(0, 3);
  return {
    kind: "share",
    schemaVersion: 1,
    pctReal: sharePctOf(p.value, p.priceLag),
    priceLag: p.priceLag,
    tokenCount: r.holdings.length,
    logos,
    snapshotAt: r.snapshotAt,
    example: r.example !== null,
    attribution: { ...ATTRIBUTION },
  };
}
