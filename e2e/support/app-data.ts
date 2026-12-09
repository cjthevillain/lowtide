/**
 * TEST DATA for the app screen tests and review screenshots. Never imported by app code, never in the build.
 *
 * Everything starts from the recorded example basket (fixtures/example-basket.json: real tokens, real CoinGecko
 * prices and real Jupiter quotes recorded on 2 Dec 2026) and the raw quotes recorded with it. Variants change that
 * data to reach each screen state (a wallet instead of the example, a failed quote, a lookalike, a slow source...).
 * Those changes are test inputs, not market data: they are labelled "test data" in every screenshot caption.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  CurvePoint,
  Holding,
  MarketLists,
  Reason,
  RoundTripCheck,
  SourceHealth,
  Tile,
  TokenDetail,
  TokenInfo,
  WalletReport,
  WatchAlert,
} from "../../src/contracts";
import type { MarketList, MarketListRow, WatchConfig, WatchState } from "../../src/contracts";
import { MarketLists as MarketListsContract, RoundTripCheck as RoundTripContract } from "../../src/contracts";
import bs58 from "bs58";
import { pctRealOf, sumKnown } from "../../src/contracts/invariants";
import { exampleFacts } from "../../src/engine/example-basket";
import { tokenChecksOf } from "../../src/engine/token-checks";
import { moneyShown } from "../../src/contracts/money-shown";
import { marketListsOf } from "../../src/engine/market-lists";
import { sharePayloadOf } from "../../src/engine/share";
import { candlesOf, listedPoolsOf, tokensMultiOf } from "../../src/engine/sources/coingecko";
import { CgPoolList, CgPoolOhlcv, CgTokensMulti } from "../../src/engine/sources/schemas";
import { pricePathOf } from "../../src/engine/price-path";
import { poolActivityOf } from "../../src/engine/token";
import { withLoss } from "../../src/engine/holding";
import { insightsOf } from "../../src/engine/insights";
import { partialTotalsOf } from "../../src/engine/report-totals";
import { TEST_WALLET } from "../../src/contracts/test-factory";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RECORDED = path.join(root, "fixtures/recorded/2026-12-02T18-12-19Z");
const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(p, "utf8")) as T;
const clone = <T>(v: T): T => structuredClone(v);

/**
 * The recorded example basket, as served for /w/example-basket. The recording leaves the share payload out; the
 * server builds it from the report, and so does this (the same rule, sharePayload below).
 */
export const exampleReport = (): WalletReport => {
  const r = readJson<WalletReport>(path.join(root, "fixtures/example-basket.json"));
  r.share = sharePayload(r);
  return r;
};

/**
 * The share payload the server sends with a report: the engine's own rule (% real rounded down, and the biggest leak
 * signed with the e2e server's test secret, which npm run e2e makes for each run).
 */
export function sharePayload(r: WalletReport): WalletReport["share"] {
  return sharePayloadOf(r, E2E_SHARE_SECRET);
}

