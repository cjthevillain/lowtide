/**
 * Builders for unit tests ONLY. The numbers here are synthetic test inputs chosen to exercise the rules; they are not
 * market data and must never reach the UI. Real example data lives in fixtures/example-basket.json (recorded quotes).
 */
import bs58 from "bs58";
import testWallet from "./test-wallet.json" with { type: "json" };
import { ATTRIBUTION, type Freshness, type TokenRef } from "./primitives";
import { pctRealOf } from "./invariants";
import type { Holding, StatusPill, WalletReport } from "./wallet-report";

export const T0 = "2026-12-02T14:01:00.000Z";
export const T1 = "2026-12-02T14:01:30.000Z";
export const SNAP = "snap_test_000001";
/** A generated 32-byte key (all bytes 7). Not anybody's wallet. The one copy is test-wallet.json. */
export const TEST_WALLET: string = testWallet.address;
export const testMint = (n: number) => bs58.encode(new Uint8Array(32).fill(n));
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export function testToken(n: number, symbol = `TST${n}`): TokenRef {
  return { mint: testMint(n), symbol, name: `Test token ${n}`, logoUrl: null, tokenProgram: "spl_token" };
}

/** A row in the totals. `sell` null = no route. */
export function testHolding(n: number, screen: number, sell: number | null, status?: StatusPill): Holding {
  const raw = String(screen * 1_000_000); // price 1 USD, 6 decimals
  const token = testToken(n);
  const noRoute = sell === null;
  const sellUsd = sell ?? 0;
  const pct = pctRealOf(sellUsd, screen, T1);
  return {
    snapshotId: SNAP,
    token,
    amount: { raw, decimals: 6, source: "solana_rpc", at: T0 },
    priceUsd: { value: 1, source: "coingecko", at: T0 },
    change24hPct: { value: -3.5, source: "coingecko", at: T0 },
    onScreenUsd: { value: screen, source: "lowtide", from: ["solana_rpc", "coingecko"], at: T0 },
    sellNowUsd: { value: sellUsd, source: "jupiter", at: T1 },
    lostUsd: { value: screen - sellUsd, source: "lowtide", from: ["solana_rpc", "coingecko", "jupiter"], at: T1 },
    pctReal: pct,
    quote: noRoute
      ? { kind: "no_route", source: "jupiter", at: T1, inMint: token.mint, inAmountRaw: raw }
      : {
          kind: "quoted",
          source: "jupiter",
          at: T1,
          inMint: token.mint,
          inAmountRaw: raw,
          outMint: USDC,
          outAmountRaw: String(Math.round(sellUsd * 1e6)),
          outDecimals: 6,
          outUsd: sellUsd,
          routeLegs: 1,
          jupiterPriceImpactPct: null,
          slippageBps: 50,
        },
    crossCheck: { kind: "not_checked", reason: "not_requested" },
    screenAboveSmallSale: false,
    status: status ?? (noRoute ? "no_buyers" : pct.value !== null && pct.raw >= 95 ? "sells_in_full" : "price_slips"),
    exitDoor: noRoute ? { kind: "none", source: "jupiter", at: T1 } : { kind: "whole_bag", source: "jupiter", at: T1 },
    lookalikeOf: null,
    transferFeeBps: { value: 0, source: "solana_rpc", at: T0 },
    feesInQuote: noRoute
      ? null
      : {
          transferUsd: { value: 0, source: "lowtide", from: ["solana_rpc"], at: T0 },
          poolUsd: { value: null, reason: "not_listed", source: "coingecko" },
          poolLegs: { withFee: 0, total: 1 },
        },
    frozen: false,
    inTotals: true,
    notInTotalsReason: null,
    reasons: [
      { code: "pool_age", tone: "neutral", text: "The pool opened 16 hours ago.", source: "coingecko", at: T0 },
    ],
  };
}

const fresh = (source: Freshness["source"]): Freshness => ({ source, fetchedAt: T1, targetTtlSec: 60, state: "live" });

