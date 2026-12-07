/**
 * The engine's golden run: the example basket's wallet report, two token pages, three round trips and two token infos, answered from
 * one recording of real responses (fixtures/engine/<UTC timestamp>/). Shared by the recorder (record-engine.ts) and
 * the golden test (src/engine/golden.test.ts).
 *
 * The expected numbers (expected.json) are what the engine makes from the recording, written by the recorder. The
 * test replays the same recording at the recorded clock and must get exactly the same numbers.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { RoundTripCheck, TokenDetail, TokenInfo, WalletReport } from "../../src/contracts";
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from "../../src/engine/context";
import { createEngine, type Engine } from "../../src/engine/engine";
import { replayFetch, type Exchange } from "../../src/engine/transport";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const ENGINE_FIXTURES = path.join(root, "fixtures/engine");

export const GOLDEN_TOKENS = [
  "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6", // DELIA: Token-2022, thin pool, part of the bag sells
  "AXZohNbw1YC1R17kE7NCSAQmnRgaW5qHCR4Gchm13z5Z", // TED: no route
];
export const GOLDEN_CHECKS = [
  { mint: "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6", usd: 250 },
  { mint: "AXZohNbw1YC1R17kE7NCSAQmnRgaW5qHCR4Gchm13z5Z", usd: 100 },
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", usd: 1000 },
];

/** Token info ("Check before you buy"): a basket token, and JUP (many pools, a CoinGecko coin of its own). */
export const GOLDEN_TOKEN_INFOS = [
  "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6",
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
];

export type GoldenRun = { wallet: WalletReport; tokens: TokenDetail[]; checks: RoundTripCheck[]; infos: TokenInfo[] };

/** Asks the engine for everything the golden run covers, one after the other (so the call order is stable). */
export async function runGolden(engine: Engine): Promise<GoldenRun> {
  const w = await engine.wallet("example-basket", { waitMs: 120_000 });
  if (!w.ok) throw new Error(`wallet: ${w.error.code} ${w.error.message}`);
  const tokens: TokenDetail[] = [];
  for (const mint of GOLDEN_TOKENS) {
    const t = await engine.token(mint, "example-basket");
    if (!t.ok) throw new Error(`token ${mint}: ${t.error.code} ${t.error.message}`);
    tokens.push(t.value);
  }
  const checks: RoundTripCheck[] = [];
  for (const c of GOLDEN_CHECKS) {
    const r = await engine.check(c.mint, c.usd);
    if (!r.ok) throw new Error(`check ${c.mint}: ${r.error.code} ${r.error.message}`);
    checks.push(r.value);
  }
  const infos: TokenInfo[] = [];
  for (const mint of GOLDEN_TOKEN_INFOS) {
    const r = await engine.tokenInfo(mint);
    if (!r.ok) throw new Error(`token info ${mint}: ${r.error.code} ${r.error.message}`);
    infos.push(r.value);
  }
  return { wallet: w.value, tokens, checks, infos };
}

const v = (x: { value: number | null } | null | undefined) => (x ? x.value : null);

