/**
 * The screen tests' data must itself pass the contracts, so the screens are tested only on answers the server could
 * really send. Each builder goes through the same check the route mocks run (mock-contracts.ts), at a URL of the
 * route it stands in for. Runs in Vitest: no browser needed.
 */
import { describe, expect, it } from "vitest";
import type { MarketList } from "../../src/contracts";
import { TEST_WALLET } from "../../src/contracts/test-factory";
import {
  apiError,
  bagShareWords,
  emptyReport,
  exampleReport,
  jupiterSlowReport,
  marketLists,
  marketListsDown,
  marketListsFlagged,
  nothingQuotedReport,
  partialReport,
  roundTrip,
  roundTripFor,
  roundTripNoRoute,
  staleReport,
  statesReport,
  tokenDetail,
  tokenInfo,
  flaggedReport,
  walletCheckAt,
  walletReport,
  walletSellingAt,
  walletWithGains,
  walletWithMixedGroup,
} from "./app-data";
import { contractIssues, contractMessage, contractNameFor } from "./mock-contracts";
import { slider, sliderFees, sliderGaps } from "./sell-slider-data";
import {
  coingeckoSlowReport,
  degradedReport,
  downReport,
  keyProblemLists,
  liveExample,
  liveInfo,
  liveLists,
  liveReport,
  liveRoundTrip,
  outOfDateReport,
  recentReport,
  troubledExample,
} from "./sources-data";

const WALLET_URL = `http://127.0.0.1/api/wallet/${TEST_WALLET}`;
const TOKEN_URL = (mint: string) => `http://127.0.0.1/api/token/${mint}?address=${TEST_WALLET}`;
/** The test wallet worth about $1.09 million if sold now, as the large-value screen tests make it. */
const bigWallet = () =>
  walletCheckAt(1, new Date(Date.now() - 5000).toISOString(), 1_091_706.69 / walletReport().totals.ifSoldNowUsd.value!);
const mintOf = (symbol: string) => exampleReport().holdings.find((h) => h.token.symbol === symbol)!.token.mint;

describe("the mock check picks the contract from the URL", () => {
  it.each([
    [`/api/wallet/${TEST_WALLET}?snapshot=snap_1`, "WalletReport"],
    ["/api/wallet/example-basket", "WalletReport"],
    [`/api/token/${TEST_WALLET}?address=x`, "TokenDetail"],
    [`/api/token-info/${TEST_WALLET}`, "TokenInfo"],
    ["/api/check?mint=x&usd=100", "RoundTripCheck"],
    ["/api/market-lists", "MarketLists"],
    ["/api/watch/config", null],
  ])("%s → %s", (url, name) => {
    expect(contractNameFor(`http://127.0.0.1${url}`)).toBe(name);
  });

  it("a broken answer gets a message naming the route, the schema and the issue", () => {
    const r = walletReport();
    r.totals.onScreenUsd.value = (r.totals.onScreenUsd.value ?? 0) + 100;
    const issues = contractIssues(WALLET_URL, 200, r);
    expect(issues.join("\n")).toMatch(/totals\.onScreenUsd/);
    expect(contractMessage(WALLET_URL, 200, issues)).toMatch(
      new RegExp(`^Mocked /api/wallet/${TEST_WALLET} \\(200\\) breaks the WalletReport contract:`),
    );
  });

  it("an error needs the envelope and the status its code is sent with", () => {
    expect(contractIssues(WALLET_URL, 429, apiError.rateLimited.body)).toEqual([]);
    expect(contractIssues(WALLET_URL, 500, apiError.rateLimited.body)).toEqual([
      'status 500: the "rate_limited" error is sent with 429',
    ]);
    expect(contractIssues(WALLET_URL, 503, { message: "down" }).length).toBeGreaterThan(0);
    expect(contractIssues("http://127.0.0.1/api/nope", 200, {})).toEqual(["no contract for /api/nope"]);
  });
});

describe("wallet reports pass the contract", () => {
  const reports: [string, () => unknown][] = [
    ["example", exampleReport],
    ["wallet", () => walletReport()],
    ["states", statesReport],
    ["flagged row, lookalike of a coin with no Solana address", flaggedReport],
    ["Jupiter slow", jupiterSlowReport],
    ["stale", staleReport],
    ["empty", emptyReport],
    ["partial (2 quoted, the rest checking)", () => partialReport(2)],
    ["partial (nothing quoted yet)", nothingQuotedReport],
    ["three tokens at or above the screen price", () => walletWithGains()],
    ["a merged row with no buyers and a dead token", walletWithMixedGroup],
    [
      "a check in the history, prices 10% up",
      () => walletCheckAt(3, new Date(Date.now() - 3_600_000).toISOString(), 1.1),
    ],
    ["a million-dollar wallet", () => bigWallet()],
    ["every token selling in full", () => walletSellingAt(100)],
    ["a price lag: the whole wallet sells above the screen price", () => walletSellingAt(103.2)],
    ["sources: live", liveReport],
    ["sources: recent", recentReport],
    ["sources: out of date", outOfDateReport],
    ["sources: CoinGecko slow", coingeckoSlowReport],
    ["sources: Jupiter degraded", degradedReport],
    ["sources: Jupiter down", downReport],
    ["sources: the live example", liveExample],
    ["sources: the example with two sources in trouble", troubledExample],
    ["sell slider", () => slider().report],
    ["sell slider with gaps", () => sliderGaps().report],
    ["sell slider with fees", () => sliderFees().report],
  ];
  it.each(reports)("%s", (_, make) => {
    expect(contractIssues(WALLET_URL, 200, make())).toEqual([]);
  });
});