/** The e2e server's share secret (made per run by npm run e2e; null when the tests run without it). */
export const E2E_SHARE_SECRET = process.env.E2E_SHARE_SECRET || null;

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Move every timestamp so the snapshot was put together `agoSec` seconds ago (order and gaps are kept). */
export function shiftTimes<T>(payload: T, snapshotAt: string, agoSec: number): T {
  const delta = Date.now() - agoSec * 1000 - Date.parse(snapshotAt);
  const walk = (v: unknown): unknown => {
    if (typeof v === "string" && ISO.test(v)) return new Date(Date.parse(v) + delta).toISOString();
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(payload) as T;
}

const SOL_PRICE = () => exampleReport().holdings.find((h) => h.token.symbol === "SOL")!.priceUsd.value!;
const bySymbol = (r: WalletReport, s: string) => r.holdings.find((h) => h.token.symbol === s)!;
const lowtide = (at: string, from: ("coingecko" | "jupiter" | "solana_rpc" | "example")[]) => ({
  source: "lowtide" as const,
  at,
  from,
});

/**
 * A report's On screen and If sold now as every screen prints them: each token rounded to the cent first, then added
 * up (moneyShown with the rows), so they can be a cent off the report's exact totals.
 */
export function shownTotals(r: WalletReport): { onScreen: number; ifSoldNow: number } {
  const s = moneyShown(r.totals, r.holdings);
  return { onScreen: s.onScreen!, ifSoldNow: s.ifSoldNow! };
}

/**
 * Recompute what the engine works out from the rows (the same rules the contract checks): each row's loss, the
 * totals, the running figures of a partial report and the "What we see" facts.
 */
export function retotal(r: WalletReport): WalletReport {
  const at = r.snapshotAt;
  for (const h of r.holdings) h.lostUsd = withLoss(h).lostUsd;
  const inT = r.holdings.filter((h) => h.inTotals);
  const screen = inT.reduce((s, h) => s + (h.onScreenUsd.value ?? 0), 0);
  const sell = inT.reduce((s, h) => s + (h.sellNowUsd.value ?? 0), 0);
  const noBuyers = inT.filter((h) => h.quote.kind === "no_route").reduce((s, h) => s + (h.onScreenUsd.value ?? 0), 0);
  const slips = inT
    .filter((h) => h.quote.kind === "quoted")
    .reduce((s, h) => s + (h.onScreenUsd.value! - h.sellNowUsd.value!), 0);
  const from = ["coingecko", "jupiter"] as ("coingecko" | "jupiter" | "solana_rpc" | "example")[];
  const count = (s: Holding["status"]) => r.holdings.filter((h) => h.status === s).length;
  const raw = screen > 0 ? (sell / screen) * 100 : 0;
  const quotedIn = inT.filter((h) => h.feesInQuote !== null);
  const legs = quotedIn.reduce(
    (a, h) => ({
      withFee: a.withFee + h.feesInQuote!.poolLegs.withFee,
      total: a.total + h.feesInQuote!.poolLegs.total,
    }),
    { withFee: 0, total: 0 },
  );
  const waiting = r.holdings.filter((h) => h.quote.kind === "not_quoted" && h.quote.reason === "pending").length;
  const toQuote = r.holdings.filter((h) => !(h.quote.kind === "not_quoted" && h.quote.reason !== "pending")).length;
  r.progress = {
    complete: waiting === 0,
    rowsDone: toQuote - waiting,
    rowsToQuote: toQuote,
    pollAfterMs: waiting ? 1000 : null,
  };
  // Fee totals that are known add up the quoted rows in the totals, as the server's do.
  const fees = r.totals.fees;
  const transferSum = sumKnown(quotedIn.map((h) => h.feesInQuote!.transferUsd));
  const transferFeesUsd =
    fees.transferFeesUsd.value !== null && quotedIn.length && transferSum !== null
      ? { ...fees.transferFeesUsd, value: transferSum }
      : fees.transferFeesUsd;
  const poolFeesUsd =
    fees.poolFeesUsd.value !== null
      ? { ...fees.poolFeesUsd, value: quotedIn.reduce((s, h) => s + (h.feesInQuote!.poolUsd.value ?? 0), 0) }
      : fees.poolFeesUsd;
  r.totals = {
    ...r.totals,
    fees: { ...fees, poolFeeLegs: legs, transferFeesUsd, poolFeesUsd },
    onScreenUsd: { value: screen, ...lowtide(at, from) },
    ifSoldNowUsd: { value: sell, ...lowtide(at, from) },
    pctReal:
      screen > 0
        ? { value: Math.min(raw, 100), raw, priceLag: raw > 100, ...lowtide(at, from) }
        : { value: null, reason: "not_applicable" },
    gap: {
      totalUsd: { value: screen - sell, ...lowtide(at, from) },
      priceSlipsUsd: { value: slips, ...lowtide(at, from) },
      noBuyersUsd: { value: noBuyers, ...lowtide(at, from) },
    },
    counts: {
      holdings: r.holdings.length,
      inTotals: inT.length,
      notInTotals: r.holdings.length - inT.length,
      byStatus: {
        sells_in_full: count("sells_in_full"),
        price_slips: count("price_slips"),
        no_buyers: count("no_buyers"),
        dead: count("dead"),
        lookalike: count("lookalike"),
        unavailable: count("unavailable"),
        checking: count("checking"),
        not_checked: count("not_checked"),
      },
    },
  };
  const amountSrc = r.example ? "example" : "solana_rpc";
  r.partialTotals = waiting ? partialTotalsOf(r.holdings, at, amountSrc) : null;
  r.insights = insightsOf(r.holdings, at, amountSrc);
  r.share = sharePayload(r);
  return r;
}

/**
 * The example basket as if it were a pasted wallet (TEST_WALLET, a generated key), checked `agoSec` seconds ago,
 * with three empty token accounts to clean up and a network fee estimate. Test data.
 */
export function walletReport(agoSec = 5): WalletReport {
  const r = clone(exampleReport());
  r.address = TEST_WALLET;
  r.example = null;
  r.snapshotId = "snap_e2e_wallet_0001";
  const at = r.snapshotAt;
  for (const h of r.holdings) {
    h.snapshotId = r.snapshotId;
    h.amount.source = "solana_rpc";
    h.transferFeeBps = { value: 0, source: "solana_rpc", at };
    for (const k of ["onScreenUsd", "sellNowUsd"] as const) {
      const m = h[k];
      if ("from" in m && m.from) m.from = m.from.map((s) => (s === "example" ? "solana_rpc" : s));
    }
    if (h.pctReal.value !== null) h.pctReal.from = h.pctReal.from.map((s) => (s === "example" ? "solana_rpc" : s));
  }
  // Three empty accounts, each with its measured rent: two SPL Token accounts (165 bytes) and one Token-2022 account
  // with the transfer-fee extension (182 bytes) that still holds withheld fees. Account keys are generated.
  const key = (n: number) => bs58.encode(new Uint8Array(32).fill(n));
  const jupMint = bySymbol(r, "JUP").token.mint;
  const bonkMint = bySymbol(r, "Bonk").token.mint;
  r.cleanup = {
    emptyAccounts: 3,
    frozenSkipped: 0,
    reclaimableLamports: String(2 * 2_039_280 + 2_157_600),
    source: "solana_rpc",
    at,
    accounts: [
      {
        account: key(21),
        mint: key(31),
        symbol: null,
        tokenProgram: "token_2022",
        lamports: "2157600",
        hasWithheldFees: true,
      },
      {
        account: key(22),
        mint: jupMint,
        symbol: "JUP",
        tokenProgram: "spl_token",
        lamports: "2039280",
        hasWithheldFees: false,
      },
      {
        account: key(23),
        mint: bonkMint,
        symbol: "Bonk",
        tokenProgram: "spl_token",
        lamports: "2039280",
        hasWithheldFees: false,
      },
    ],
    // The Token-2022 account still holds withheld fees, so a plain close takes the other two.
    closableAccounts: 2,
    closableLamports: String(2 * 2_039_280),
    closableUsd: { value: null, reason: "no_price", source: "coingecko", note: "SOL’s price is not known." },
  };
  // A network fee estimate of 5,000 lamports per sale, for the rows with a route.
  const routed = r.holdings.filter((h) => h.inTotals && h.quote.kind === "quoted").length;
  r.totals.fees = {
    networkFeeLamports: { value: 5000 * routed, source: "lowtide", from: ["solana_rpc"], at },
    networkFeeUsd: { value: ((5000 * routed) / 1e9) * SOL_PRICE(), ...lowtide(at, ["solana_rpc", "coingecko"]) },
    networkFeePerSaleLamports: { value: 5000, source: "lowtide", from: ["solana_rpc"], at },
    networkFeePerSaleUsd: { value: (5000 / 1e9) * SOL_PRICE(), ...lowtide(at, ["solana_rpc", "coingecko"]) },
    transferFeesUsd: { value: 0, ...lowtide(at, ["solana_rpc"]) },
    poolFeesUsd: {
      value: null,
      reason: "not_listed",
      source: "coingecko",
      note: "Already inside the sale prices. The pools these sales trade through don’t publish their fees.",
    },
    poolFeeLegs: { withFee: 0, total: 0 },
    inIfSoldNow: false,
  };
  for (const h of r.holdings) {
    if (h.feesInQuote) {
      h.feesInQuote.transferUsd = { value: 0, ...lowtide(at, ["solana_rpc", "coingecko"]) };
      h.feesInQuote.poolUsd = {
        value: null,
        reason: "not_listed",
        source: "coingecko",
        note: "Already inside the sale price. The pools it trades through don’t publish their fees.",
      };
      h.feesInQuote.poolLegs = { withFee: 0, total: h.feesInQuote.poolLegs.total };
    }
  }
  r.unpricedAccounts = { value: 0, source: "solana_rpc", at };
  // A live check reads every source while it builds the snapshot.
  for (const f of Object.values(r.freshness)) {
    f.fetchedAt = new Date(Date.parse(at) - 2000).toISOString();
    f.state = "live";
  }
  retotal(r);
  return shiftTimes(r, r.snapshotAt, agoSec);
}

/** Every row state at once: a failed quote (not in the total), a lookalike and a dead pool. Test data. */
export function statesReport(): WalletReport {
  const r = clone(walletReport(5));
  const at = r.snapshotAt;
  const jup = bySymbol(r, "JUP");
  jup.quote = {
    kind: "error",
    source: "jupiter",
    at: jup.quote.kind === "quoted" ? jup.quote.at : at,
    error: "rate_limited",
    message: "Too many requests",
  };
  jup.sellNowUsd = { value: null, reason: "rate_limited", source: "jupiter" };
  jup.pctReal = { value: null, reason: "rate_limited", source: "jupiter" };
  jup.status = "unavailable";
  jup.inTotals = false;
  jup.notInTotalsReason = "quote_failed";
  jup.exitDoor = { kind: "unknown", reason: "rate_limited" };
  jup.crossCheck = { kind: "not_checked", reason: "rate_limited" };
  jup.feesInQuote = null;

  const inf = bySymbol(r, "INFINITE");
  inf.status = "lookalike";
  inf.lookalikeOf = { mint: jup.token.mint, symbol: "JUP", name: "Jupiter" };

  const ted = bySymbol(r, "TED");
  ted.status = "dead";
  r.unpricedAccounts = { value: 2, source: "solana_rpc", at };
  return retotal(r);
}

/**
 * The engine's flagged and lookalike row states (TEST DATA, not market data): INFINITE flagged because its screen
 * price is 45% above what a $1 sale gets, and Bonk as a lookalike of a coin with no Solana address (Bitcoin), with the engine's own words.
 */
export function flaggedReport(): WalletReport {
  const r = clone(walletReport(5));
  const at = r.snapshotAt;
  const inf = bySymbol(r, "INFINITE");
  const cg = inf.priceUsd.value!;
  const probeUnit = cg / 1.45;
  inf.crossCheck = {
    kind: "screen_above",
    coingeckoUnitUsd: cg,
    smallQuoteUnitUsd: probeUnit,
    diffPct: (probeUnit / cg - 1) * 100,
    at,
    probeUsd: 1,
    abovePct: 45,
  };
  inf.screenAboveSmallSale = true;
  inf.reasons = [
    reason(
      "screen_above_sale",
      "warn",
      "The screen price is 45% higher than what even a $1 sale gets right now.",
      "jupiter",
      at,
    ),
  ];

  const bonk = bySymbol(r, "Bonk");
  bonk.status = "lookalike";
  bonk.lookalikeOf = { mint: null, symbol: "BTC", name: "Bitcoin", coingeckoId: "bitcoin" };
  bonk.reasons = [
    reason(
      "lookalike",
      "bad",
      "Same symbol as Bitcoin (BTC), a bigger coin that CoinGecko lists with no Solana address.",
      "coingecko",
      at,
    ),
  ];
  return retotal(r);
}

/** Jupiter slow: answering, but we show the last quote from 40 s ago. Test data. */
export function jupiterSlowReport(): WalletReport {
  const r = walletReport(45);
  const health: SourceHealth = {
    source: "jupiter",
    status: "slow",
    checkedAt: new Date(Date.now() - 2000).toISOString(),
    lastOkAt: r.snapshotAt,
    message: "Sell quotes are slow right now",
    rateLimited: false,
    showingCachedFrom: r.snapshotAt,
  };
  r.sourceHealth = [health];
  return r;
}

/** A row's dollar figures times `scale`, as after a price move: price, on screen, the sale, its quote, the cross-check. */
function scaleRowUsd(h: Holding, scale: number): void {
  for (const m of [h.priceUsd, h.onScreenUsd, h.sellNowUsd]) if (m.value !== null) m.value *= scale;
  if (h.quote.kind === "quoted") h.quote = { ...h.quote, outUsd: h.quote.outUsd * scale };
  const cc = h.crossCheck;
  if (cc.kind !== "not_checked")
    h.crossCheck = {
      ...cc,
      coingeckoUnitUsd: cc.coingeckoUnitUsd * scale,
      smallQuoteUnitUsd: cc.smallQuoteUnitUsd * scale,
    };
}

/**
 * A copy of row `from` standing in for another small token (TEST DATA): its own mint, name and symbol, and an amount
 * worth about `usd` on screen at the same price. Its quote sells that amount, and the sale brings back `sellPct`% of it.
 */
export function smallTokenLike(
  from: Holding,
  token: { mint: string; name: string; symbol: string },
  usd: number,
  sellPct: number,
  status: Holding["status"],
  at: string,
): Holding {
  const h = clone(from);
  const mint = token.mint as Holding["token"]["mint"];
  h.token = { ...h.token, mint, name: token.name, symbol: token.symbol, logoUrl: null };
  const price = h.priceUsd.value!;
  const raw = BigInt(Math.max(1, Math.round((usd / price) * 10 ** h.amount.decimals)));
  h.amount = { ...h.amount, raw: raw.toString() as Holding["amount"]["raw"] };
  const on = (Number(raw) / 10 ** h.amount.decimals) * price;
  const sell = (on * sellPct) / 100;
  h.onScreenUsd = { ...h.onScreenUsd, value: on } as Holding["onScreenUsd"];
  h.sellNowUsd = { ...h.sellNowUsd, value: sell } as Holding["sellNowUsd"];
  if (h.quote.kind === "quoted") h.quote = { ...h.quote, inMint: mint, inAmountRaw: h.amount.raw, outUsd: sell };
  else if (h.quote.kind === "no_route") h.quote = { ...h.quote, inMint: mint, inAmountRaw: h.amount.raw };
  h.pctReal = pctRealOf(sell, on, at);
  h.lostUsd = withLoss(h).lostUsd;
  h.status = status;
  return h;
}

/**
 * Check number `i` of the test wallet, made at `at` (its own snapshot id), with every row's price, on-screen and sell
 * value times `scale`, and every source stale so the page offers Refresh. TEST DATA for the history strip.
 */
export function walletCheckAt(i: number, at: string, scale = 1): WalletReport {
  const base = walletReport();
  const r = shiftTimes(base, base.snapshotAt, (Date.now() - Date.parse(at)) / 1000);
  r.snapshotId = `snap_e2e_hist_${String(i).padStart(4, "0")}`;
  for (const h of r.holdings) {
    h.snapshotId = r.snapshotId;
    scaleRowUsd(h, scale);
  }
  for (const f of Object.values(r.freshness)) f.state = "stale";
  return retotal(r);
}

/**
 * TEST DATA: the wallet in the example basket's shape at 22:01 UTC on 3 Dec: one dead token, two that slip, and three
 * that sell at or above the screen price. The ratios are made up (by default Bonk at 100%, Jupiter at 101%, Wrapped
 * SOL at 102% of its on-screen value), so the merged "+3" row nets a gain.
 */
export function walletWithGains(
  pcts: Record<string, number> = { Bonk: 100, JUP: 101, SOL: 102 },
  r: WalletReport = walletReport(),
): WalletReport {
  for (const h of r.holdings) {
    const pct = pcts[h.token.symbol];
    if (pct === undefined || h.onScreenUsd.value === null) continue;
    const on = h.onScreenUsd.value;
    const sell = (on * pct) / 100;
    h.sellNowUsd = { ...h.sellNowUsd, value: sell } as Holding["sellNowUsd"];
    if (h.quote.kind === "quoted") h.quote = { ...h.quote, outUsd: sell };
    h.pctReal = pctRealOf(sell, on, r.snapshotAt);
    h.status = "sells_in_full";
  }
  return retotal(r);
}

/**
 * TEST DATA: the test wallet without its no-buyers row, every token selling at `pct`% of its screen value: at 100
 * nothing is lost, past 100 the whole wallet sells above the screen price (a price lag, shown as about 100%).
 */
export function walletSellingAt(pct: number): WalletReport {
  const r = walletReport();
  r.holdings = r.holdings.filter((h) => h.quote.kind === "quoted");
  return walletWithGains(Object.fromEntries(r.holdings.map((h) => [h.token.symbol, pct])), r);
}

/**
 * TEST DATA: the wallet with two more small tokens in the merged "+5" row, made from Ted Crypto (no buyers): one with no
 * buyers, one dead, each worth a few cents on screen. With Jupiter, Bonk and Wrapped SOL selling in full, the row is
 * mostly "sell in full" with one of each kind where nothing sells. Their mints are the listed USDT mint and a
 * generated key, standing in for two small tokens.
 */
export function walletWithMixedGroup(): WalletReport {
  const r = walletReport();
  const ted = bySymbol(r, "TED");
  const small = (mint: string, name: string, status: "no_buyers" | "dead"): Holding =>
    smallTokenLike(ted, { mint, name, symbol: name.toUpperCase().slice(0, 6) }, 0.05, 0, status, r.snapshotAt);
  r.holdings.push(
    small("Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "Quiet Pool", "no_buyers"),
    small("4vJ9JU1bJJE96FWSJKvHsmmFADCg4gpZQff4P3bkLKi", "Empty Pool", "dead"),
  );
  return retotal(r);
}

/** Checked ten minutes ago: stale. Test data. */
export function staleReport(): WalletReport {
  const r = walletReport(600);
  for (const f of Object.values(r.freshness)) f.state = "stale";
  return r;
}

/**
 * The clean-up rent in dollars, at a made-up SOL price (TEST DATA): what the engine adds when SOL's CoinGecko price is
 * known, for all the empty accounts and for the ones a plain close can close.
 */
export function rentAtSolPrice(r: WalletReport, usdPerSol: number): WalletReport {
  const c = r.cleanup;
  if (!("emptyAccounts" in c)) throw new Error("the test wallet has no clean-up");
  const usd = (lamports: string) => ({
    value: (Number(lamports) / 1e9) * usdPerSol,
    ...lowtide(r.snapshotAt, ["solana_rpc", "coingecko"]),
  });
  c.reclaimableUsd = usd(c.reclaimableLamports);
  c.closableUsd = usd(c.closableLamports);
  return r;
}

/** A wallet with no tokens to price, and two empty accounts. Test data. */
export function emptyReport(): WalletReport {
  const r = walletReport(5);
  r.holdings = [];
  r.quotedFrom = null;
  r.quotedTo = null;
  r.cleanup = {
    emptyAccounts: 2,
    frozenSkipped: 0,
    reclaimableLamports: String(2 * 2_039_280),
    source: "solana_rpc",
    at: r.snapshotAt,
    closableAccounts: 2,
    closableLamports: String(2 * 2_039_280),
    closableUsd: { value: null, reason: "no_price", source: "coingecko", note: "SOL’s price is not known." },
  };
  r.totals.onScreenUsd = { value: 0, ...lowtide(r.snapshotAt, ["solana_rpc"]) };
  r.totals.ifSoldNowUsd = { value: 0, ...lowtide(r.snapshotAt, ["solana_rpc"]) };
  r.totals.pctReal = { value: null, reason: "not_applicable" };
  r.totals.gap = {
    totalUsd: { value: 0, ...lowtide(r.snapshotAt, ["solana_rpc"]) },
    priceSlipsUsd: { value: 0, ...lowtide(r.snapshotAt, ["solana_rpc"]) },
    noBuyersUsd: { value: 0, ...lowtide(r.snapshotAt, ["solana_rpc"]) },
  };
  r.totals.counts = {
    holdings: 0,
    inTotals: 0,
    notInTotals: 0,
    byStatus: {
      sells_in_full: 0,
      price_slips: 0,
      no_buyers: 0,
      dead: 0,
      lookalike: 0,
      unavailable: 0,
      checking: 0,
      not_checked: 0,
    },
  };
  r.totals.fees = {
    ...r.totals.fees,
    networkFeeLamports: { value: 0, source: "lowtide", from: ["solana_rpc"], at: r.snapshotAt },
    poolFeeLegs: { withFee: 0, total: 0 },
  };
  r.totals.fees.networkFeeUsd = { value: 0, ...lowtide(r.snapshotAt, ["solana_rpc", "coingecko"]) };
  r.progress = { complete: true, rowsDone: 0, rowsToQuote: 0, pollAfterMs: null };
  r.share = null;
  return r;
}

/**
 * A partial report, as the engine sends it while quotes are still coming in: the first `done` rows (biggest on screen
 * first) are quoted, the rest still say Checking and stay out of the totals. Test data.
 */
export function partialReport(done = 2): WalletReport {
  const r = walletReport(3);
  const order = [...r.holdings].sort((a, b) => (b.onScreenUsd.value ?? 0) - (a.onScreenUsd.value ?? 0));
  for (const h of order.slice(done)) {
    h.quote = { kind: "not_quoted", reason: "pending" };
    h.status = "checking";
    h.sellNowUsd = { value: null, reason: "pending", source: "jupiter" };
    h.pctReal = { value: null, reason: "pending" };
    h.exitDoor = { kind: "unknown", reason: "pending" };
    h.crossCheck = { kind: "not_checked", reason: "pending" };
    h.feesInQuote = null;
    h.inTotals = false;
    h.notInTotalsReason = "not_quoted";
  }
  // Quoted rows first (biggest gap first), then the rows still checking (biggest on screen first), as the engine sorts.
  const gap = (h: Holding) => (h.inTotals ? h.onScreenUsd.value! - h.sellNowUsd.value! : null);
  r.holdings.sort((a, b) => {
    const ga = gap(a);
    const gb = gap(b);
    if (ga !== null && gb !== null) return gb - ga;
    if (ga !== null) return -1;
    if (gb !== null) return 1;
    return (b.onScreenUsd.value ?? 0) - (a.onScreenUsd.value ?? 0);
  });
  const times = r.holdings
    .flatMap((h) => (h.quote.kind === "quoted" || h.quote.kind === "no_route" ? [h.quote.at] : []))
    .sort();
  r.quotedFrom = times[0] ?? null;
  r.quotedTo = times.at(-1) ?? null;
  const routed = r.holdings.filter((h) => h.inTotals && h.quote.kind === "quoted").length;
  r.totals.fees.networkFeeLamports = {
    value: 5000 * routed,
    source: "lowtide",
    from: ["solana_rpc"],
    at: r.snapshotAt,
  };
  r.totals.fees.networkFeeUsd = {
    value: ((5000 * routed) / 1e9) * SOL_PRICE(),
    ...lowtide(r.snapshotAt, ["solana_rpc", "coingecko"]),
  };
  r.totals.fees.poolFeesUsd = {
    value: null,
    reason: "pending",
    source: "coingecko",
    note: "Already inside the sale prices. The pools these sales trade through don’t publish their fees.",
  };
  return retotal(r);
}

/** A partial report with no quote in yet: every row Checking, every total still being worked out. Test data. */
export function nothingQuotedReport(): WalletReport {
  const r = partialReport(0);
  const none = { value: null, reason: "pending" as const, note: "Sell quotes are still coming in." };
  r.totals = {
    ...r.totals,
    onScreenUsd: none,
    ifSoldNowUsd: none,
    pctReal: none,
    gap: { totalUsd: none, priceSlipsUsd: none, noBuyersUsd: none },
  };
  r.totals.fees.networkFeeUsd = { value: 0, ...lowtide(r.snapshotAt, ["solana_rpc", "coingecko"]) };
  return r;
}

// ---------------------------------------------------------------- token detail from the recorded quotes

type RecordedLeg = {
  swapInfo: {
    ammKey: string;
    label: string;
    inputMint: string;
    outputMint: string;
    inAmount: string;
    outAmount: string;
  };
  percent: number | null;
};
type RecordedQuote = {
  request: { at: string };
  response: {
    status: number;
    body: {
      inAmount?: string;
      outAmount?: string;
      outputMint?: string;
      otherAmountThreshold?: string;
      slippageBps?: number;
      routePlan?: RecordedLeg[];
    };
  };
};
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Symbols the engine would know on a route: the basket's tokens, SOL and USDC. Other mints stay null. */
function symbolOf(mint: string): string | null {
  if (mint === USDC_MINT) return "USDC";
  if (mint === WSOL_MINT) return "SOL";
  return exampleReport().holdings.find((h) => h.token.mint === mint)?.token.symbol ?? null;
}
const SIZES = ["001", "010", "025", "050", "100"] as const;
type Multi = {
  response: {
    body: {
      data: {
        attributes: { symbol: string; price_usd: string; total_reserve_in_usd: string; volume_usd: { h24: string } };
      }[];
    };
  };
};
const multi = () => readJson<Multi>(path.join(RECORDED, "coingecko/tokens-multi.json")).response.body.data;
const attrsOf = (symbol: string) =>
  multi().find((d) => d.attributes.symbol.toUpperCase() === symbol.toUpperCase())!.attributes;
const usdcUsd = () => Number(attrsOf("USDC").price_usd);

function poolOf(symbol: string) {
  const a = attrsOf(symbol);
  return { reserve: Number(a.total_reserve_in_usd), volume: Number(a.volume_usd.h24) };
}

function holdersOf(symbol: string) {
  const info = readJson<{
    response: {
      body: {
        data: {
          attributes: {
            holders?: { count: number; distribution_percentage: { top_10: string } };
            developer_holding_percentage?: string;
          };
        };
      };
    };
  }>(path.join(RECORDED, `coingecko/token-info-${symbol}.json`)).response.body.data.attributes;
  return {
    count: info.holders?.count ?? null,
    top10: info.holders ? Number(info.holders.distribution_percentage.top_10) : null,
    creator: info.developer_holding_percentage ? Number(info.developer_holding_percentage) : null,
  };
}

/** The curve for one token of the basket, from its five recorded quotes (1, 10, 25, 50 and 100% of the bag). */
function curveOf(h: Holding): CurvePoint[] {
  const usdc = usdcUsd();
  const price = h.priceUsd.value!;
  return SIZES.map((s) => {
    const q = readJson<RecordedQuote>(
      path.join(RECORDED, `jupiter/quote-${h.token.symbol.toUpperCase()}-${s}pct.json`),
    );
    const pct = Number(s);
    const sizeRaw = ((BigInt(h.amount.raw) * BigInt(pct)) / 100n).toString();
    const sizeUsd = (Number(sizeRaw) / 10 ** h.amount.decimals) * price;
    const b = q.response.body;
    const ok = q.response.status === 200 && b.outAmount;
    const received = ok ? (Number(b.outAmount) / 1e6) * usdc : 0;
    // The recorded quote's own minimum out (otherAmountThreshold) and route plan, as the engine passes them on.
    const minReceived =
      ok && b.otherAmountThreshold
        ? {
            raw: b.otherAmountThreshold,
            mint: b.outputMint!,
            decimals: 6,
            usd: (Number(b.otherAmountThreshold) / 1e6) * usdc,
            slippageBps: b.slippageBps ?? 50,
          }
        : null;
    const route =
      ok && b.routePlan?.length
        ? b.routePlan.map((l) => ({
            venue: l.swapInfo.label,
            pool: l.swapInfo.ammKey,
            inMint: l.swapInfo.inputMint,
            outMint: l.swapInfo.outputMint,
            inSymbol: symbolOf(l.swapInfo.inputMint),
            outSymbol: symbolOf(l.swapInfo.outputMint),
            inAmountRaw: l.swapInfo.inAmount,
            outAmountRaw: l.swapInfo.outAmount,
            percent: l.percent,
          }))
        : null;
    return {
      sizeRaw,
      sizeUsd,
      pctOfBag: pct,
      outcome: ok ? ("quoted" as const) : ("no_route" as const),
      receivedUsd: received,
      pctReceived: (received / sizeUsd) * 100,
      at: q.request.at,
      minReceived,
      route,
    };
  });
}

const reason = (code: string, tone: Reason["tone"], text: string, source: Reason["source"], at: string): Reason => ({
  code,
  tone,
  text,
  source,
  at,
});

/** The token's own fees, as the engine sends them: one sale when the whole bag has a route. Test data. */
function rowFees(report: WalletReport, h: Holding): TokenDetail["fees"] {
  const f = report.totals.fees;
  const at = report.snapshotAt;
  const perSale = f.networkFeePerSaleLamports;
  if (!perSale || perSale.value === null) return undefined;
  const sales = h.inTotals && h.quote.kind === "quoted" ? 1 : 0;
  return {
    networkFeeLamports: { value: perSale.value * sales, source: "lowtide", from: ["solana_rpc"], at },
    networkFeeUsd: {
      value: ((perSale.value * sales) / 1e9) * SOL_PRICE(),
      ...lowtide(at, ["solana_rpc", "coingecko"]),
    },
    networkFeePerSaleLamports: perSale,
    networkFeePerSaleUsd: f.networkFeePerSaleUsd,
    transferFeesUsd: h.feesInQuote ? h.feesInQuote.transferUsd : { value: 0, ...lowtide(at, ["solana_rpc"]) },
    poolFeesUsd: h.feesInQuote ? h.feesInQuote.poolUsd : { value: 0, ...lowtide(at, ["coingecko"]) },
    poolFeeLegs: h.feesInQuote ? h.feesInQuote.poolLegs : { withFee: 0, total: 0 },
    inIfSoldNow: false,
  };
}

/** The bag-share line, never an unbounded percentage: past 100% the bag is simply bigger than the pool. */
export function bagShareWords(pct: number): string {
  if (pct > 100) return "Your bag is bigger than the whole pool.";
  return `Your bag is about ${pct < 1 ? pct.toFixed(1) : Math.round(pct)}% of the whole pool.`;
}

/** TokenDetail for one row of a report, built from the recorded quotes and CoinGecko token info. Test data. */
export function tokenDetail(report: WalletReport, symbol: string): TokenDetail {
  const h = clone(report.holdings.find((x) => x.token.symbol === symbol)!);
  const at = report.snapshotAt;
  const pool = poolOf(symbol);
  const holders = holdersOf(symbol.toUpperCase());
  const recordedCurve = curveOf(h);
  // The curve times follow the report (moved with it in walletReport).
  const shift = Date.parse(report.quotedTo ?? at) - Date.parse(exampleReport().quotedTo!);
  const points = recordedCurve.map((p) => ({ ...p, at: new Date(Date.parse(p.at) + shift).toISOString() }));
  const tiles: Tile[] = [
    {
      id: "pool_size",
      label: "Money to sell into",
      value: { value: pool.reserve, source: "coingecko", at },
      unit: "usd",
    },
    { id: "volume_24h", label: "24h volume", value: { value: pool.volume, source: "coingecko", at }, unit: "usd" },
    holders.top10 === null
      ? {
          id: "top10_holders",
          label: "Top 10 holders",
          value: { value: null, reason: "not_listed", source: "coingecko" },
          unit: "pct",
        }
      : {
          id: "top10_holders",
          label: "Top 10 holders",
          value: { value: holders.top10, source: "coingecko", at },
          unit: "pct",
        },
    holders.creator === null
      ? {
          id: "creator_share",
          label: "Creator holds",
          value: { value: null, reason: "not_listed", source: "coingecko" },
          unit: "pct",
        }
      : {
          id: "creator_share",
          label: "Creator holds",
          value: { value: holders.creator, source: "coingecko", at },
          unit: "pct",
        },
  ];
  const bagShare = h.onScreenUsd.value !== null && pool.reserve > 0 ? (h.onScreenUsd.value / pool.reserve) * 100 : null;
  // As the engine does: the row's own lines first, then the token page's.
  const reasons: Reason[] = [...h.reasons];
  if (h.quote.kind === "no_route")
    reasons.push(reason("no_route", "bad", `No route to sell ${h.token.symbol} was found.`, "jupiter", at));
  if (bagShare !== null)
    reasons.push(reason("bag_share", bagShare > 2 ? "warn" : "good", bagShareWords(bagShare), "coingecko", at));
  if (holders.top10 !== null)
    reasons.push(
      reason(
        "top10",
        holders.top10 > 50 ? "warn" : "neutral",
        `The top 10 wallets hold ${Math.round(holders.top10)}% of all tokens.`,
        "coingecko",
        at,
      ),
    );
  if (holders.count !== null)
    reasons.push(
      reason("holders", "neutral", `${holders.count.toLocaleString("en-US")} wallets hold it.`, "coingecko", at),
    );
  return {
    kind: "token_detail",
    schemaVersion: 1,
    snapshotId: report.snapshotId,
    snapshotAt: report.snapshotAt,
    address: report.address,
    example: report.example,
    token: h.token,
    holding: h,
    price: { usd: h.priceUsd, change24hPct: h.change24hPct },
    curve:
      h.quote.kind === "error"
        ? { value: null, reason: "rate_limited", source: "jupiter" }
        : { snapshotId: report.snapshotId, source: "jupiter", line: 95, points, at: report.quotedTo ?? at },
    tiles,
    reasons,
    fees: rowFees(report, h),
    poolActivity: poolActivityFor(h, at),
    freshness: report.freshness,
    sourceHealth: report.sourceHealth,
    attribution: report.attribution,
  };
}

// ---------------------------------------------------------------- token info (Check before you buy)

type RecordedPool = {
  id: string;
  attributes: {
    address: string;
    name: string;
    pool_created_at: string | null;
    reserve_in_usd: string;
    volume_usd: { h24: string };
  };
  relationships: { dex: { data: { id: string } } };
};

/**
 * TokenInfo for one basket token, as GET /api/token-info answers it, from the recorded CoinGecko answers (price,
 * 24h change, liquidity, 24h volume, the top pool CoinGecko named, the holder facts) and the verdict the engine's own
 * checks make of them. TEST DATA: the recording has no pool list page,
 * so the pool count is the pools recorded for the token.
 */
export function tokenInfo(symbol: string): TokenInfo {
  const r = exampleReport();
  const h = bySymbol(r, symbol);
  const body = readJson<{
    response: {
      body: {
        data: { attributes: { symbol: string }; relationships: { top_pools: { data: { id: string }[] } } }[];
        included: RecordedPool[];
      };
    };
  }>(path.join(RECORDED, "coingecko/tokens-multi.json")).response.body;
  const entry = body.data.find((d) => d.attributes.symbol.toUpperCase() === symbol.toUpperCase())!;
  const ids = new Set(entry.relationships.top_pools.data.map((x) => x.id));
  const at = r.snapshotAt;
  const pools = body.included.filter((p) => ids.has(p.id));
  const a = attrsOf(symbol);
  const cg = <T>(value: T) => ({ value, source: "coingecko" as const, at });
  const missing = { value: null, reason: "not_listed" as const, source: "coingecko" as const };
  const holders = holdersOf(symbol);
  const facts = exampleFacts().get(h.token.mint)!;
  const t = Date.parse(at);
  const created = pools[0]?.attributes.pool_created_at;
  const known = <V>(value: V | null) => (value === null ? null : { value, at: t });
  const checks = tokenChecksOf({
    poolAgeHours: known(created ? (t - Date.parse(created)) / 3_600_000 : null),
    change24hPct: known(h.change24hPct.value),
    top10Pct: known(holders.top10),
    creatorPct: known(holders.creator),
    lookalike: { value: null, at: t },
    transferBps: known(0),
    authorities: known({ mint: facts.mintAuthority, freeze: facts.freezeAuthority }),
  });
  return {
    kind: "token_info",
    schemaVersion: 1,
    at,
    token: h.token,
    price: { usd: h.priceUsd, change24hPct: h.change24hPct },
    pools: {
      count: cg(pools.length),
      countCapped: false,
      totalReserveUsd: cg(Number(a.total_reserve_in_usd)),
      volume24hUsd: cg(Number(a.volume_usd.h24)),
      top: pools.map((p) => ({
        address: p.attributes.address,
        name: p.attributes.name,
        dex: p.relationships.dex.data.id,
        reserveUsd: cg(Number(p.attributes.reserve_in_usd)),
        volume24hUsd: cg(Number(p.attributes.volume_usd.h24)),
        createdAt: p.attributes.pool_created_at,
        feePct: null,
      })),
    },
    lookalikeOf: null,
    transferFeeBps: { value: 0, source: "solana_rpc", at },
    holders: {
      count: holders.count === null ? missing : cg(holders.count),
      top10Pct: holders.top10 === null ? missing : cg(holders.top10),
      creatorPct: holders.creator === null ? missing : cg(holders.creator),
    },
    // The engine's own checks and lines, from the recorded facts: the largest pool's opening time, the 24h change, the
    // holder facts and the example basket's mint facts. No lookalike and no transfer fee, as the fields above say.
    reasons: checks.lines,
    verdict: { checks: checks.checks, standsOut: checks.checks.filter((c) => c.standsOut).length },
    freshness: { coingecko: r.freshness.coingecko, solana_rpc: r.freshness.solana_rpc },
    sourceHealth: [],
    attribution: r.attribution,
  };
}

// ---------------------------------------------------------------- round trip

/**
 * A round trip for DELIA at $50, $100, $500 and $1,000. TEST DATA: there is no recorded buy quote, so each row takes
 * the share kept by the recorded sell quote nearest in size (against the 1% quote) and applies it to the round trip.
 * Shape only.
 */
export function roundTrip(selectedUsd = 500): RoundTripCheck {
  const r = walletReport(5);
  const h = bySymbol(r, "DELIA");
  const curve = curveOf(h);
  const at = r.snapshotAt;
  const price = h.priceUsd.value!;
  const rows = [50, 100, 500, 1000].map((putInUsd) => {
    const nearest = curve.reduce((a, b) => (Math.abs(b.sizeUsd - putInUsd) < Math.abs(a.sizeUsd - putInUsd) ? b : a));
    // Measured against the smallest quote, so the price gap between CoinGecko and the pool is not counted as a gain.
    const keep = Math.min(1, (nearest.pctReceived ?? 0) / (curve[0]!.pctReceived ?? 100));
    const tokens = BigInt(Math.floor(((putInUsd * Math.sqrt(keep)) / price) * 10 ** h.amount.decimals));
    const back = putInUsd * keep;
    return {
      putInUsd,
      buy: {
        kind: "quoted" as const,
        source: "jupiter" as const,
        at,
        inMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        inAmountRaw: String(putInUsd * 1e6),
        outMint: h.token.mint,
        outAmountRaw: tokens.toString(),
        outDecimals: h.amount.decimals,
        outUsd: (Number(tokens) / 10 ** h.amount.decimals) * price,
        routeLegs: 2,
        jupiterPriceImpactPct: null,
        slippageBps: 50,
      },
      sell: {
        kind: "quoted" as const,
        source: "jupiter" as const,
        at,
        inMint: h.token.mint,
        inAmountRaw: tokens.toString(),
        outMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
        outAmountRaw: String(Math.floor(back * 1e6)),
        outDecimals: 6,
        outUsd: back,
        routeLegs: 2,
        jupiterPriceImpactPct: null,
        slippageBps: 50,
      },
      backOutUsd: { value: back, ...lowtide(at, ["jupiter", "coingecko"]) },
      comesBackPct: { value: keep * 100, ...lowtide(at, ["jupiter", "coingecko"]) },
      lossUsd: { value: putInUsd - back, ...lowtide(at, ["jupiter", "coingecko"]) },
    };
  });
  const pool = poolOf("DELIA");
  return {
    kind: "round_trip_check",
    schemaVersion: 1,
    snapshotId: "snap_e2e_check_0001",
    snapshotAt: at,
    token: h.token,
    assumption: "if the price stays the same",
    selectedUsd,
    rows,
    reasons: [
      reason(
        "buy_share",
        "warn",
        `A $${selectedUsd.toLocaleString("en-US")} buy is about ${((selectedUsd / pool.reserve) * 100).toFixed(1)}% of the pool.`,
        "coingecko",
        at,
      ),
    ],
    sourceHealth: [],
    attribution: r.attribution,
  };
}

/** API error bodies, as the server sends them. */
export const apiError = {
  rateLimited: {
    status: 429,
    body: { error: { code: "rate_limited", message: "Too many requests", retryAfterSec: 30 } },
  },
  jupiterDown: {
    status: 503,
    body: {
      error: { code: "upstream_unavailable", message: "Sell quotes are down", source: "jupiter", retryAfterSec: 60 },
    },
  },
  notImplemented: {
    status: 501,
    body: { error: { code: "not_implemented", message: "Not built yet", route: "/api/wallet" } },
  },
  internal: {
    status: 500,
    body: { error: { code: "internal", message: "Something went wrong on our side.", requestId: null } },
  },
  badAddress: {
    status: 400,
    body: { error: { code: "invalid_address", message: "That is not a Solana address.", field: "mint" } },
  },
  coingeckoDown: {
    status: 503,
    body: {
      error: { code: "upstream_unavailable", message: "Prices are down", source: "coingecko", retryAfterSec: 60 },
    },
  },
  tokenNotHeld: {
    status: 404,
    body: {
      error: { code: "not_found", message: "This wallet does not hold this token right now, or it has no price." },
    },
  },
  notAToken: { status: 404, body: { error: { code: "not_found", message: "That address is not a token." } } },
  pollBusy: { status: 429, body: { error: { code: "rate_limited", message: "Too many requests", retryAfterSec: 1 } } },
  notAWallet: {
    status: 422,
    body: {
      error: {
        code: "not_a_wallet",
        message: "That’s a token address, not a wallet. Paste a wallet address to see how real it is.",
        isMint: true,
      },
    },
  },
  notAWalletAccount: {
    status: 422,
    body: {
      error: { code: "not_a_wallet", message: "That’s not a wallet address. Check it and paste again.", isMint: false },
    },
  },
  tooManyAccounts: {
    status: 422,
    body: {
      error: {
        code: "too_many_accounts",
        message:
          "This wallet has 2,803 token accounts, and Lowtide reads up to 500 on the public Solana RPC. It’s a size limit, not an outage.",
        limit: 500,
        found: 2803,
      },
    },
  },
  keyMissing: {
    status: 503,
    body: {
      error: {
        code: "upstream_unavailable",
        message: "No API key is set, so prices can’t load.",
        source: "coingecko",
        retryAfterSec: null,
        keyStatus: "missing",
      },
    },
  },
  keyRejected: {
    status: 503,
    body: {
      error: {
        code: "upstream_unavailable",
        message: "CoinGecko didn’t accept the API key, so prices can’t load.",
        source: "coingecko",
        retryAfterSec: null,
        keyStatus: "rejected",
      },
    },
  },
} as const;

// ---------------------------------------------------------------- watch (TEST DATA)

const ENGINE_RECORDED = path.join(root, "fixtures/engine/2026-12-03T10-38-33Z");
const startedAt = (dir: string) => readJson<{ startedAt: string }>(path.join(dir, "manifest.json")).startedAt;
const MIN = 60_000;
const isoAt = (ms: number) => new Date(ms).toISOString();

/**
 * Alerts as the watcher (src/server/watch/rules.ts) sends them, for the test wallet, newest first. TEST DATA: the
 * watcher has not sent these. Each starts from a real reading of 2 Dec 18:12 UTC (the recorded CoinGecko pool totals,
 * the recorded screen value) and ends at a made-up later reading chosen to cross a rule's line:
 *
 *  - INFINITE, pool_emptied: its pools fall from the recorded total to under $100 (WATCH_POOL_EMPTY_USD) in 40 minutes.
 *  - DELIA, pool_down: its pools fall 52% (at least WATCH_POOL_DROP_PCT) in 25 minutes (within WATCH_POOL_WINDOW_MINUTES).
 *  - TED, no_buyers: a full sale that found a route stops finding one for two checks in a row (WATCH_CONFIRM_CHECKS).
 *
 * src/server/watch/test-alerts.test.ts replays every one of them through the watcher's own rules, so this data cannot
 * drift from what the watcher could send.
 */
export function watchAlerts(): WatchAlert[] {
  const r = exampleReport();
  const t0 = Date.parse(startedAt(RECORDED));
  const reserve = (symbol: string) => Number(attrsOf(symbol).total_reserve_in_usd);
  const pool = (
    id: string,
    symbol: string,
    kind: "pool_down" | "pool_emptied",
    minutes: number,
    to: number,
    text: string,
  ): WatchAlert => {
    const from = reserve(symbol);
    const at = isoAt(t0 + minutes * MIN);
    return {
      id,
      kind,
      example: false,
      address: TEST_WALLET,
      token: bySymbol(r, symbol).token,
      from: { value: from, source: "coingecko", at: isoAt(t0) },
      to: { value: to, source: "coingecko", at },
      changePct: (to / from - 1) * 100,
      windowMinutes: minutes,
      at,
      text,
      source: "coingecko",
    };
  };
  const ted = bySymbol(r, "TED");
  return [
    pool(
      "alert_infinite_0001",
      "INFINITE",
      "pool_emptied",
      40,
      63.4,
      "INFINITE: its pools are almost empty, from $21,476 to $63.40 in 40 minutes.",
    ),
    pool(
      "alert_delia_0001",
      "DELIA",
      "pool_down",
      25,
      6_805,
      "DELIA: the money in its pools fell 52%, from $14,091 to $6,805 in 25 minutes.",
    ),
    {
      id: "alert_ted_0001",
      kind: "no_buyers",
      example: false,
      address: TEST_WALLET,
      token: ted.token,
      // The last full sale that found a route (made up), then Jupiter's "no route" twice, 5 minutes apart.
      from: { value: 0.42, source: "lowtide", from: ["jupiter", "coingecko"], at: isoAt(t0) },
      to: { value: 0, source: "jupiter", at: isoAt(t0 + 10 * MIN) },
      changePct: null,
      windowMinutes: 10,
      at: isoAt(t0 + 10 * MIN),
      text: `TED: no buyers right now. A sale of your whole bag finds no buyer; on screen it shows $${ted.onScreenUsd.value!.toFixed(2)}.`,
      source: "jupiter",
    },
  ];
}

/** A test watchId (URL-safe, 26 characters; the server makes random ones). */
export const TEST_WATCH_ID = "testwatch-0000000000000001";
/** A test VAPID public key: 65 bytes in the shape of an uncompressed P-256 point, not a real key. */
export const TEST_VAPID_KEY = Buffer.from(new Uint8Array(65).fill(4)).toString("base64url");

export function watchConfig(push: WatchConfig["push"] = "ready"): WatchConfig {
  return { push, vapidPublicKey: push === "ready" ? TEST_VAPID_KEY : null, checkEveryMinutes: 5 };
}

/** The test wallet's watch: on, the three test alerts above, quiet hours 21:00 to 06:00 UTC. TEST DATA. */
export function watchState(over: Partial<WatchState> = {}): WatchState {
  return {
    watchId: TEST_WATCH_ID,
    subscription: {
      address: TEST_WALLET,
      enabled: true,
      rules: {
        noBuyers: true,
        poolDropsByHalf: true,
        tokensLeave: true,
        pctRealBelow: 60,
        quietHours: { from: "21:00", to: "06:00", timeZone: "UTC" },
      },
      push: "on",
    },
    alerts: watchAlerts(),
    lastCheckedAt: startedAt(ENGINE_RECORDED),
    checkEveryMinutes: 5,
    ...over,
  };
}

/**
 * Alerts about tokens leaving the test wallet, newest first. TEST DATA: the watcher has not sent these, and no token
 * left any wallet. Both start from the recorded reading of 2 Dec 18:12 UTC (the recorded balances and screen values of
 * the example basket, as in walletReport) and end at made-up later checks, 5 minutes apart:
 *
 *  - DELIA, token_left: the balances show none of it at 18:17 and 18:22 (two complete checks, WATCH_CONFIRM_CHECKS).
 *  - wallet_emptied: the five other tokens are there at 18:32 (their recorded screen values); the balances show none of
 *    them at 18:37 and 18:42. The wallet alert replaces their five token_left alerts.
 *
 * src/server/watch/test-alerts.test.ts replays both through the watcher's own rules.
 */
export function watchLeftAlerts(): WatchAlert[] {
  const r = walletReport();
  const t0 = Date.parse(startedAt(RECORDED));
  const delia = bySymbol(r, "DELIA");
  const rest = r.holdings.filter((h) => h.token.mint !== delia.token.mint);
  const restUsd = rest.reduce((sum, h) => sum + h.onScreenUsd.value!, 0);
  const both = ["solana_rpc", "coingecko"] as ("coingecko" | "solana_rpc")[];
  return [
    {
      id: "alert_wallet_empty_0001",
      kind: "wallet_emptied",
      example: false,
      address: TEST_WALLET,
      token: null,
      from: { value: restUsd, source: "lowtide", from: both, at: isoAt(t0 + 20 * MIN) },
      to: { value: 0, source: "lowtide", from: both, at: isoAt(t0 + 30 * MIN) },
      changePct: null,
      windowMinutes: 10,
      at: isoAt(t0 + 30 * MIN),
      text: "This wallet is now empty: it holds under $1 on screen. The check before it emptied found about $2,174 across 5 tokens.",
      source: "lowtide",
    },
    {
      id: "alert_delia_left_0001",
      kind: "token_left",
      example: false,
      address: TEST_WALLET,
      token: delia.token,
      from: { value: delia.onScreenUsd.value!, source: "coingecko", at: isoAt(t0) },
      to: { value: 0, source: "solana_rpc", at: isoAt(t0 + 10 * MIN) },
      changePct: null,
      windowMinutes: 10,
      at: isoAt(t0 + 10 * MIN),
      text: "DELIA left this wallet. The last check that saw it found 13M DELIA, about $1,520 on screen; now there is none.",
      source: "solana_rpc",
    },
  ];
}

/** The test wallet's watch after its tokens left (the two alerts above), with every rule on. TEST DATA. */
export function watchLeftState(over: Partial<WatchState> = {}): WatchState {
  return watchState({ alerts: watchLeftAlerts(), ...over });
}

// ---------------------------------------------------------------- pool activity and Check's market lists

/**
 * The token page's pool activity for a basket token: the engine's own reading (poolActivityOf) of the recorded
 * tokens/multi answer, its time moved to the report's. Null when the token's biggest pool is not its own (SOL). Its
 * price path is the engine's (pricePathOf) from the top pool's recorded candles, which end where the recording does,
 * moved to the report's time with the rest.
 */
export function poolActivityFor(h: Holding, at: string): TokenDetail["poolActivity"] {
  const recorded = readJson<{ request: { at: string }; response: { body: unknown } }>(
    path.join(RECORDED, "coingecko/tokens-multi.json"),
  );
  const t = tokensMultiOf(CgTokensMulti.parse(recorded.response.body), Date.parse(at)).get(h.token.mint);
  const activity = t ? poolActivityOf({ mint: h.token.mint, topPools: t.topPools }) : null;
  if (!activity) return null;
  const file = path.join(RECORDED, `coingecko/ohlcv-${h.token.symbol.toUpperCase()}.json`);
  if (!fs.existsSync(file)) return activity;
  const readAt = Date.parse(recorded.request.at);
  const candles = candlesOf(CgPoolOhlcv.parse(readJson<{ response: { body: unknown } }>(file).response.body));
  const path24 = pricePathOf({ candles, at: readAt }, h, readAt);
  return {
    ...activity,
    pricePath: path24 && shiftTimes(path24, recorded.request.at, (Date.now() - Date.parse(at)) / 1000),
  };
}

const MARKET_LISTS_DIR = path.join(root, "fixtures/market-lists/2026-12-03T21-06-18Z");

/** GET /api/market-lists as the server answers it, from the recorded trending and new pools (the engine's own filters). */
export function marketLists(): MarketLists {
  const at = Date.parse("2026-12-03T21:06:18Z");
  const list = (kind: "trending" | "new") => {
    const body = CgPoolList.parse(
      readJson<{ response: { body: unknown } }>(path.join(MARKET_LISTS_DIR, `${kind}-pools.json`)).response.body,
    );
    return { ok: true as const, value: { pools: listedPoolsOf(body), at }, at, ms: 0 };
  };
  return marketListsOf(list("trending"), list("new"), [], at);
}

/** The market lists with one list CoinGecko could not give (the card says Not available right now). */
export function marketListsDown(which: "trending" | "new" | "both" = "both"): MarketLists {
  const m = marketLists();
  const down = {
    value: null,
    reason: "source_error" as const,
    source: "coingecko" as const,
    note: "CoinGecko’s list could not be read just now.",
  };
  if (which !== "new") m.trending = down;
  if (which !== "trending") m.new = down;
  return m;
}

/**
 * The recorded lists with the flags none of their tokens had. TEST DATA: the second trending row is marked a
 * Lookalike and the third carries a 2.5% transfer fee (250 basis points); nothing else changes.
 */
export function marketListsFlagged(): MarketLists {
  const m = marketLists();
  const t = m.trending as MarketList;
  t.rows[1] = { ...t.rows[1]!, lookalike: true };
  t.rows[2] = { ...t.rows[2]!, transferFeeBps: 250 };
  return MarketListsContract.parse(m);
}

/**
 * A check of a listed token that found no route, with the engine's Dead or No buyers. TEST DATA, shape only:
 * `leg` "buy" = no route to buy (nothing to sell back); "sell" = bought, but no route sells it back (a measured 0).
 */
export function roundTripNoRoute(
  row: MarketListRow,
  status: "dead" | "no_buyers",
  leg: "buy" | "sell",
  selectedUsd = 100,
): RoundTripCheck {
  const rt = roundTrip(selectedUsd);
  const at = rt.snapshotAt;
  const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  const rows = rt.rows.map((r) => {
    if (leg === "buy") {
      const buy = {
        kind: "no_route" as const,
        source: "jupiter" as const,
        at,
        inMint: USDC,
        inAmountRaw: String(r.putInUsd * 1e6),
      };
      return {
        putInUsd: r.putInUsd,
        buy,
        sell: { kind: "not_quoted" as const, reason: "nothing_to_sell" as const },
        backOutUsd: {
          value: null,
          reason: "not_applicable" as const,
          source: "jupiter" as const,
          note: "No way to buy this token right now.",
        },
        comesBackPct: { value: null, reason: "not_applicable" as const, note: "No way to buy this token right now." },
        lossUsd: { value: null, reason: "not_applicable" as const, note: "What comes back is not known." },
      };
    }
    const bought = r.buy.kind === "quoted" ? r.buy : null;
    const sell = {
      kind: "no_route" as const,
      source: "jupiter" as const,
      at,
      inMint: row.token.mint,
      inAmountRaw: bought?.outAmountRaw ?? "1",
    };
    return {
      ...r,
      buy: bought ? { ...bought, outMint: row.token.mint } : r.buy,
      sell,
      backOutUsd: { value: 0, source: "jupiter" as const, at },
      comesBackPct: { value: 0, ...lowtide(at, ["jupiter"]) },
      lossUsd: { value: r.putInUsd, ...lowtide(at, ["jupiter"]) },
    };
  });
  const text =
    leg === "buy"
      ? "No way to buy this token right now."
      : "Nothing comes back: no buyer takes it straight back right now.";
  return RoundTripContract.parse({
    ...rt,
    token: { ...row.token, tokenProgram: "spl_token" },
    rows,
    reasons: [reason(leg === "buy" ? "no_buy_route" : "no_sell_route", "bad", text, "jupiter", at)],
    noRouteStatus: status,
  });
}

const USDC_TOKEN = {
  mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  symbol: "USDC",
  name: "USD Coin",
  logoUrl: null,
  tokenProgram: "spl_token" as const,
};

/** Check's token info for USDC: the DELIA token info under USDC's name and address. TEST DATA, shape only. */
export function tokenInfoUsdc(): TokenInfo {
  return { ...tokenInfo("DELIA"), token: USDC_TOKEN };
}

/**
 * USDC's round trip as the engine answers it: the round trip buys with USDC, so nothing is quoted (`same_as_base`) and
 * Jupiter is not asked. Its health is as after a cold start with no quote asked for. TEST DATA, shape only.
 */
export function roundTripUsdc(selectedUsd = 100): RoundTripCheck {
  const rt = roundTrip(selectedUsd);
  const at = rt.snapshotAt;
  const note = "The round trip buys with USDC, so USDC has none to check.";
  const none = { value: null, reason: "not_applicable" as const, note };
  const notQuoted = { kind: "not_quoted" as const, reason: "same_as_base" as const };
  const ok = (source: "coingecko" | "solana_rpc"): SourceHealth => ({
    source,
    status: "ok",
    checkedAt: at,
    lastOkAt: at,
    message: null,
    rateLimited: false,
    showingCachedFrom: null,
  });
  const jupiter: SourceHealth = {
    source: "jupiter",
    status: "unknown",
    checkedAt: null,
    lastOkAt: null,
    message: "Not checked yet.",
    rateLimited: false,
    showingCachedFrom: null,
  };
  return RoundTripContract.parse({
    ...rt,
    token: USDC_TOKEN,
    rows: rt.rows.map((r) => ({
      putInUsd: r.putInUsd,
      buy: notQuoted,
      sell: notQuoted,
      backOutUsd: none,
      comesBackPct: none,
      lossUsd: none,
    })),
    reasons: [],
    sourceHealth: [ok("coingecko"), jupiter, ok("solana_rpc")],
  });
}

/** A round trip whose quotes all failed just now (a 503 from Jupiter): nothing is known, never 0. TEST DATA. */
export function roundTripFailed(selectedUsd = 100): RoundTripCheck {
  const rt = roundTrip(selectedUsd);
  const at = rt.snapshotAt;
  const note = "The buy quote did not come back just now.";
  const failed = { value: null, reason: "source_error" as const, source: "jupiter" as const, note };
  return RoundTripContract.parse({
    ...rt,
    rows: rt.rows.map((r) => ({
      putInUsd: r.putInUsd,
      buy: { kind: "error", source: "jupiter", at, error: "http_error", message: "Jupiter answered 503." },
      sell: { kind: "not_quoted", reason: "nothing_to_sell" },
      backOutUsd: failed,
      comesBackPct: failed,
      lossUsd: { value: null, reason: "source_error", note: "What comes back is not known." },
    })),
    reasons: [],
  });
}

/** A round trip for any basket token (the DELIA round trip with that token's name and logo). TEST DATA. */
export function roundTripFor(mint: string, selectedUsd = 100): RoundTripCheck {
  const rt = roundTrip(selectedUsd);
  const h = walletReport(5).holdings.find((x) => x.token.mint === mint);
  if (!h) return rt;
  return { ...rt, token: h.token };
}
