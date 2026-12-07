/**
 * The messy example basket's recorded fixture, fixtures/example-messy.json: what the engine itself answers for
 * /api/wallet/example-messy when it is fed one recording of real responses (fixtures/messy/<UTC timestamp>/, made by
 * record-example-messy.ts). Shared by the recorder and the golden test (fixtures/example-messy.test.ts).
 *
 * The replay runs on a clock that stands still at the recorded start, with fixed randomness, so the same recording
 * always gives the same bytes. Two things are set after the engine, and nothing else: the snapshot id (a stable one
 * named after the recording), and the example line, which says when its quotes were recorded.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WalletReport } from "../../src/contracts";
import { EXAMPLE_MESSY_ADDRESS } from "../../src/contracts/constants";
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from "../../src/engine/context";
import { createEngine } from "../../src/engine/engine";
import { replayFetch, type Exchange } from "../../src/engine/transport";
import { formatClockUtc, formatDateUtc } from "../../src/lib/format";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const MESSY_RECORDINGS = path.join(root, "fixtures/messy");
export const MESSY_FIXTURE_PATH = path.join(root, "fixtures/example-messy.json");

export type MessyManifest = {
  what: string;
  clockMs: number;
  startedAt: string;
  finishedAt: string;
  calls: number;
  filtered: string[];
  addressesRemoved: { key: string; path: string }[];
};

export function newestMessyRecording(): string {
  const dirs = fs.existsSync(MESSY_RECORDINGS)
    ? fs
        .readdirSync(MESSY_RECORDINGS)
        .filter((d) => /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ$/.test(d))
        .sort()
    : [];
  const last = dirs.at(-1);
  if (!last)
    throw new Error("No recording under fixtures/messy. Run: npx tsx scripts/fixtures/record-example-messy.ts");
  return path.join(MESSY_RECORDINGS, last);
}

/** Folder name of the recording behind a fixture recorded at `recordedAt`. */
export const messyRecordingDirFor = (recordedAt: string) =>
  path.join(MESSY_RECORDINGS, recordedAt.replace(/\.\d+Z$/, "Z").replace(/:/g, "-"));

export function loadMessyRecording(dir: string): { manifest: MessyManifest; exchanges: Exchange[] } {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  return { manifest: read("manifest.json"), exchanges: read("calls.json") };
}

/** "7 Dec 2026, 11:02 UTC", with no line break inside the date or before UTC. */
const recordedUtc = (iso: string) => `${formatDateUtc(iso).replaceAll(" ", "\u00a0")}, ${formatClockUtc(iso)}\u00a0UTC`;

/** The engine's report for the messy basket, from a recording, on a clock that stands still at its start. */
export async function replayMessy(
  clockMs: number,
  exchanges: Exchange[],
  onMiss?: (url: string) => void,
): Promise<WalletReport> {
  const engine = createEngine({
    fetch: replayFetch(exchanges, onMiss),
    now: () => clockMs,
    random: () => 0.5,
    config: { coingeckoKey: "replay", offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
  });
  const w = await engine.wallet(EXAMPLE_MESSY_ADDRESS, { waitMs: 60_000 });
  if (!w.ok) throw new Error(`wallet: ${w.error.code} ${w.error.message}`);
  return w.value;
}

/** The fixture: the replayed report with a stable snapshot id and the recorded example line. */
export async function buildMessyFixture(dir: string, onMiss?: (url: string) => void): Promise<WalletReport> {
  const { manifest, exchanges } = loadMessyRecording(dir);
  const report = await replayMessy(manifest.clockMs, exchanges, onMiss);
  const stableId = `snap_messy_${manifest.startedAt.replace(/\.\d+Z$/, "Z").replace(/[-:]/g, "")}`;
  const text = JSON.stringify(report).replaceAll(report.snapshotId, stableId);
  const fixture = JSON.parse(text) as WalletReport;
  fixture.example = {
    label: `Messy example, real quotes recorded ${recordedUtc(manifest.startedAt)}`,
    recordedAt: manifest.startedAt,
  };
  return WalletReport.parse(fixture);
}

export const serializeFixture = (r: WalletReport) => JSON.stringify(r, null, 2) + "\n";
