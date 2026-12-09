/**
 * The engine on recorded real responses (fixtures/engine/<stamp>/, see scripts/fixtures/record-engine.ts): the
 * example basket, two token pages, three round trips and two token infos, replayed at the recorded clock. The numbers must be exactly
 * the ones the recorder wrote, and every payload must keep the contracts' rules.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  RoundTripCheck,
  TokenDetail,
  TokenInfo,
  WalletReport,
  findBlankLabels,
  findNonFinite,
  nearlyEqual,
} from "@/contracts";
import {
  GOLDEN_CHECKS,
  loadEngineRecording,
  newestEngineRecording,
  replayEngine,
  runGolden,
  summarise,
  type GoldenRun,
} from "../../scripts/fixtures/engine-golden";
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from "./context";
import { createEngine } from "./engine";
import { EXAMPLE_BASKET, EXAMPLE_FACTS_CHECKED_AT, exampleFacts } from "./example-basket";
import { sharePayloadOf } from "./report";
import { parseMint } from "./sources/rpc";
import { replayFetch, requestKey, type Exchange } from "./transport";
import { pctRealText, whatWeSee } from "@/components/app/data/insights";
import { formatHours, pctRealWhole, poolUsdWords } from "@/contracts/format";

const dir = newestEngineRecording();
const { manifest, exchanges, expected } = loadEngineRecording(dir);
const misses: string[] = [];
let run: GoldenRun;

beforeAll(async () => {
  run = await runGolden(replayEngine(manifest.clockMs, exchanges, (u) => misses.push(u)));
}, 30_000);

describe(`engine golden run (${path.basename(dir)})`, () => {
  it("asks only for calls that were recorded, and gives exactly the recorded numbers", () => {
    expect(misses).toEqual([]);
    expect(summarise(run)).toEqual(expected);
  });

  it("every payload passes its contract, with no NaN and no blank labels", () => {
    expect(WalletReport.safeParse(run.wallet).success).toBe(true);
    for (const t of run.tokens) expect(TokenDetail.safeParse(t).success).toBe(true);
    for (const c of run.checks) expect(RoundTripCheck.safeParse(c).success).toBe(true);
    for (const t of run.infos) expect(TokenInfo.safeParse(t).success).toBe(true);
    for (const p of [run.wallet, ...run.tokens, ...run.checks, ...run.infos]) {
      expect(findNonFinite(p)).toEqual([]);
      expect(findBlankLabels(p)).toEqual([]);
    }
  });

  it("rows sum to the totals and the breakdown sums to the gap", () => {
    const w = run.wallet;
    const inT = w.holdings.filter((h) => h.inTotals);
    const sum = (f: (h: (typeof inT)[number]) => number | null) => inT.reduce((a, h) => a + (f(h) ?? 0), 0);
    expect(
      nearlyEqual(
        sum((h) => h.onScreenUsd.value),
        w.totals.onScreenUsd.value!,
      ),
    ).toBe(true);
    expect(
      nearlyEqual(
        sum((h) => h.sellNowUsd.value),
        w.totals.ifSoldNowUsd.value!,
      ),
    ).toBe(true);
    const g = w.totals.gap;
    expect(nearlyEqual(g.priceSlipsUsd.value! + g.noBuyersUsd.value!, g.totalUsd.value!)).toBe(true);
    expect(w.progress).toEqual({
      complete: true,
      rowsDone: 6,
      rowsToQuote: 6,
      pollAfterMs: null,
      lastQuoteAt: w.quotedTo,
    });
    // The recording keeps the blockhash, so the replay prices the network fee like the live run did.
    expect(w.totals.fees.networkFeeLamports.value).toBeGreaterThan(0);
    expect(w.example?.label).toBe("Real tokens, live quotes, example amounts.");
    expect(w.attribution.text).toBe("Powered by CoinGecko API");
    // The share payload comes with the complete report: % real only.
    expect(w.share).toMatchObject({
      kind: "share",
      pctReal: Math.floor(w.totals.pctReal.value!),
      example: true,
      tokenCount: 6,
    });
  });

  it("on screen is always the CoinGecko price; the $1 probe only flags (cross-check v2)", () => {
    for (const h of run.wallet.holdings) {
      if (h.priceUsd.value !== null) expect("source" in h.priceUsd && h.priceUsd.source).toBe("coingecko");
      expect(h.screenAboveSmallSale).toBe(h.crossCheck.kind === "screen_above");
      if (
        h.crossCheck.kind === "agree" ||
        h.crossCheck.kind === "screen_above" ||
        h.crossCheck.kind === "quote_above"
      ) {
        expect(h.crossCheck.coingeckoUnitUsd).toBe(h.priceUsd.value);
        expect(h.crossCheck.probeUsd).toBeLessThanOrEqual(Math.max(1, h.onScreenUsd.value ?? 0) + 1e-9);
      }
    }
  });

  it("% real is capped at 100 with the price-lag flag, and no route is a measured 0", () => {
    for (const h of run.wallet.holdings) {
      if (h.pctReal.value === null) continue;
      expect(h.pctReal.value).toBeLessThanOrEqual(100);
      if ("raw" in h.pctReal) expect(h.pctReal.priceLag).toBe(h.pctReal.raw > 100);
      if (h.quote.kind === "no_route") {
        expect(h.sellNowUsd.value).toBe(0);
        expect(["no_buyers", "dead", "lookalike"]).toContain(h.status);
      }
    }
  });

  it("the token page shares the snapshot, and its curve ends at the row’s own full-sale quote", () => {
    const delia = run.tokens[0]!;
    expect(delia.snapshotId).toBe(run.wallet.snapshotId);
    const row = run.wallet.holdings.find((h) => h.token.mint === delia.token.mint)!;
    expect("points" in delia.curve).toBe(true);
    if ("points" in delia.curve) {
      const last = delia.curve.points.at(-1)!;
      expect(last.pctOfBag).toBe(100);
      expect(last.sizeRaw).toBe(row.amount.raw);
      expect(nearlyEqual(last.receivedUsd!, row.sellNowUsd.value!)).toBe(true);
      expect(delia.curve.points.length).toBeGreaterThanOrEqual(14);
    }
    expect(delia.attribution.text).toBe("Powered by CoinGecko API");
    const ted = run.tokens[1]!;
    expect(ted.holding.quote.kind).toBe("no_route");
  });

  it("a sentence and the pill of the same row give the same % real (both rounded down)", () => {
    let compared = 0;
    for (const t of run.tokens) {
      const row = run.wallet.holdings.find((h) => h.token.mint === t.token.mint)!;
      const line = t.reasons.find((r) => r.code === "full_sale");
      if (!line || row.pctReal.value === null) continue;
      // The token page's "Selling the whole bag pays x% …" and the row's pill (the token page's own holding too).
      expect(line.text).toContain(`pays ${pctRealText(row)} of the screen price`);
      expect(pctRealText(t.holding)).toBe(pctRealText(row));
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
    // The wallet's "What we see": the biggest gap's "gets x%" is the pill of that row.
    const gap = whatWeSee(run.wallet).find((s) => s.key === "biggest_gap" && s.tone === "warn");
    if (gap) {
      const named = run.wallet.holdings.find((h) => gap.text.startsWith(`${h.token.name} is `))!;
      expect(gap.text).toContain(`gets ${pctRealWhole(named.pctReal.value!)}% of the screen price`);
    }
  });

  it("the pool facts said twice agree: the Pool age tile and its line, all the money in the pools and the biggest pool", () => {
    let ages = 0;
    for (const t of run.tokens) {
      const tile = t.tiles.find((x) => x.id === "pool_age")!;
      const line = t.reasons.find((r) => r.code === "pool_age");
      if (!line || tile.value.value === null) continue;
      expect(line.text).toBe(`The pool opened ${formatHours(tile.value.value)} ago.`);
      ages++;
    }
    expect(ages).toBeGreaterThan(0);
    // "$1,888" or "under $0.01" (a pool under a cent): the figure after the dollar sign.
    const usdOf = (words: string) => Number(/\$([\d.,]+)/.exec(words)![1]!.replace(/,/g, ""));
    const usdIn = (text: string) => usdOf(/\(([^)]*\$[\d.,]+)\)/.exec(text)![1]!);
    let compared = 0;
    for (const h of [...run.wallet.holdings, ...run.tokens.map((t) => t.holding)]) {
      const all = h.reasons.find((r) => r.code === "screen_above_pools");
      const pool = h.biggestPoolReserveUsd?.value ?? null;
      if (!all || pool === null) continue;
      // Both are worded to two significant figures; the total is never the smaller one.
      expect(usdIn(all.text)).toBeGreaterThanOrEqual(usdOf(poolUsdWords(pool)));
      compared++;
    }
    expect(compared).toBeGreaterThan(0);
  });

  it("each quoted curve point carries Jupiter’s minimum out and its route; the token page carries its fees", () => {
    const delia = run.tokens[0]!;
    if (!("points" in delia.curve)) throw new Error("DELIA has no curve");
    for (const p of delia.curve.points) {
      if (p.outcome !== "quoted") {
        expect(p.minReceived ?? null).toBeNull();
        expect(p.route ?? null).toBeNull();
        continue;
      }
      expect(p.route!.length).toBeGreaterThanOrEqual(1);
      expect(p.route![0]!.inMint).toBe(delia.token.mint);
      expect(p.route!.at(-1)!.outSymbol).toBe("USDC");
      expect(p.minReceived!.usd).toBeLessThanOrEqual(p.receivedUsd!);
      expect(p.minReceived!.slippageBps).toBe(50);
    }
    // Every quoted size carries the fees inside its quote, from the same helper as the row's feesInQuote.
    const all = delia.curve.points.at(-1)!;
    const inQuote = delia.holding.feesInQuote!;
    expect(all.transferFeeUsd ?? null).toBe(inQuote.transferUsd.value);
    expect(all.poolFeeUsd ?? null).toBe(inQuote.poolUsd.value);
    for (const p of delia.curve.points.filter((x) => x.outcome === "quoted")) {
      expect(p.transferFeeUsd).toBe(delia.holding.transferFeeBps.value === 0 ? 0 : p.transferFeeUsd);
      expect(p.poolFeeLegs === null || p.poolFeeLegs!.total === p.route!.length).toBe(true);
    }
    const f = delia.fees!;
    expect(f.inIfSoldNow).toBe(false);
    expect(f.networkFeePerSaleLamports!.value).toBeGreaterThan(0);
    expect(f.networkFeeLamports.value).toBe(
      delia.holding.quote.kind === "quoted" ? f.networkFeePerSaleLamports!.value : 0,
    );
    expect(f.poolFeeLegs).toEqual(delia.holding.feesInQuote!.poolLegs);
    expect(run.tokens[1]!.fees!.networkFeeLamports.value).toBe(0); // TED: no route, no sale
    expect(run.wallet.totals.fees.networkFeePerSaleLamports!.value).toBe(f.networkFeePerSaleLamports!.value);
  });

  it("round trips: amounts go up, the asked amount is included, no route back is a measured 0", () => {
    for (const [i, c] of run.checks.entries()) {
      expect(c.selectedUsd).toBe(GOLDEN_CHECKS[i]!.usd);
      expect(c.rows.map((r) => r.putInUsd)).toContain(c.selectedUsd);
      expect(c.assumption).toBe("if the price stays the same");
    }
    const ted = run.checks[1]!;
    for (const r of ted.rows) if (r.sell.kind === "no_route") expect(r.backOutUsd.value).toBe(0);
  });

  it("round trips: both legs are USDC at $1, so the sell leg pays exactly the money back", () => {
    const sold = run.checks.flatMap((c) => c.rows).filter((r) => r.sell.kind === "quoted");
    expect(sold.length).toBeGreaterThan(0);
    for (const r of sold) if (r.sell.kind === "quoted") expect(r.sell.outUsd).toBe(r.backOutUsd.value);
  });

  it("token info: the same CoinGecko price as the report, pools largest first, the credit, no quotes", () => {
    const [delia, jup] = run.infos;
    const row = run.wallet.holdings.find((h) => h.token.mint === delia!.token.mint)!;
    expect(delia!.price.usd.value).toBe(row.priceUsd.value);
    expect(delia!.token).toEqual(row.token);
    expect(delia!.transferFeeBps.value).toBe(row.transferFeeBps.value);
    expect(jup!.lookalikeOf).toBeNull(); // JUP is the coin CoinGecko lists for its mint
    expect(jup!.pools.top.length).toBeGreaterThan(0);
    for (const t of run.infos) {
      const r = t.pools.top.map((p) => p.reserveUsd.value ?? -1);
      expect(r).toEqual([...r].sort((a, b) => b - a));
      expect(t.attribution.text).toBe("Powered by CoinGecko API");
    }
  });
});

describe("example basket", () => {
  it("uses the same mints and amounts as the recorded example basket", () => {
    const recorded = fs
      .readdirSync(path.resolve(import.meta.dirname, "../../fixtures/recorded"))
      .sort()
      .at(-1)!;
    const m = JSON.parse(
      fs.readFileSync(path.resolve(import.meta.dirname, "../../fixtures/recorded", recorded, "manifest.json"), "utf8"),
    );
    expect(EXAMPLE_BASKET.map((t) => [t.mint, t.raw])).toEqual(
      m.basket.map((t: { mint: string; raw: string }) => [t.mint, t.raw]),
    );
  });

  it("its fixed mint facts (used when the RPC is down) are what the chain said in the recording", () => {
    const mints = EXAMPLE_BASKET.map((t) => t.mint);
    const body = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getMultipleAccounts",
      params: [mints, { encoding: "jsonParsed", commitment: "confirmed" }],
    });
    const x = (exchanges as Exchange[]).find((e) => e.key === requestKey(PUBLIC_RPC_URL, { method: "POST", body }));
    expect(x, "the recording read the basket mints in one call").toBeDefined();
    expect(new Date(manifest.clockMs).toISOString().replace(/\.\d+Z$/, "Z")).toBe(EXAMPLE_FACTS_CHECKED_AT);
    const values = (x!.body as { result: { value: Parameters<typeof parseMint>[1][] } }).result.value;
    const fixed = exampleFacts();
    mints.forEach((m, i) => {
      const live = parseMint(m, values[i]!);
      expect(live).not.toBeNull();
      const pick = (f: NonNullable<typeof live>) => [
        f.program,
        f.decimals,
        f.transferFee,
        f.transferFeeReadable,
        f.mintAuthority,
        f.freezeAuthority,
      ];
      expect(pick(fixed.get(m)!)).toEqual(pick(live!));
    });
  });

  it("the recorded fixture carries no share payload, and one built from it fits it", () => {
    const fixture = WalletReport.parse(
      JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../fixtures/example-basket.json"), "utf8")),
    );
    expect(fixture.share).toBeUndefined();
    const share = sharePayloadOf(fixture);
    expect(share).toMatchObject({
      pctReal: Math.floor(fixture.totals.pctReal.value!),
      example: true,
      tokenCount: fixture.holdings.length,
    });
    expect(WalletReport.safeParse({ ...fixture, share }).success).toBe(true);
  });
});

/** The recording, with some answers swapped: a replay engine whose fetch can hold or change calls. */
function engineWith(change: (url: string, res: () => Promise<Response>) => Promise<Response>) {
  const replay = replayFetch(exchanges as Exchange[]);
  const t0 = Date.now();
  return createEngine({
    fetch: (url, init) => change(url, () => replay(url, init)),
    now: () => manifest.clockMs + (Date.now() - t0),
    random: () => 0.5,
    config: { coingeckoKey: "replay", offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
  });
}

describe("progressive delivery", () => {
  it("answers partial (rows Checking), then the same snapshot fills in until complete", async () => {
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const engine = engineWith(async (url, res) => {
      if (url.includes("/swap/v1/quote")) await gate;
      return res();
    });
    const first = await engine.wallet("example-basket", { waitMs: 0 });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const p = first.value;
    expect(p.progress).toEqual({ complete: false, rowsDone: 0, rowsToQuote: 6, pollAfterMs: 1000, lastQuoteAt: null });
    expect(p.holdings.every((h) => h.status === "checking" && h.quote.kind === "not_quoted")).toBe(true);
    expect(p.totals.ifSoldNowUsd).toMatchObject({ value: null, reason: "pending" });
    expect(p.share).toBeNull(); // no share card from a partial report
    open();
    let last = p;
    for (let i = 0; i < 20 && !last.progress.complete; i++) {
      const next = await engine.wallet("example-basket", { snapshotId: p.snapshotId, waitMs: 2000 });
      if (!next.ok) throw new Error(next.error.message);
      expect(next.value.snapshotId).toBe(p.snapshotId);
      expect(next.value.progress.rowsDone).toBeGreaterThanOrEqual(last.progress.rowsDone);
      last = next.value;
    }
    expect(last.progress.complete).toBe(true);
    expect(summarise({ ...run, wallet: last }).wallet).toEqual((expected as ReturnType<typeof summarise>).wallet);
  });
});

describe("errors stay apart from no buyers", () => {
  it("a rate-limited quote is Not available, out of the totals, never 0", async () => {
    const jup = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
    const engine = engineWith(async (url, res) =>
      url.includes("/swap/v1/quote") && url.includes(`inputMint=${jup}`)
        ? new Response("{}", { status: 429, headers: { "retry-after": "0" } })
        : res(),
    );
    const r = await engine.wallet("example-basket", { waitMs: 20_000 });
    if (!r.ok) throw new Error(r.error.message);
    const row = r.value.holdings.find((h) => h.token.mint === jup)!;
    expect(row.status).toBe("unavailable");
    expect(row.quote).toMatchObject({ kind: "error", error: "rate_limited" });
    expect(row.sellNowUsd).toMatchObject({ value: null, reason: "rate_limited" });
    expect(row.inTotals).toBe(false);
    const ted = r.value.holdings.find((h) => h.quote.kind === "no_route")!;
    expect(ted.status).toBe("no_buyers");
    expect(ted.sellNowUsd.value).toBe(0);
    const jupHealth = r.value.sourceHealth.find((s) => s.source === "jupiter")!;
    expect(jupHealth.status).toBe("degraded");
    expect(jupHealth.rateLimited).toBe(true);
  });

  it("balances or prices that cannot be read make the whole report a 503, not a report of zeros", async () => {
    const engine = engineWith(async (url, res) =>
      url.includes("coingecko.com") ? new Response("oops", { status: 500 }) : res(),
    );
    const r = await engine.wallet("example-basket", { waitMs: 5_000 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatchObject({ code: "upstream_unavailable", source: "coingecko" });
  });
});
