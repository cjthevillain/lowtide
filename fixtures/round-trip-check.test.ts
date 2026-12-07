import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROUND_TRIP_ASSUMPTION_TEXT, RoundTripCheck, SnapshotId } from "@/contracts";
import {
  ROUND_TRIP_FIXTURE,
  ROUND_TRIP_REQUEST,
  buildRoundTrip,
  loadRoundTripRecording,
  newestRoundTripRecording,
} from "../scripts/fixtures/round-trip-fixture";

const text = fs.readFileSync(ROUND_TRIP_FIXTURE, "utf8");
const fixture = RoundTripCheck.parse(JSON.parse(text));
const dir = newestRoundTripRecording();

describe(`fixtures/round-trip-check.json (golden, recorded ${path.basename(dir)})`, () => {
  it("is a contract-valid round trip for the token and amount the landing checks", () => {
    expect(fixture.token.mint).toBe(ROUND_TRIP_REQUEST.mint);
    expect(fixture.selectedUsd).toBe(ROUND_TRIP_REQUEST.usd);
    expect(fixture.assumption).toBe(ROUND_TRIP_ASSUMPTION_TEXT);
    expect(SnapshotId.safeParse(fixture.snapshotId).success).toBe(true);
    expect(fixture.rows.map((r) => r.putInUsd)).toEqual([50, 100, 500, 1000]);
    // The ready state: every size was quoted both ways.
    for (const r of fixture.rows)
      expect([r.buy.kind, r.sell.kind, r.backOutUsd.value !== null]).toEqual(["quoted", "quoted", true]);
  });

  it("is exactly what /api/check makes from the raw recording (no edited numbers)", async () => {
    const { check, misses } = await buildRoundTrip(dir);
    expect(misses).toEqual([]);
    // The snapshot id carries a per-process counter; everything else must match to the byte.
    expect({ ...check, snapshotId: fixture.snapshotId }).toEqual(fixture);
  });

  it("was recorded at the time it says, from a real run with no wallet", () => {
    const { manifest, exchanges } = loadRoundTripRecording(dir);
    expect(fixture.snapshotAt).toBe(new Date(manifest.clockMs).toISOString());
    expect(exchanges.map((e) => e.source).sort()).toEqual(
      expect.arrayContaining(["coingecko", "jupiter", "solana_rpc"]),
    );
    expect(JSON.stringify(exchanges)).not.toMatch(/getTokenAccountsByOwner|getBalance/);
  });
});
