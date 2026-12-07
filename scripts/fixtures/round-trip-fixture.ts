/**
 * The recorded round trip (TEST ONLY, like fixtures/example-basket.json): one real "Check before you buy" answer,
 * DELIA at $100, the token and amount the landing checks. Shared by the recorder (record-round-trip.ts) and the
 * fixture test (fixtures/round-trip-check.test.ts).
 *
 *  fixtures/round-trip/<UTC stamp>/calls.json     the raw responses behind it (scrubbed like every recording)
 *  fixtures/round-trip/<UTC stamp>/manifest.json  what, when, and what the scrub removed
 *  fixtures/round-trip-check.json                 the RoundTripCheck the API answers from them
 *
 * The fixture is what /api/check's own code path (checkResult) makes from the recording, replayed on a clock frozen
 * at the recorded time with fixed randomness, so the test can rebuild it exactly. Never import it from src/: the
 * hygiene:demo-data step fails the build if its file name or snapshot id reaches .output/.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RoundTripCheck } from "../../src/contracts";
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from "../../src/engine/context";
import { createEngine, type Engine } from "../../src/engine/engine";
import { replayFetch, type Exchange } from "../../src/engine/transport";
import { checkResult } from "../../src/server/api";
import { IpRateLimiter } from "../../src/server/rate-limit";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const ROUND_TRIP_FIXTURE = path.join(root, "fixtures/round-trip-check.json");
export const ROUND_TRIP_RECORDINGS = path.join(root, "fixtures/round-trip");
/** DELIA: Token-2022, thin pool, checked at $100. */
export const ROUND_TRIP_REQUEST = { mint: "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6", usd: 100 } as const;

export type RoundTripManifest = {
  what: string;
  clockMs: number;
  startedAt: string;
  finishedAt: string;
  calls: number;
  addressesRemoved: { key: string; path: string }[];
};

/** /api/check's own code path (input checks, limits, engine), with generous limits for a script or a test. */
export async function checkVia(engine: Engine): Promise<RoundTripCheck> {
  const open = new IpRateLimiter({ capacity: 1000, refillPerSec: 1 });
  const r = await checkResult(ROUND_TRIP_REQUEST.mint, String(ROUND_TRIP_REQUEST.usd), "local", {
    engine: () => engine,
    requests: open,
    work: open,
  });
  if (!r.ok) throw new Error(`check: ${r.error.code} ${r.error.message}`);
  return r.value;
}

/** An engine answering from a recording, on a clock frozen at the recorded time, with fixed randomness. */
export function frozenReplayEngine(clockMs: number, exchanges: Exchange[], onMiss?: (url: string) => void): Engine {
  return createEngine({
    fetch: replayFetch(exchanges, onMiss),
    now: () => clockMs,
    random: () => 0.5,
    config: { coingeckoKey: "replay", offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
  });
}

export function newestRoundTripRecording(): string {
  const dirs = fs.existsSync(ROUND_TRIP_RECORDINGS)
    ? fs
        .readdirSync(ROUND_TRIP_RECORDINGS)
        .filter((d) => /^\d{4}-\d\d-\d\dT/.test(d))
        .sort()
    : [];
  if (!dirs.length)
    throw new Error(
      "No round-trip recording under fixtures/round-trip/. Run: npx tsx scripts/fixtures/record-round-trip.ts",
    );
  return path.join(ROUND_TRIP_RECORDINGS, dirs.at(-1)!);
}

export function loadRoundTripRecording(dir: string): { manifest: RoundTripManifest; exchanges: Exchange[] } {
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  return { manifest: read("manifest.json"), exchanges: read("calls.json") };
}

/** The fixture from a recording: replayed through checkResult, parsed against the contract. */
export async function buildRoundTrip(dir: string): Promise<{ check: RoundTripCheck; misses: string[] }> {
  const { manifest, exchanges } = loadRoundTripRecording(dir);
  const misses: string[] = [];
  const check = RoundTripCheck.parse(
    await checkVia(frozenReplayEngine(manifest.clockMs, exchanges, (u) => misses.push(u))),
  );
  return { check, misses };
}

export const serializeRoundTrip = (c: RoundTripCheck) => JSON.stringify(c, null, 1) + "\n";
