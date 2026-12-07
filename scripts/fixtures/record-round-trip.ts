/**
 * Records one real round trip ("Check before you buy", DELIA at $100) for tests: the raw responses go to
 * fixtures/round-trip/<UTC timestamp>/ and the RoundTripCheck to fixtures/round-trip-check.json (see
 * round-trip-fixture.ts). TEST ONLY: the landing and Check e2e serve it from route mocks to show the ready state.
 *
 *   COINGECKO_PRO_API_KEY=... npx tsx scripts/fixtures/record-round-trip.ts   (the key comes from this one command's environment)
 *   npx tsx scripts/fixtures/record-round-trip.ts --replay [dir]               rewrite the fixture from a saved recording, no calls
 *
 * About 14 calls: Solana RPC (the mint account, the epoch), CoinGecko (price, token data) and Jupiter (5 buy and 5
 * sell quotes), through /api/check's own code path. No wallet is involved. The scrub rule is the recorders' (scrub.ts).
 * The fixture is the replay at the recorded clock, so the test can rebuild it exactly; live and replay are compared.
 */
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from "../../src/engine/context";
import { createEngine } from "../../src/engine/engine";
import { recordingFetch, type Exchange } from "../../src/engine/transport";
import {
  ROUND_TRIP_FIXTURE,
  ROUND_TRIP_RECORDINGS,
  buildRoundTrip,
  checkVia,
  newestRoundTripRecording,
  serializeRoundTrip,
  type RoundTripManifest,
} from "./round-trip-fixture";
import { describeCall, scrubBody } from "./scrub";

const root = path.resolve(import.meta.dirname, "../..");
const rel = (p: string) => path.relative(root, p);

if (process.argv.includes("--replay")) {
  const dir = process.argv[process.argv.indexOf("--replay") + 1] ?? newestRoundTripRecording();
  const { check, misses } = await buildRoundTrip(dir);
  fs.writeFileSync(ROUND_TRIP_FIXTURE, serializeRoundTrip(check));
  console.log(`Rewrote ${rel(ROUND_TRIP_FIXTURE)} from ${rel(dir)} (${misses.length} replay misses).`);
  process.exit(misses.length ? 1 : 0);
}

const key = process.env.COINGECKO_PRO_API_KEY;
if (!key) {
  console.error("COINGECKO_PRO_API_KEY is not set for this command.");
  process.exit(2);
}
const listed: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(root, "scripts/ci/public-addresses.json"), "utf8"),
);

const raw: (Exchange & { url: string; requestBody: string | null })[] = [];
const clockMs = Date.now();
const startedAt = new Date(clockMs).toISOString();
const live = createEngine({
  fetch: recordingFetch(
    (u, i) => fetch(u, i),
    (e) => raw.push(e),
  ),
  config: { coingeckoKey: key, offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
});
const liveCheck = await checkVia(live);
const finishedAt = new Date().toISOString();

const removed: RoundTripManifest["addressesRemoved"] = [];
const exchanges: Exchange[] = raw.map((e) => ({
  key: e.key,
  source: e.source,
  what: describeCall(e.url, e.requestBody, listed),
  status: e.status,
  headers: e.headers,
  body: scrubBody(e.body, ["body"], e.key, listed, removed),
}));

const stamp = startedAt.replace(/\.\d+Z$/, "Z").replace(/:/g, "-");
const dir = path.join(ROUND_TRIP_RECORDINGS, stamp);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify(exchanges, null, 1) + "\n");
const manifest: RoundTripManifest = {
  what: "Raw responses behind one real round trip (Check before you buy: DELIA, $100), through /api/check. TEST ONLY. No wallet.",
  clockMs,
  startedAt,
  finishedAt,
  calls: exchanges.length,
  addressesRemoved: removed,
};
fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

const { check, misses } = await buildRoundTrip(dir);
fs.writeFileSync(ROUND_TRIP_FIXTURE, serializeRoundTrip(check));

const numbers = (c: typeof check) =>
  c.rows.map((r) => [r.putInUsd, r.buy.kind, r.sell.kind, r.backOutUsd.value, r.comesBackPct.value]);
const same = JSON.stringify(numbers(liveCheck)) === JSON.stringify(numbers(check));
console.log(
  `Recorded ${exchanges.length} calls into ${rel(dir)} (${removed.length} addresses removed, ${misses.length} replay misses).`,
);
console.log(
  same
    ? "Replay gives the same numbers as the live run."
    : "The replay differs from the live run (the fixture holds the replay).",
);
for (const r of check.rows)
  console.log(
    `  $${r.putInUsd} in: ${r.buy.kind}/${r.sell.kind}, back ${r.backOutUsd.value?.toFixed(2) ?? "not available"} (${r.comesBackPct.value?.toFixed(1) ?? "-"}%)`,
  );
process.exit(misses.length ? 1 : 0);
