/**
 * "Where this data came from": the rows, status pills and meta lines, on the recorded example basket
 * (fixtures/example-basket.json) with its read times and source health changed. Test inputs, not market data.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SAME_AS_BASE_LINE, WalletReport, type SourceHealth } from "@/contracts";
import { USDC_MINT } from "@/contracts/constants";
import { FRESHNESS_TTL_SEC } from "@/contracts/rules";
import {
  EXAMPLE_RPC_NOTE,
  NOT_USED,
  USED_FOR,
  sourceMeta,
  sourcePill,
  sourcesModel,
  usedForSentence,
  worstRowFreshness,
} from "./sources";

const FIXTURE = path.resolve(import.meta.dirname, "../../../../fixtures/example-basket.json");
const example = (): WalletReport => WalletReport.parse(JSON.parse(fs.readFileSync(FIXTURE, "utf8")));
const NOW = Date.parse("2026-12-05T12:00:00Z");
const ago = (sec: number) => new Date(NOW - sec * 1000).toISOString();
const JUP_TARGET = FRESHNESS_TTL_SEC.jupiter;

/** A wallet (not the example) with every source read `sec` seconds before NOW. */
function wallet(sec = 5): WalletReport {
  const r = example();
  r.example = null;
  r.snapshotAt = ago(sec);
  for (const f of Object.values(r.freshness)) f.fetchedAt = ago(sec);
  return r;
}

const health = (h: Partial<SourceHealth> & Pick<SourceHealth, "source" | "status">): SourceHealth => ({
  checkedAt: ago(1),
  lastOkAt: ago(60),
  message: null,
  rateLimited: false,
  showingCachedFrom: null,
  ...h,
});

const row = (r: WalletReport, source: "coingecko" | "jupiter" | "solana_rpc") =>
  sourcesModel({ screen: "wallet", report: r }).rows.find((x) => x.source === source)!;

describe("status pill: health first, then freshness", () => {
  it("reads Live, Recent and Out of date against each refresh target", () => {
    const r = wallet();
    r.freshness.jupiter.fetchedAt = ago(JUP_TARGET + 1);
    r.freshness.solana_rpc.fetchedAt = ago(151);
    expect(sourcePill(row(r, "coingecko"), NOW)).toEqual({ text: "Live", tone: "up" });
    expect(sourcePill(row(r, "jupiter"), NOW)).toEqual({ text: "Recent", tone: "warn" });
    expect(sourcePill(row(r, "solana_rpc"), NOW)).toEqual({ text: "Out of date", tone: "warn" });
  });

  it("reads Recent as Live while the snapshot is younger than the server's snapshot time, like the label", () => {
    // A 21 s old snapshot whose quotes are just past their target (one served from before on a 429, say).
    const r = wallet(21);
    r.freshness.jupiter.fetchedAt = ago(JUP_TARGET + 1);
    const m = sourcesModel({ screen: "wallet", report: r });
    const jup = m.rows.find((x) => x.source === "jupiter")!;
    expect(sourcePill(jup, NOW, m.at)).toEqual({ text: "Live", tone: "up" });
    expect(sourcePill(jup, NOW + 9_000, m.at)).toEqual({ text: "Recent", tone: "warn" });
    expect(worstRowFreshness(m.rows, NOW, m.at)).toBe("live");
  });

  it("puts down, partly down and slow before freshness", () => {
    const r = wallet();
    r.sourceHealth = [
      health({ source: "coingecko", status: "slow", message: "Prices are slow right now" }),
      health({ source: "jupiter", status: "down", message: "Sell quotes are down right now" }),
      health({ source: "solana_rpc", status: "degraded", message: "Some balances failed" }),
    ];
    expect(sourcePill(row(r, "coingecko"), NOW)).toEqual({ text: "Slow right now", tone: "warn" });
    expect(sourcePill(row(r, "jupiter"), NOW)).toEqual({ text: "Down right now", tone: "down" });
    expect(sourcePill(row(r, "solana_rpc"), NOW)).toEqual({ text: "Partly down", tone: "down" });
  });
});

describe("meta line", () => {
  it("says when it was read and the refresh target, with rate limited", () => {
    const r = wallet(12);
    r.sourceHealth = [
      health({ source: "coingecko", status: "slow", message: "Prices are slow right now", rateLimited: true }),
    ];
    expect(sourceMeta(row(r, "coingecko"), NOW)).toBe("Read 12s ago · refresh target 60s · rate limited");
    expect(sourceMeta(row(r, "jupiter"), NOW)).toBe(`Read 12s ago · refresh target ${JUP_TARGET}s`);
  });

  it("gives the last quote’s age when Jupiter is down and a cached quote is shown", () => {
    const r = wallet();
    r.sourceHealth = [
      health({
        source: "jupiter",
        status: "down",
        message: "Sell quotes are down right now",
        showingCachedFrom: ago(120),
      }),
    ];
    expect(sourceMeta(row(r, "jupiter"), NOW)).toBe(`Last quote 2\u00a0min ago · refresh target ${JUP_TARGET}s`);
  });

  it("example basket: Solana RPC adds that no balances were read, and lists only what it read", () => {
    const r = wallet(10);
    r.example = { label: "Real tokens, live quotes, example amounts.", recordedAt: null };
    const rpc = row(r, "solana_rpc");
    expect(sourceMeta(rpc, NOW)).toBe(`Read 10s ago · refresh target 30s · ${EXAMPLE_RPC_NOTE}`);
    expect(rpc.usedFor).toEqual(USED_FOR.wallet.exampleRpc);
  });
});

