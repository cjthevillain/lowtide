import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { WalletReport, findBlankLabels, findNonFinite, nearlyEqual } from "@/contracts";
import { EXAMPLE_MESSY_ADDRESS, isSolanaAddress } from "@/contracts/client";
import { EXAMPLE_MESSY_BASKET } from "@/engine/example-basket";
import {
  MESSY_FIXTURE_PATH,
  buildMessyFixture,
  messyRecordingDirFor,
  serializeFixture,
} from "../scripts/fixtures/example-messy";

const text = fs.readFileSync(MESSY_FIXTURE_PATH, "utf8");
const report = WalletReport.parse(JSON.parse(text));

describe("fixtures/example-messy.json (golden)", () => {
  it("is a contract-valid wallet report, clearly labelled as an example", () => {
    expect(report.address).toBe(EXAMPLE_MESSY_ADDRESS);
    expect(isSolanaAddress(report.address)).toBe(false);
    expect(report.example?.label).toMatch(
      /^Messy example, real quotes recorded \d{1,2}\u00a0[A-Z][a-z]{2}\u00a0\d{4}, \d\d:\d\d\u00a0UTC$/,
    );
    expect(report.progress.complete).toBe(true);
    for (const h of report.holdings) {
      expect(h.amount.source).toBe("example");
      expect(h.snapshotId).toBe(report.snapshotId);
    }
    expect(findNonFinite(report)).toEqual([]);
    expect(findBlankLabels(report)).toEqual([]);
  });

  it("is exactly what the engine makes from the raw recording (no edited numbers)", async () => {
    const dir = messyRecordingDirFor(report.example!.recordedAt!);
    expect(fs.existsSync(dir), `recording ${dir} is missing`).toBe(true);
    const misses: string[] = [];
    expect(serializeFixture(await buildMessyFixture(dir, (u) => misses.push(u)))).toBe(text);
    expect(misses).toEqual([]);
  }, 30_000);

  it("holds the basket's own tokens and example amounts", () => {
    const rows = report.holdings.map((h) => [h.token.mint, h.amount.raw]).sort();
    expect(rows).toEqual(EXAMPLE_MESSY_BASKET.map((t) => [t.mint, t.raw]).sort());
  });

  it("shows the hard cases: lookalike, no buyers, a slipping price, a full sale, a dead token and a transfer tax", () => {
    const statuses = new Set(report.holdings.map((h) => h.status));
    for (const s of ["lookalike", "no_buyers", "price_slips", "sells_in_full", "dead"] as const)
      expect(statuses, s).toContain(s);
    const taxed = report.holdings.filter((h) => (h.transferFeeBps.value ?? 0) > 0);
    expect(taxed.map((h) => h.token.symbol)).toEqual(["ZCAT"]);
    expect(taxed[0]!.reasons.some((r) => r.code === "transfer_fee")).toBe(true);
  });

  it("keeps the invariants: rows sum to the totals, the breakdown sums to the gap", () => {
    const t = report.totals;
    const inT = report.holdings.filter((h) => h.inTotals);
    const sum = (xs: (number | null)[]) => xs.reduce<number>((s, x) => s + (x ?? NaN), 0);
    expect(nearlyEqual(t.onScreenUsd.value!, sum(inT.map((h) => h.onScreenUsd.value)))).toBe(true);
    expect(nearlyEqual(t.ifSoldNowUsd.value!, sum(inT.map((h) => h.sellNowUsd.value)))).toBe(true);
    expect(nearlyEqual(t.gap.priceSlipsUsd.value! + t.gap.noBuyersUsd.value!, t.gap.totalUsd.value!)).toBe(true);
  });
});
