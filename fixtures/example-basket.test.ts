import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { EXAMPLE_ADDRESS, WalletReport, nearlyEqual } from "@/contracts";
import { isSolanaAddress } from "@/contracts/client";
import { FIXTURE_PATH, buildExampleBasket, recordingDirFor, serialize } from "../scripts/fixtures/build-example-basket";

const text = fs.readFileSync(FIXTURE_PATH, "utf8");
const report = WalletReport.parse(JSON.parse(text));

describe("fixtures/example-basket.json (golden)", () => {
  it("is a contract-valid wallet report, clearly labelled as an example", () => {
    expect(report.address).toBe(EXAMPLE_ADDRESS);
    expect(isSolanaAddress(report.address)).toBe(false);
    expect(report.example?.label).toMatch(
      /^Example basket, real quotes recorded \d{1,2}\u00a0[A-Z][a-z]{2}\u00a0\d{4}, \d\d:\d\d\u00a0UTC$/,
    );
    expect(report.holdings.length).toBeGreaterThanOrEqual(5);
    for (const h of report.holdings) {
      expect(h.amount.source).toBe("example");
      expect(h.snapshotId).toBe(report.snapshotId);
    }
  });

  it("is exactly what the builder makes from the raw recording (no edited numbers)", () => {
    const dir = recordingDirFor(report.example!.recordedAt!);
    expect(fs.existsSync(dir), `recording ${dir} is missing`).toBe(true);
    expect(serialize(buildExampleBasket(dir))).toBe(text);
  });

  it("keeps the invariants: rows sum to the totals, the breakdown sums to the gap", () => {
    const t = report.totals;
    const inT = report.holdings.filter((h) => h.inTotals);
    const sum = (xs: (number | null)[]) => xs.reduce<number>((s, x) => s + (x ?? NaN), 0);
    expect(nearlyEqual(t.onScreenUsd.value!, sum(inT.map((h) => h.onScreenUsd.value)))).toBe(true);
    expect(nearlyEqual(t.ifSoldNowUsd.value!, sum(inT.map((h) => h.sellNowUsd.value)))).toBe(true);
    expect(nearlyEqual(t.gap.priceSlipsUsd.value! + t.gap.noBuyersUsd.value!, t.gap.totalUsd.value!)).toBe(true);
  });

  it("spans liquid to illiquid, and keeps no route apart from errors", () => {
    const statuses = new Set(report.holdings.map((h) => h.status));
    expect(statuses.has("sells_in_full")).toBe(true);
    for (const h of report.holdings) {
      if (h.quote.kind === "no_route") expect([h.status, h.sellNowUsd.value]).toEqual(["no_buyers", 0]);
      if (h.quote.kind === "error")
        expect([h.status, h.inTotals, h.sellNowUsd.value]).toEqual(["unavailable", false, null]);
    }
  });

  it("leaves what the recording did not read unknown, never 0", () => {
    expect(report.totals.fees.networkFeeUsd).toMatchObject({ value: null, reason: "not_recorded" });
    expect(report.cleanup).toMatchObject({ value: null });
    for (const h of report.holdings.filter((x) => x.token.tokenProgram === "token_2022"))
      expect(h.transferFeeBps.value).toBeNull();
  });
});