describe("Check", () => {
  it("before a check: the lists from CoinGecko; Jupiter and Solana RPC not used yet", () => {
    const lists = {
      kind: "market_lists",
      schemaVersion: 1,
      at: ago(24),
      trending: { value: null, reason: "source_error", source: "coingecko" },
      new: { value: null, reason: "source_error", source: "coingecko" },
      sourceHealth: [],
      attribution: example().attribution,
    } as never;
    const m = sourcesModel({ screen: "check", lists, info: null, check: null });
    expect(m.rows.map((x) => sourcePill(x, NOW).text)).toEqual(["Live", "Not used yet", "Not used yet"]);
    expect(sourceMeta(m.rows[1]!, NOW)).toBe(NOT_USED.jupiter);
    expect(sourceMeta(m.rows[2]!, NOW)).toBe(NOT_USED.solana_rpc);
    expect(m.rows[0]!.usedFor).toEqual(USED_FOR.checkBefore.coingecko);
  });

  it("USDC's round trip: Jupiter was not asked, and the row says why", () => {
    const none = { value: null, reason: "not_applicable", note: SAME_AS_BASE_LINE };
    const notQuoted = { kind: "not_quoted", reason: "same_as_base" };
    const check = {
      snapshotAt: ago(5),
      token: { mint: USDC_MINT },
      rows: [{ putInUsd: 100, buy: notQuoted, sell: notQuoted, backOutUsd: none, comesBackPct: none, lossUsd: none }],
      sourceHealth: [],
    } as never;
    const jup = sourcesModel({ screen: "check", lists: null, info: null, check }).rows[1]!;
    expect(jup.readAt).toBeNull();
    expect(jup.usedFor).toEqual([]);
    expect(jup.notUsed).toBe(SAME_AS_BASE_LINE);
    // Never used for USDC, so not "yet".
    expect(sourcePill(jup, NOW).text).toBe("Not used");
  });

  it("a round trip's Jupiter time is its oldest quote, not the check's own time", () => {
    const quoted = (at: string) => ({ kind: "quoted", source: "jupiter", at });
    const check = {
      snapshotAt: ago(5),
      token: { mint: "So11111111111111111111111111111111111111112" },
      rows: [
        { putInUsd: 50, buy: quoted(ago(5)), sell: quoted(ago(5)) },
        // A quote served from before when Jupiter turned the call away.
        { putInUsd: 100, buy: quoted(ago(JUP_TARGET * 2)), sell: { kind: "not_quoted", reason: "nothing_to_sell" } },
      ],
      sourceHealth: [],
    } as never;
    const jup = sourcesModel({ screen: "check", lists: null, info: null, check }).rows[1]!;
    expect(jup.readAt).toBe(ago(JUP_TARGET * 2));
    expect(sourcePill(jup, NOW).text).toBe("Recent");
  });

  it("USDC before any round trip (Check never asks for one): known from the token info's mint", () => {
    const info = { token: { mint: USDC_MINT }, freshness: wallet().freshness, sourceHealth: [] } as never;
    const jup = sourcesModel({ screen: "check", lists: null, info, check: null }).rows[1]!;
    expect(jup.notUsed).toBe(SAME_AS_BASE_LINE);
    expect(sourcePill(jup, NOW).text).toBe("Not used");
  });
});

describe("Used here for, phone sentence", () => {
  it("lower case, acronyms kept, joined, with a full stop", () => {
    expect(usedForSentence(USED_FOR.wallet.coingecko)).toBe(
      "token prices, 24\u00a0h change, pool sizes, 24\u00a0h volume, top pool, USDC price, top 500 coins (lookalike check).",
    );
  });
});

describe("the out-of-date banner", () => {
  it("shows when the worst source is out of date", () => {
    const r = wallet(5);
    expect(worstRowFreshness(sourcesModel({ screen: "wallet", report: r }).rows, NOW)).toBe("live");
    r.freshness.coingecko.fetchedAt = ago(301);
    expect(worstRowFreshness(sourcesModel({ screen: "wallet", report: r }).rows, NOW)).toBe("stale");
  });
});