describe("token details pass the contract", () => {
  const details: [string, () => { token: { mint: string } }][] = [
    ["example DELIA", () => tokenDetail(exampleReport(), "DELIA")],
    ["wallet DELIA", () => tokenDetail(walletReport(), "DELIA")],
    ["wallet TED (no buyers)", () => tokenDetail(walletReport(), "TED")],
    ["states JUP (not available)", () => tokenDetail(statesReport(), "JUP")],
    ["states INFINITE (lookalike)", () => tokenDetail(statesReport(), "INFINITE")],
    ["states TED (dead)", () => tokenDetail(statesReport(), "TED")],
    ["INFINITE (flagged)", () => tokenDetail(flaggedReport(), "INFINITE")],
    ["Bonk (lookalike, no Solana address)", () => tokenDetail(flaggedReport(), "Bonk")],
    ["a million-dollar wallet's DELIA", () => tokenDetail(bigWallet(), "DELIA")],
    ["sell slider DELIA", () => slider().detail],
    ["sell slider DELIA with gaps", () => sliderGaps().detail],
    ["sell slider DELIA with fees", () => sliderFees().detail],
  ];
  it.each(details)("%s", (_, make) => {
    const d = make();
    expect(contractIssues(TOKEN_URL(d.token.mint), 200, d)).toEqual([]);
  });
});

describe("Check, token info and market lists pass the contract", () => {
  const CHECK = "http://127.0.0.1/api/check?mint=x&usd=100";
  const INFO = `http://127.0.0.1/api/token-info/${TEST_WALLET}`;
  const LISTS = "http://127.0.0.1/api/market-lists";
  const row = () => (marketListsFlagged().trending as MarketList).rows[3]!;
  const cases: [string, string, () => unknown][] = [
    ["round trip", CHECK, () => roundTrip()],
    ["round trip at $100 for DELIA", CHECK, () => roundTripFor(mintOf("DELIA"))],
    ["round trip, no route to buy", CHECK, () => roundTripNoRoute(row(), "dead", "buy")],
    ["round trip, no route to sell back", CHECK, () => roundTripNoRoute(row(), "no_buyers", "sell")],
    ["round trip quoted 6 s ago", CHECK, () => liveRoundTrip()],
    ["token info: DELIA", INFO, () => tokenInfo("DELIA")],
    ["token info read 10 s ago", INFO, () => liveInfo()],
    ["market lists", LISTS, marketLists],
    ["market lists, both down", LISTS, () => marketListsDown()],
    ["market lists, trending down", LISTS, () => marketListsDown("trending")],
    ["market lists with a flagged row", LISTS, marketListsFlagged],
    ["market lists read 24 s ago", LISTS, liveLists],
    ["market lists, no key", LISTS, () => keyProblemLists("missing")],
    ["market lists, key turned down", LISTS, () => keyProblemLists("rejected")],
  ];
  it.each(cases)("%s", (_, url, make) => {
    expect(contractIssues(url, 200, make())).toEqual([]);
  });
});

describe("error answers carry the envelope and their code's status", () => {
  it.each(Object.entries(apiError))("%s", (_, reply) => {
    expect(contractIssues(WALLET_URL, reply.status, reply.body)).toEqual([]);
  });
});

describe("the bag-share line", () => {
  it("never prints an unbounded percentage: past 100% the bag is bigger than the pool", () => {
    expect(bagShareWords(0.42)).toBe("Your bag is about 0.4% of the whole pool.");
    expect(bagShareWords(11.3)).toBe("Your bag is about 11% of the whole pool.");
    expect(bagShareWords(100)).toBe("Your bag is about 100% of the whole pool.");
    expect(bagShareWords(100.4)).toBe("Your bag is bigger than the whole pool.");
    expect(bagShareWords(109194444380)).toBe("Your bag is bigger than the whole pool.");
  });

  it("is the line a dead token's page shows, with no number in it", () => {
    const r = statesReport();
    const ted = tokenDetail(r, "TED").reasons.map((x) => x.text);
    expect(ted).toContain("Your bag is bigger than the whole pool.");
    expect(ted.join(" ")).not.toMatch(/\d{4,}%/);
  });
});