/** A consistent report: totals and breakdown computed from the rows. */
export function testReport(
  holdings: Holding[] = [testHolding(1, 100, 99), testHolding(2, 50, 30), testHolding(3, 20, null)],
): WalletReport {
  const inT = holdings.filter((h) => h.inTotals);
  const screen = inT.reduce((s, h) => s + (h.onScreenUsd.value ?? 0), 0);
  const sell = inT.reduce((s, h) => s + (h.sellNowUsd.value ?? 0), 0);
  const noBuyers = inT.filter((h) => h.quote.kind === "no_route").reduce((s, h) => s + (h.onScreenUsd.value ?? 0), 0);
  const slips = inT
    .filter((h) => h.quote.kind === "quoted")
    .reduce((s, h) => s + (h.onScreenUsd.value ?? 0) - (h.sellNowUsd.value ?? 0), 0);
  const by = (st: StatusPill) => holdings.filter((h) => h.status === st).length;
  const derived = { source: "lowtide" as const, from: ["coingecko" as const, "jupiter" as const], at: T1 };
  return {
    kind: "wallet_report",
    schemaVersion: 1,
    snapshotId: SNAP,
    snapshotAt: T1,
    quotedFrom: T1,
    quotedTo: T1,
    address: TEST_WALLET,
    example: null,
    progress: {
      complete: true,
      rowsDone: holdings.filter((h) => h.quote.kind !== "not_quoted").length,
      rowsToQuote: holdings.filter((h) => h.quote.kind !== "not_quoted").length,
      pollAfterMs: null,
    },
    freshness: { coingecko: fresh("coingecko"), jupiter: fresh("jupiter"), solana_rpc: fresh("solana_rpc") },
    sourceHealth: [],
    totals: {
      onScreenUsd: { value: screen, ...derived },
      ifSoldNowUsd: { value: sell, ...derived },
      pctReal: pctRealOf(sell, screen, T1),
      gap: {
        totalUsd: { value: screen - sell, ...derived },
        priceSlipsUsd: { value: slips, ...derived },
        noBuyersUsd: { value: noBuyers, ...derived },
      },
      fees: {
        networkFeeLamports: { value: null, reason: "not_requested" },
        networkFeeUsd: { value: null, reason: "not_requested" },
        networkFeePerSaleLamports: { value: null, reason: "not_requested" },
        networkFeePerSaleUsd: { value: null, reason: "not_requested" },
        transferFeesUsd: { value: 0, ...derived },
        poolFeesUsd: { value: null, reason: "not_listed", source: "coingecko" },
        poolFeeLegs: inT.reduce(
          (a, h) => ({
            withFee: a.withFee + (h.feesInQuote?.poolLegs.withFee ?? 0),
            total: a.total + (h.feesInQuote?.poolLegs.total ?? 0),
          }),
          { withFee: 0, total: 0 },
        ),
        inIfSoldNow: false,
      },
      counts: {
        holdings: holdings.length,
        inTotals: inT.length,
        notInTotals: holdings.length - inT.length,
        byStatus: {
          sells_in_full: by("sells_in_full"),
          price_slips: by("price_slips"),
          no_buyers: by("no_buyers"),
          dead: by("dead"),
          lookalike: by("lookalike"),
          unavailable: by("unavailable"),
          checking: by("checking"),
          not_checked: by("not_checked"),
        },
      },
    },
    partialTotals: null,
    insights: [],
    holdings,
    cleanup: {
      emptyAccounts: 3,
      frozenSkipped: 0,
      reclaimableLamports: "4541520",
      source: "solana_rpc",
      at: T0,
      closableAccounts: 3,
      closableLamports: "4541520",
      closableUsd: { value: null, reason: "no_price", source: "coingecko" },
    },
    unpricedAccounts: { value: 0, source: "solana_rpc", at: T0 },
    attribution: ATTRIBUTION,
  };
}
