/** The test data the app screen tests use must itself pass the contracts (so the screens are tested on valid input). */
import { test, expect } from "@playwright/test";
import { RoundTripCheck, TokenDetail, TokenInfo, WalletReport } from "../src/contracts";
import {
  emptyReport,
  exampleReport,
  nothingQuotedReport,
  partialReport,
  roundTrip,
  slowReport,
  tokenInfo,
  staleReport,
  statesReport,
  tokenDetail,
  v2Report,
  walletReport,
  walletWithGains,
} from "./app-data";

const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => `${i.path.join(".")}: ${i.message}`);

test.describe("app test data passes the contracts", () => {
  test.skip(({ isMobile }) => isMobile, "runs once, in the desktop project");
  const reports: [string, () => unknown][] = [
    ["example", exampleReport],
    ["wallet", () => walletReport()],
    ["states", statesReport],
    ["v2 (flagged row, lookalike of a coin with no Solana address)", v2Report],
    ["slow", slowReport],
    ["stale", staleReport],
    ["empty", emptyReport],
    ["partial (2 quoted, the rest checking)", () => partialReport(2)],
    ["partial (nothing quoted yet)", nothingQuotedReport],
    ["three tokens at or above the screen price", () => walletWithGains()],
  ];
  for (const [name, make] of reports) {
    test(`wallet report: ${name}`, () => {
      expect(issues(WalletReport.safeParse(make()))).toEqual([]);
    });
  }
  const details: [string, () => unknown][] = [
    ["example DELIA", () => tokenDetail(exampleReport(), "DELIA")],
    ["wallet DELIA", () => tokenDetail(walletReport(), "DELIA")],
    ["wallet TED (no buyers)", () => tokenDetail(walletReport(), "TED")],
    ["states JUP (not available)", () => tokenDetail(statesReport(), "JUP")],
    ["states INFINITE (lookalike)", () => tokenDetail(statesReport(), "INFINITE")],
    ["states TED (dead)", () => tokenDetail(statesReport(), "TED")],
    ["v2 INFINITE (flagged)", () => tokenDetail(v2Report(), "INFINITE")],
    ["v2 Bonk (lookalike, no Solana address)", () => tokenDetail(v2Report(), "Bonk")],
  ];
  for (const [name, make] of details) {
    test(`token detail: ${name}`, () => {
      expect(issues(TokenDetail.safeParse(make()))).toEqual([]);
    });
  }
  test("round trip", () => {
    expect(issues(RoundTripCheck.safeParse(roundTrip()))).toEqual([]);
  });
  test("token info: DELIA", () => {
    expect(issues(TokenInfo.safeParse(tokenInfo("DELIA")))).toEqual([]);
  });
});
