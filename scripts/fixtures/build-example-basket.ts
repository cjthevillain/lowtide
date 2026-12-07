/**
 * Builds fixtures/example-basket.json, a contract-valid WalletReport for the labelled example basket, from one
 * recording under fixtures/recorded/<UTC timestamp>/ (see record-example-basket.mjs). Pure and deterministic: the
 * same recording always gives the same file, and the golden test rebuilds it to prove nobody edited a number.
 *
 *   npm run fixture:build                      newest recording
 *   npm run fixture:build -- <recording dir>   a given one
 *
 * What it does with the raw responses, and nothing more:
 *  - price and 24h change: CoinGecko on-chain simple token price; name, symbol, logo: CoinGecko tokens/multi
 *  - decimals and token program: Solana RPC (checked against CoinGecko's decimals)
 *  - sell value: the Jupiter quote for the whole example amount, USDC out x the recorded CoinGecko USDC price
 *  - exit door: the largest sampled size (1, 10, 25, 50, 100%) that keeps the 95% line, from the same recording
 *  - cross-check (the engine's v2 rule, classify.ts): CoinGecko unit price against the probe's unit price. The
 *    recording predates the $1 probe, so its probe is the smallest recorded sale (1% of the bag). On screen is always
 *    the CoinGecko price.
 * Anything the recording did not read (network fee, Token-2022 fee settings, clean-up) stays unknown, never 0.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ATTRIBUTION,
  EXAMPLE_ADDRESS,
  FRESHNESS_TTL_SEC,
  SELLS_IN_FULL_LINE,
  StatusPill,
  WalletReport,
  pctRealOf,
  type CrossCheck,
  type ExitDoor,
  type Holding,
  type QuoteOutcome,
} from "../../src/contracts";
import { compareUnitPrices, noRouteStatus } from "../../src/engine/classify";
import { withLoss } from "../../src/engine/holding";
import { insightsOf } from "../../src/engine/insights";
import { formatClockUtc, formatDateUtc } from "../../src/lib/format";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const RECORDED_DIR = path.join(root, "fixtures/recorded");
export const FIXTURE_PATH = path.join(root, "fixtures/example-basket.json");

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

type Entry = {
  request: { source: string; url: string; at: string };
  response: { status: number; body: unknown };
  error: string | null;
};
type Manifest = {
  startedAt: string;
  finishedAt: string;
  sizesPct: number[];
  slippageBps: number;
  basket: { symbol: string; mint: string; decimals: number; raw: string }[];
};
// Loose views of the response bodies we read (validated field by field below).
type Obj = Record<string, unknown>;
const obj = (v: unknown, what: string): Obj => {
  if (v && typeof v === "object" && !Array.isArray(v)) return v as Obj;
  throw new Error(`recording: ${what} is not an object`);
};
const num = (v: unknown, what: string): number => {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  if (!Number.isFinite(n)) throw new Error(`recording: ${what} is not a number`);
  return n;
};
const str = (v: unknown, what: string): string => {
  if (typeof v !== "string" || !v.trim()) throw new Error(`recording: ${what} is not a string`);
  return v;
};

/** Folder name of a recording that started at `recordedAt` (2026-12-02T18:12:19.506Z -> 2026-12-02T18-12-19Z). */
export const recordingDirFor = (recordedAt: string) =>
  path.join(RECORDED_DIR, recordedAt.replace(/\.\d+Z$/, "Z").replace(/:/g, "-"));

export function newestRecordingDir(): string {
  const dirs = fs.existsSync(RECORDED_DIR)
    ? fs
        .readdirSync(RECORDED_DIR)
        .filter((d) => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ$/.test(d))
        .sort()
    : [];
  const last = dirs.at(-1);
  if (!last) throw new Error('No recording under fixtures/recorded. Run "npm run fixture:record" first.');
  return path.join(RECORDED_DIR, last);
}

/** "2 Dec 2026, 18:12 UTC", as the header's "Recorded …", with no line break inside the date or before UTC. */
const recordedUtc = (iso: string) => `${formatDateUtc(iso).replaceAll(" ", "\u00a0")}, ${formatClockUtc(iso)}\u00a0UTC`;

