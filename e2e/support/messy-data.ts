/**
 * TEST DATA for the messy example basket: fixtures/example-messy.json, the engine's own report replayed from one
 * recording of real responses (scripts/fixtures/example-messy.ts). Never imported by app code, never in the build.
 */
import fs from "node:fs";
import path from "node:path";
import type { WalletReport } from "../../src/contracts";
import { EXAMPLE_MESSY_LABEL } from "../../src/engine/example-basket";
import { sharePayload, shiftTimes } from "./app-data";

export const MESSY_FIXTURE_PATH = path.join(process.cwd(), "fixtures/example-messy.json");

/** The recorded report as served for /w/example-messy (with the share payload the server adds). */
export function messyReport(): WalletReport {
  const r = JSON.parse(fs.readFileSync(MESSY_FIXTURE_PATH, "utf8")) as WalletReport;
  r.share = sharePayload(r);
  return r;
}

/** The same numbers as a live answer: the live example line, and quoted `agoSec` seconds ago. */
export function messyLive(agoSec = 5): WalletReport {
  const r = messyReport();
  r.example = { label: EXAMPLE_MESSY_LABEL, recordedAt: null };
  return shiftTimes(r, r.snapshotAt, agoSec);
}
