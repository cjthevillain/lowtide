/**
 * Adds the CoinGecko calls a saved engine recording lacks, after the engine learned to ask for more, without
 * re-recording the rest (the recorded numbers stay as they are):
 *
 *   COINGECKO_PRO_API_KEY=... npx tsx scripts/fixtures/record-engine-misses.ts [dir]   (default: the newest recording)
 *
 * It replays the golden run at the recorded clock, collects every CoinGecko call the replay asked for and did not
 * find, and records each one live, one every 1.5 seconds. A pool's candles (pools/{pool}/ohlcv) are asked with
 * before_timestamp set to the recorded clock, so they end where the recording does; any other call answers as of
 * today, and the manifest says which calls were added and when. Bodies get the recorder's address rule
 * (scrub.ts). Then expected.json is rewritten from the replay. The key is sent as a header only and never printed.
 */
import fs from "node:fs";
import path from "node:path";
import { requestKey, type Exchange } from "../../src/engine/transport";
import { loadEngineRecording, newestEngineRecording, replayEngine, runGolden, summarise } from "./engine-golden";
import { describeCall, scrubBody, type Removed } from "./scrub";

const key = process.env.COINGECKO_PRO_API_KEY;
if (!key) {
  console.error("COINGECKO_PRO_API_KEY is not set for this command.");
  process.exit(2);
}
const root = path.resolve(import.meta.dirname, "../..");
const dir = process.argv[2] ? path.resolve(process.argv[2]) : newestEngineRecording();
const listed: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(root, "scripts/ci/public-addresses.json"), "utf8"),
);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const { manifest, exchanges } = loadEngineRecording(dir);
const removed: Removed[] = [];
const added: string[] = [];

/** One missed call, live: the candles end at the recorded clock; 429s back off (2 s, 4 s, 8 s). */
async function recordLive(url: string): Promise<Exchange> {
  const live = url.includes("/ohlcv/") ? `${url}&before_timestamp=${Math.floor(manifest.clockMs / 1000)}` : url;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(live, {
      headers: { accept: "application/json", "x-cg-pro-api-key": key! },
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    if (res.status === 429 && attempt <= 3) {
      await sleep(2000 * 2 ** (attempt - 1));
      continue;
    }
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // keep text
    }
    const k = requestKey(url);
    const headers = Object.fromEntries(
      ["content-type", "retry-after"].filter((h) => res.headers.has(h)).map((h) => [h, res.headers.get(h)!]),
    );
    const what = describeCall(url, null, listed);
    added.push(
      `${what} (status ${res.status}, recorded ${new Date().toISOString()}${live !== url ? ", candles before the recorded clock" : ""})`,
    );
    return {
      key: k,
      source: "coingecko",
      what,
      status: res.status,
      headers,
      body: scrubBody(body, ["body"], k, listed, removed),
    };
  }
}

for (let round = 1; round <= 3; round++) {
  const misses = new Set<string>();
  await runGolden(replayEngine(manifest.clockMs, exchanges, (u) => misses.add(u)));
  const todo = [...misses].filter((u) => u.includes("coingecko.com"));
  const other = [...misses].filter((u) => !u.includes("coingecko.com"));
  if (other.length) {
    console.error(`The replay also misses ${other.length} call(s) that are not CoinGecko's; re-record instead.`);
    process.exit(1);
  }
  if (!todo.length) break;
  for (const url of todo) {
    exchanges.push(await recordLive(url));
    console.log(`added ${exchanges.at(-1)!.what} (${exchanges.at(-1)!.status})`);
    await sleep(1500);
  }
}

const misses: string[] = [];
const run = await runGolden(replayEngine(manifest.clockMs, exchanges, (u) => misses.push(u)));
fs.writeFileSync(path.join(dir, "calls.json"), JSON.stringify(exchanges, null, 1) + "\n");
fs.writeFileSync(path.join(dir, "expected.json"), JSON.stringify(summarise(run), null, 1) + "\n");
const next = {
  ...manifest,
  calls: exchanges.length,
  added: [...(manifest.added ?? []), ...added],
  addressesRemoved: [...manifest.addressesRemoved, ...removed],
};
fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(next, null, 2) + "\n");
console.log(`Added ${added.length} call(s) to ${path.relative(root, dir)}; ${misses.length} replay misses left.`);
process.exit(misses.length ? 1 : 0);