export function buildExampleBasket(dir: string): WalletReport {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const manifest = read("manifest.json") as Manifest;

  // CoinGecko: prices and 24h change.
  const priceEntry = read("coingecko/simple-token-price.json") as Entry;
  if (priceEntry.response.status !== 200) throw new Error("recording: the CoinGecko price call failed");
  const priceAttrs = obj(
    obj(obj(priceEntry.response.body, "price body").data, "price data").attributes,
    "price attributes",
  );
  const prices = obj(priceAttrs.token_prices, "token_prices");
  const changes = obj(priceAttrs.h24_price_change_percentage, "h24_price_change_percentage");
  const cgPriceAt = priceEntry.request.at;
  const usdcUsd = num(prices[USDC], "USDC price");

  // CoinGecko: name, symbol, decimals, logo.
  const multiEntry = read("coingecko/tokens-multi.json") as Entry;
  if (multiEntry.response.status !== 200) throw new Error("recording: the CoinGecko tokens/multi call failed");
  const multi = (obj(multiEntry.response.body, "multi body").data as unknown[]).map((d) =>
    obj(obj(d, "multi row").attributes, "multi attributes"),
  );
  const meta = (mint: string) => {
    const m = multi.find((a) => a.address === mint);
    if (!m) throw new Error(`recording: tokens/multi has no row for ${mint}`);
    return m;
  };
  const usdcDecimals = num(meta(USDC).decimals, "USDC decimals");
  // Top pools (included with tokens/multi): the best one (largest reserve) decides Dead vs No buyers.
  const multiRows = (obj(multiEntry.response.body, "multi body").data as unknown[]).map((d) => obj(d, "multi row"));
  const included = (
    Array.isArray(obj(multiEntry.response.body, "multi body").included)
      ? (obj(multiEntry.response.body, "multi body").included as unknown[])
      : []
  ).map((p) => obj(p, "pool"));
  const bestPoolOf = (mint: string) => {
    const row = multiRows.find((r) => obj(r.attributes, "multi attributes").address === mint);
    const ids = (
      (obj(obj(row?.relationships ?? {}, "relationships").top_pools ?? { data: [] }, "top_pools").data as {
        id: string;
      }[]) ?? []
    ).map((d) => d.id);
    const pools = included
      .filter((p) => ids.includes(String(p.id)))
      .map((p) => {
        const a = obj(p.attributes, "pool attributes");
        return {
          reserveUsd: a.reserve_in_usd == null ? null : num(a.reserve_in_usd, "reserve"),
          volume24hUsd: a.volume_usd == null ? null : num(obj(a.volume_usd, "volume").h24 ?? NaN, "volume"),
        };
      });
    return pools.sort((x, y) => (y.reserveUsd ?? -1) - (x.reserveUsd ?? -1))[0] ?? null;
  };

  // Solana RPC: token program (account owner) and decimals (one byte at offset 44).
  const rpcEntry = read("solana-rpc/get-multiple-accounts.json") as Entry & {
    request: { body: { params: [string[]] } };
  };
  if (rpcEntry.response.status !== 200) throw new Error("recording: the Solana RPC call failed");
  const rpcMints = rpcEntry.request.body.params[0];
  const rpcValues = obj(obj(rpcEntry.response.body, "rpc body").result, "rpc result").value as (Obj | null)[];
  const rpcAt = rpcEntry.request.at;

  const snapshotId = `snap_example_${manifest.startedAt.replace(/\.\d+Z$/, "Z").replace(/[-:]/g, "")}`;
  const jupiterTimes: string[] = [];

  const quoteFor = (symbol: string, pct: number, mint: string, amountRaw: string): QuoteOutcome => {
    const e = read(`jupiter/quote-${symbol}-${String(pct).padStart(3, "0")}pct.json`) as Entry;
    const at = e.request.at;
    jupiterTimes.push(at);
    const body = e.response.body && typeof e.response.body === "object" ? (e.response.body as Obj) : {};
    if (e.response.status === 200 && typeof body.outAmount === "string") {
      if (body.inputMint !== mint || body.outputMint !== USDC || body.inAmount !== amountRaw)
        throw new Error(`recording: ${symbol} ${pct}% quote does not match its request`);
      const routePlan = Array.isArray(body.routePlan) ? body.routePlan : [];
      return {
        kind: "quoted",
        source: "jupiter",
        at,
        inMint: mint,
        inAmountRaw: amountRaw,
        outMint: USDC,
        outAmountRaw: body.outAmount,
        outDecimals: usdcDecimals,
        outUsd: (Number(body.outAmount) / 10 ** usdcDecimals) * usdcUsd,
        routeLegs: routePlan.length || null,
        jupiterPriceImpactPct: body.priceImpactPct == null ? null : num(body.priceImpactPct, "priceImpactPct"),
        slippageBps: num(body.slippageBps, "slippageBps"),
      };
    }
    if (e.response.status === 400 && body.errorCode === "NO_ROUTES_FOUND")
      return { kind: "no_route", source: "jupiter", at, inMint: mint, inAmountRaw: amountRaw };
    const status = e.response.status;
    return {
      kind: "error",
      source: "jupiter",
      at,
      error: status === 429 ? "rate_limited" : status === 0 ? "network" : "http_error",
      message: status ? `Jupiter answered ${status}.` : "Jupiter did not answer.",
    };
  };

  const holdings: Holding[] = manifest.basket.map((t) => {
    const m = meta(t.mint);
    const i = rpcMints.indexOf(t.mint);
    const acct = rpcValues[i];
    if (!acct) throw new Error(`recording: no RPC account for ${t.symbol}`);
    const rpcDecimals = Buffer.from(str((acct.data as unknown[])[0], "rpc data"), "base64")[0];
    if (rpcDecimals !== t.decimals || num(m.decimals, "decimals") !== t.decimals)
      throw new Error(`recording: decimals disagree for ${t.symbol}`);
    const owner = acct.owner;
    const tokenProgram = owner === SPL_TOKEN_PROGRAM ? "spl_token" : owner === TOKEN_2022_PROGRAM ? "token_2022" : null;
    if (!tokenProgram) throw new Error(`recording: ${t.symbol} is not owned by a token program`);
    const logo =
      typeof m.image_url === "string" && m.image_url.startsWith("https://") && !m.image_url.includes("missing")
        ? m.image_url
        : null;

    const priceUsd = num(prices[t.mint], `${t.symbol} price`);
    const units = (raw: string) => Number(raw) / 10 ** t.decimals;
    const onScreen = units(t.raw) * priceUsd;
    const change = changes[t.mint];

    // Quotes at every recorded size, from the same recording.
    const sized = manifest.sizesPct.map((pct) => {
      const amountRaw = ((BigInt(t.raw) * BigInt(pct)) / 100n).toString();
      const q = quoteFor(t.symbol, pct, t.mint, amountRaw);
      const screen = units(amountRaw) * priceUsd;
      return {
        pct,
        amountRaw,
        q,
        screen,
        keeps: q.kind === "quoted" ? (q.outUsd / screen) * 100 : q.kind === "no_route" ? 0 : null,
      };
    });
    const whole = sized.find((s) => s.pct === 100);
    if (!whole) throw new Error("recording: no full-size quote");
    const q = whole.q;
    const sellNow = q.kind === "quoted" ? q.outUsd : q.kind === "no_route" ? 0 : null;
    const quoteAt = q.kind === "not_quoted" ? cgPriceAt : q.at;
    const pctReal =
      sellNow === null
        ? ({ value: null, reason: "source_error", source: "jupiter" } as const)
        : pctRealOf(sellNow, onScreen, quoteAt, ["example", "coingecko", "jupiter"]);

    let status: StatusPill;
    if (q.kind === "error") status = "unavailable";
    else if (q.kind === "no_route") status = noRouteStatus(bestPoolOf(t.mint));
    else status = pctReal.value !== null && pctReal.raw >= SELLS_IN_FULL_LINE ? "sells_in_full" : "price_slips";

    // Exit door: the largest sampled size that keeps the line.
    let exitDoor: ExitDoor;
    if (sized.some((s) => s.keeps === null)) exitDoor = { kind: "unknown", reason: "source_error" };
    else if ((whole.keeps ?? 0) >= SELLS_IN_FULL_LINE) exitDoor = { kind: "whole_bag", source: "jupiter", at: quoteAt };
    else {
      const best = sized.filter((s) => s.pct < 100 && (s.keeps ?? 0) >= SELLS_IN_FULL_LINE).at(-1);
      exitDoor = best
        ? {
            kind: "part_of_bag",
            source: "jupiter",
            at: (best.q as { at: string }).at,
            measured: { amountRaw: best.amountRaw, usd: best.screen, pctOfBag: best.pct },
          }
        : { kind: "none", source: "jupiter", at: quoteAt };
    }

    // Cross-check against the smallest recorded quote (the probe of this recording).
    const small = sized[0];
    let crossCheck: CrossCheck;
    if (small && small.q.kind === "quoted") {
      crossCheck = compareUnitPrices(priceUsd, small.q.outUsd / units(small.amountRaw), small.q.at, small.screen);
    } else crossCheck = { kind: "not_checked", reason: small?.q.kind === "error" ? "source_error" : "not_applicable" };
    if (crossCheck.kind !== "agree" && crossCheck.kind !== "not_checked") {
      throw new Error(
        `${t.symbol}: the cross-check says ${crossCheck.kind}; the fixture writes no "What we see" lines for it`,
      );
    }

    const inTotals = q.kind === "quoted" || q.kind === "no_route";
    return withLoss({
      snapshotId,
      token: { mint: t.mint, symbol: str(m.symbol, "symbol"), name: str(m.name, "name"), logoUrl: logo, tokenProgram },
      amount: { raw: t.raw, decimals: t.decimals, source: "example", at: manifest.startedAt },
      priceUsd: { value: priceUsd, source: "coingecko", at: cgPriceAt },
      change24hPct:
        change == null
          ? { value: null, reason: "no_price", source: "coingecko", at: cgPriceAt }
          : { value: num(change, "change"), source: "coingecko", at: cgPriceAt },
      onScreenUsd: { value: onScreen, source: "lowtide", from: ["example", "coingecko"], at: cgPriceAt },
      sellNowUsd:
        sellNow === null
          ? { value: null, reason: "source_error", source: "jupiter", at: quoteAt }
          : { value: sellNow, source: "lowtide", from: ["jupiter", "coingecko"], at: quoteAt },
      pctReal,
      quote: q,
      crossCheck,
      screenAboveSmallSale: false,
      status,
      exitDoor,
      lookalikeOf: null,
      transferFeeBps:
        tokenProgram === "spl_token"
          ? { value: 0, source: "lowtide", from: ["solana_rpc"], at: rpcAt }
          : {
              value: null,
              reason: "not_recorded",
              source: "solana_rpc",
              note: "The recording did not read the Token-2022 fee settings.",
            },
      feesInQuote:
        q.kind === "quoted"
          ? {
              transferUsd:
                tokenProgram === "spl_token"
                  ? { value: 0, source: "lowtide", from: ["solana_rpc"], at: rpcAt }
                  : {
                      value: null,
                      reason: "not_recorded",
                      source: "solana_rpc",
                      note: "The recording did not read the Token-2022 fee settings.",
                    },
              poolUsd: {
                value: null,
                reason: "not_recorded",
                source: "coingecko",
                note: "The recording did not read the pool fees.",
              },
              poolLegs: { withFee: 0, total: q.routeLegs ?? 0 },
            }
          : null,
      frozen: false,
      inTotals,
      notInTotalsReason: inTotals ? null : "quote_failed",
      reasons: [],
    } satisfies Omit<Holding, "lostUsd">);
  });

  // Biggest gap first; unknown gaps last.
  const gapOf = (h: Holding) =>
    h.onScreenUsd.value !== null && h.sellNowUsd.value !== null ? h.onScreenUsd.value - h.sellNowUsd.value : -Infinity;
  holdings.sort((a, b) => gapOf(b) - gapOf(a));

  const inT = holdings.filter((h) => h.inTotals);
  const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const screen = sum(inT.map((h) => h.onScreenUsd.value ?? 0));
  const sell = sum(inT.map((h) => h.sellNowUsd.value ?? 0));
  const slips = sum(
    inT.filter((h) => h.quote.kind === "quoted").map((h) => (h.onScreenUsd.value ?? 0) - (h.sellNowUsd.value ?? 0)),
  );
  const noBuyers = sum(inT.filter((h) => h.quote.kind === "no_route").map((h) => h.onScreenUsd.value ?? 0));
  const sorted = [...jupiterTimes].sort();
  const quotedFrom = sorted[0] ?? null;
  const quotedTo = sorted.at(-1) ?? null;
  const totalsAt = quotedTo ?? cgPriceAt;
  const byStatus = Object.fromEntries(
    StatusPill.options.map((s) => [s, holdings.filter((h) => h.status === s).length]),
  ) as Record<StatusPill, number>;
  const notRecorded = { value: null, reason: "not_recorded" } as const;

  const report: WalletReport = {
    kind: "wallet_report",
    schemaVersion: 1,
    snapshotId,
    snapshotAt: manifest.finishedAt,
    quotedFrom,
    quotedTo,
    address: EXAMPLE_ADDRESS,
    example: {
      label: `Example basket, real quotes recorded ${recordedUtc(manifest.startedAt)}`,
      recordedAt: manifest.startedAt,
    },
    progress: { complete: true, rowsDone: holdings.length, rowsToQuote: holdings.length, pollAfterMs: null },
    freshness: {
      // A recording is older than every refresh target, so each source reads as stale; the UI shows the example label.
      coingecko: {
        source: "coingecko",
        fetchedAt: [cgPriceAt, multiEntry.request.at].sort().at(-1)!,
        targetTtlSec: FRESHNESS_TTL_SEC.coingecko,
        state: "stale",
      },
      jupiter: { source: "jupiter", fetchedAt: quotedTo, targetTtlSec: FRESHNESS_TTL_SEC.jupiter, state: "stale" },
      solana_rpc: {
        source: "solana_rpc",
        fetchedAt: rpcAt,
        targetTtlSec: FRESHNESS_TTL_SEC.solana_rpc,
        state: "stale",
      },
    },
    // The example makes no live calls, so there is no live source health to report.
    sourceHealth: [],
    totals: {
      onScreenUsd: { value: screen, source: "lowtide", from: ["example", "coingecko"], at: cgPriceAt },
      ifSoldNowUsd: { value: sell, source: "lowtide", from: ["jupiter", "coingecko"], at: totalsAt },
      pctReal: pctRealOf(sell, screen, totalsAt, ["example", "coingecko", "jupiter"]),
      gap: {
        totalUsd: { value: screen - sell, source: "lowtide", from: ["example", "coingecko", "jupiter"], at: totalsAt },
        priceSlipsUsd: { value: slips, source: "lowtide", from: ["example", "coingecko", "jupiter"], at: totalsAt },
        noBuyersUsd: { value: noBuyers, source: "lowtide", from: ["example", "coingecko", "jupiter"], at: totalsAt },
      },
      fees: {
        networkFeeLamports: { ...notRecorded, source: "solana_rpc" },
        networkFeeUsd: { ...notRecorded, source: "solana_rpc" },
        networkFeePerSaleLamports: { ...notRecorded, source: "solana_rpc" },
        networkFeePerSaleUsd: { ...notRecorded, source: "solana_rpc" },
        transferFeesUsd: {
          ...notRecorded,
          source: "solana_rpc",
          note: "The recording did not read the Token-2022 fee settings.",
        },
        poolFeesUsd: { ...notRecorded, source: "coingecko", note: "The recording did not read the pool fees." },
        poolFeeLegs: {
          withFee: 0,
          total: inT.reduce((n, h) => n + (h.feesInQuote?.poolLegs.total ?? 0), 0),
        },
        inIfSoldNow: false,
      },
      counts: { holdings: holdings.length, inTotals: inT.length, notInTotals: holdings.length - inT.length, byStatus },
    },
    partialTotals: null,
    insights: insightsOf(holdings, totalsAt, "example"),
    holdings,
    cleanup: { value: null, reason: "not_applicable", note: "The example basket has no token accounts to close." },
    unpricedAccounts: { value: null, reason: "not_applicable" },
    attribution: { ...ATTRIBUTION },
    // No `share` here: the app and landing tests clone this file and change rows and totals, and a share payload
    // must match its report. The live engine sends it; sharePayloadOf(report) builds it from this file when needed.
  };

  const parsed = WalletReport.safeParse(report);
  if (!parsed.success)
    throw new Error(
      "The built example basket breaks the contract:\n" +
        parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n"),
    );
  return parsed.data;
}

export const serialize = (r: WalletReport) => JSON.stringify(r, null, 2) + "\n";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ? path.resolve(process.argv[2]) : newestRecordingDir();
  const report = buildExampleBasket(dir);
  fs.writeFileSync(FIXTURE_PATH, serialize(report));
  const t = report.totals;
  console.log(`Wrote ${path.relative(root, FIXTURE_PATH)} from ${path.relative(root, dir)}`);
  console.log(`  ${report.example?.label}`);
  console.log(
    `  on screen ${t.onScreenUsd.value?.toFixed(2)} · if sold now ${t.ifSoldNowUsd.value?.toFixed(2)} · % real ${t.pctReal.value?.toFixed(1)}`,
  );
  for (const h of report.holdings)
    console.log(
      `  ${h.token.symbol.padEnd(9)} ${h.status.padEnd(14)} ${h.onScreenUsd.value?.toFixed(2).padStart(9)} -> ${String(h.sellNowUsd.value?.toFixed(2)).padStart(9)}  door ${h.exitDoor.kind}`,
    );
}