/** The numbers and words that matter, without times and ids (those depend on the clock and on the process). */
export function summarise(run: GoldenRun) {
  const w = run.wallet;
  return {
    wallet: {
      // Times depend on the clock: progress without lastQuoteAt.
      progress: {
        complete: w.progress.complete,
        rowsDone: w.progress.rowsDone,
        rowsToQuote: w.progress.rowsToQuote,
        pollAfterMs: w.progress.pollAfterMs,
      },
      totals: {
        onScreenUsd: v(w.totals.onScreenUsd),
        ifSoldNowUsd: v(w.totals.ifSoldNowUsd),
        pctReal: { value: w.totals.pctReal.value, raw: "raw" in w.totals.pctReal ? w.totals.pctReal.raw : null },
        gap: {
          total: v(w.totals.gap.totalUsd),
          priceSlips: v(w.totals.gap.priceSlipsUsd),
          noBuyers: v(w.totals.gap.noBuyersUsd),
        },
        byStatus: w.totals.counts.byStatus,
        fees: {
          networkFeeLamports: v(w.totals.fees.networkFeeLamports),
          transferFeesUsd: v(w.totals.fees.transferFeesUsd),
          poolFeesUsd: v(w.totals.fees.poolFeesUsd),
          poolFeeLegs: w.totals.fees.poolFeeLegs,
          networkFeePerSaleLamports: v(w.totals.fees.networkFeePerSaleLamports),
        },
      },
      partialTotals: w.partialTotals && {
        onScreenUsd: v(w.partialTotals.onScreenUsd),
        ifSoldNowUsd: v(w.partialTotals.ifSoldNowUsd),
        pctReal: w.partialTotals.pctReal.value,
      },
      insights: w.insights.map((i) => ({ kind: i.kind, pct: i.pct, movers: i.movers })),
      rows: w.holdings.map((h) => ({
        symbol: h.token.symbol,
        program: h.token.tokenProgram,
        amountRaw: h.amount.raw,
        status: h.status,
        priceUsd: v(h.priceUsd),
        priceFrom: "source" in h.priceUsd ? h.priceUsd.source : null,
        onScreenUsd: v(h.onScreenUsd),
        sellNowUsd: v(h.sellNowUsd),
        pctReal: h.pctReal.value,
        quote: h.quote.kind,
        outAmountRaw: h.quote.kind === "quoted" ? h.quote.outAmountRaw : null,
        crossCheck: h.crossCheck.kind,
        exitDoor:
          h.exitDoor.kind === "part_of_bag"
            ? { kind: h.exitDoor.kind, measuredUsd: h.exitDoor.measured?.usd ?? null }
            : { kind: h.exitDoor.kind },
        transferFeeBps: v(h.transferFeeBps),
        inTotals: h.inTotals,
        reasons: h.reasons.map((r) => r.text),
        lostUsd: v(h.lostUsd),
      })),
    },
    tokens: run.tokens.map((t) => ({
      symbol: t.token.symbol,
      sameSnapshot: t.snapshotId === w.snapshotId,
      curve:
        "points" in t.curve
          ? t.curve.points.map((p) => [p.pctOfBag, p.sizeUsd, p.outcome, p.receivedUsd])
          : { unknown: t.curve.reason },
      exitDoor:
        t.holding.exitDoor.kind === "part_of_bag"
          ? { kind: t.holding.exitDoor.kind, measured: t.holding.exitDoor.measured }
          : { kind: t.holding.exitDoor.kind },
      tiles: t.tiles.filter((x) => x.id !== "pool_age").map((x) => [x.id, x.value.value]),
      reasons: t.reasons.map((r) => r.code),
      lostUsd: v(t.holding.lostUsd),
      pricePath: t.poolActivity?.pricePath
        ? {
            candles: t.poolActivity.pricePath.closes.length,
            firstUsd: t.poolActivity.pricePath.closes[0]!.usd,
            nowUsd: t.poolActivity.pricePath.nowUsd,
            fullSaleUsd: t.poolActivity.pricePath.fullSaleUsd,
          }
        : null,
    })),
    checks: run.checks.map((c) => ({
      symbol: c.token.symbol,
      selectedUsd: c.selectedUsd,
      rows: c.rows.map((r) => [r.putInUsd, r.buy.kind, r.sell.kind, v(r.backOutUsd), v(r.comesBackPct)]),
      lossUsd: c.rows.map((r) => v(r.lossUsd)),
      reasons: c.reasons.map((r) => r.text),
    })),
    infos: (run.infos ?? []).map((t) => ({
      symbol: t.token.symbol,
      program: t.token.tokenProgram,
      priceUsd: v(t.price.usd),
      pools: {
        count: v(t.pools.count),
        countCapped: t.pools.countCapped,
        totalReserveUsd: v(t.pools.totalReserveUsd),
        top: t.pools.top.map((p) => [p.dex, v(p.reserveUsd), p.feePct]),
      },
      lookalikeOf: t.lookalikeOf?.coingeckoId ?? null,
      transferFeeBps: v(t.transferFeeBps),
      reasons: t.reasons.map((r) => r.code),
      verdict: t.verdict
        ? { standsOut: t.verdict.standsOut, checks: t.verdict.checks.map((c) => [c.id, c.value, c.standsOut]) }
        : null,
    })),
  };
}

export type Manifest = {
  what: string;
  clockMs: number;
  startedAt: string;
  finishedAt: string;
  calls: number;
  filtered: string[];
  /** Calls added to the recording later (record-engine-misses.ts), with when each was recorded. */
  added?: string[];
  addressesRemoved: { key: string; path: string }[];
};

export function newestEngineRecording(): string {
  const dirs = fs.existsSync(ENGINE_FIXTURES)
    ? fs
        .readdirSync(ENGINE_FIXTURES)
        .filter((d) => /^\d{4}-\d\d-\d\dT/.test(d))
        .sort()
    : [];
  if (!dirs.length)
    throw new Error("No engine recording under fixtures/engine/. Run: npx tsx scripts/fixtures/record-engine.ts");
  return path.join(ENGINE_FIXTURES, dirs.at(-1)!);
}

export function loadEngineRecording(dir: string): { manifest: Manifest; exchanges: Exchange[]; expected: unknown } {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  return { manifest: read("manifest.json"), exchanges: read("calls.json"), expected: read("expected.json") };
}

/** An engine that answers from a recording, on a clock that starts at the recorded time, with fixed randomness. */
export function replayEngine(clockMs: number, exchanges: Exchange[], onMiss?: (url: string) => void): Engine {
  const t0 = Date.now();
  return createEngine({
    fetch: replayFetch(exchanges, onMiss),
    now: () => clockMs + (Date.now() - t0),
    random: () => 0.5,
    config: { coingeckoKey: "replay", offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
  });
}
