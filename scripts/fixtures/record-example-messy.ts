/**
 * Records the messy example basket from the real sources into fixtures/messy/<UTC timestamp>/, then rebuilds
 * fixtures/example-messy.json from that recording (example-messy.ts).
 *
 *   COINGECKO_PRO_API_KEY=... npm run fixture:messy   (the key comes from this one command's environment)
 *   npm run fixture:messy -- --replay [dir]   rebuild the fixture from a saved recording, no calls
 *
 * One live report for /api/wallet/example-messy, made by the engine with its own limiters pacing every call: Solana RPC
 * (mint facts, epoch, network fee), CoinGecko (prices, token data, the coin list for lookalikes, pools) and Jupiter
 * (each row's sale and its cross-check probe). The basket holds no wallet, so no wallet address is ever asked for.
 * The calls are kept as tidy-calls.ts says (addresses that could name a person removed, the coin list cut to the
 * coins the lookalike check can touch). Numbers are never changed.
 */
import fs from "node:fs";
import path from "node:path";
import { EXAMPLE_MESSY_ADDRESS } from "../../src/contracts/constants";
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from "../../src/engine/context";
import { createEngine } from "../../src/engine/engine";
import { recordingFetch } from "../../src/engine/transport";
import {
  MESSY_FIXTURE_PATH,
  MESSY_RECORDINGS,
  buildMessyFixture,
  newestMessyRecording,
  serializeFixture,
  type MessyManifest,
} from "./example-messy";
import { tidyCalls, type RawCall } from "./tidy-calls";

const root = path.resolve(import.meta.dirname, "../..");
const rel = (p: string) => path.relative(root, p);

async function writeFixture(dir: string): Promise<void> {
  const misses: string[] = [];
  const fixture = await buildMessyFixture(dir, (u) => misses.push(u));
  fs.writeFileSync(MESSY_FIXTURE_PATH, serializeFixture(fixture));
  const t = fixture.totals;
  console.log(`Wrote ${rel(MESSY_FIXTURE_PATH)} from ${rel(dir)} (${misses.length} replay misses).`);
  for (const h of fixture.holdings)
    console.log(`  ${h.token.symbol.padEnd(7)} ${h.status.padEnd(14)} ${h.pctReal.value?.toFixed(1) ?? "n/a"}% real`);
  console.log(
    `  on screen ${t.onScreenUsd.value?.toFixed(2)} · if sold now ${t.ifSoldNowUsd.value?.toFixed(2)} · % real ${t.pctReal.value?.toFixed(1)}`,
  );
  if (misses.length) {
    console.log("Replay asked for calls that were not recorded:\n  " + misses.join("\n  "));
    process.exit(1);
  }
}

if (process.argv.includes("--replay")) {
  const dir = process.argv[process.argv.indexOf("--replay") + 1] ?? newestMessyRecording();
  await writeFixture(path.resolve(dir));
  process.exit(0);
}

const key = process.env.COINGECKO_PRO_API_KEY;
if (!key) {
  console.error("COINGECKO_PRO_API_KEY is not set for this command.");
  process.exit(2);
}
const listed: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(root, "scripts/ci/public-addresses.json"), "utf8"),
);

const raw: RawCall[] = [];
const clockMs = Date.now();
const startedAt = new Date(clockMs).toISOString();
const live = createEngine({
  fetch: recordingFetch(
    (u, i) => fetch(u, i),
    (e) => raw.push(e),
  ),
  config: { coingeckoKey: key, offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
});
const w = await live.wallet(EXAMPLE_MESSY_ADDRESS, { waitMs: 120_000 });
if (!w.ok) {
  console.error(`wallet: ${w.error.code} ${w.error.message}`);
  process.exit(1);
}
if (!w.value.progress.complete) {
  console.error("The live report did not finish within 2 minutes; nothing was saved.");
  process.exit(1);
}
const finishedAt = new Date().toISOString();

const { exchanges, filtered, removed } = tidyCalls(
  raw,
  w.value.holdings.map((h) => h.token),
  listed,
);
const dir = path.join(MESSY_RECORDINGS, startedAt.replace(/\.\d+Z$/, "Z").replace(/:/g, "-"));
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify(exchanges, null, 1) + "\n");
const manifest: MessyManifest = {
  what: "Raw responses behind the messy example basket's report (example amounts, no wallet).",
  clockMs,
  startedAt,
  finishedAt,
  calls: exchanges.length,
  filtered,
  addressesRemoved: removed,
};
fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`Recorded ${exchanges.length} calls into ${rel(dir)} (${removed.length} addresses removed).`);
for (const f of filtered) console.log("  " + f);
console.log("Live:");
for (const h of w.value.holdings)
  console.log(`  ${h.token.symbol.padEnd(7)} ${h.status.padEnd(14)} ${h.pctReal.value?.toFixed(1) ?? "n/a"}% real`);
await writeFixture(dir);
process.exit(0);
