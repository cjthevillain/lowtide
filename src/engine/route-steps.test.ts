/**
 * Route steps name their tokens by symbol wherever one is known: USDC and SOL, a token of the wallet, else the
 * symbol CoinGecko's coin list gives the mint. TEST DATA: a made-up route through real public mints.
 */
import { describe, expect, it } from "vitest";
import { testToken } from "@/contracts/test-factory";
import type { CoinIndex } from "./sources/coingecko";
import type { QuoteResult } from "./sources/jupiter";
import { WSOL_MINT } from "./sources/rpc";
import { USDC_MINT, type WalletSnapshot } from "./snapshot";
import { routeStepsOf } from "./token";

const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const HELD = testToken(2).mint;
const UNKNOWN = testToken(3).mint;

const leg = (inputMint: string, outputMint: string) => ({
  ammKey: testToken(30).mint,
  label: "Test pool",
  inputMint,
  outputMint,
  inAmount: 10n,
  outAmount: 9n,
  percent: 100,
});
const route = (legs: ReturnType<typeof leg>[]): Extract<QuoteResult, { kind: "route" }> => ({
  kind: "route",
  at: 0,
  inMint: legs[0]!.inputMint,
  outMint: legs.at(-1)!.outputMint,
  inAmount: 10n,
  outAmount: 9n,
  minOut: null,
  legs,
  priceImpactPct: null,
  slippageBps: 50,
});
const index = (entries: [string, string][]): CoinIndex => ({
  bySolanaMint: new Map(entries.map(([mint, symbol]) => [mint, { id: symbol, symbol, name: symbol }])),
  bigBySymbol: new Map(),
  bigByName: new Map(),
  at: 0,
});
const snap = (coinIndex: CoinIndex | null) =>
  ({
    coinIndex,
    rowFor: (m: string) => (m === HELD ? { token: { symbol: "TST2" } } : undefined),
  }) as unknown as WalletSnapshot;

describe("route steps (test data)", () => {
  it("say SOL → USDT, not the USDT mint, when the coin list knows it", () => {
    const steps = routeStepsOf(
      snap(index([[USDT, "usdt"]])),
      route([leg(HELD, WSOL_MINT), leg(WSOL_MINT, USDT), leg(USDT, USDC_MINT)]),
    )!;
    expect(steps.map((s) => `${s.inSymbol} → ${s.outSymbol}`)).toEqual(["TST2 → SOL", "SOL → USDT", "USDT → USDC"]);
    expect(steps.map((s) => s.venue)).toEqual(["Test pool", "Test pool", "Test pool"]);
  });

  it("keep null for a mint nobody names, and without a coin list", () => {
    expect(routeStepsOf(snap(index([])), route([leg(HELD, UNKNOWN)]))![0]!.outSymbol).toBeNull();
    expect(routeStepsOf(snap(null), route([leg(WSOL_MINT, USDT)]))![0]).toMatchObject({
      inSymbol: "SOL",
      outSymbol: null,
    });
  });
});
