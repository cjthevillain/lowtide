/**
 * Records the engine's golden run (see engine-golden.ts) from the real sources into fixtures/engine/<UTC timestamp>/.
 *
 *   COINGECKO_PRO_API_KEY=... npx tsx scripts/fixtures/record-engine.ts   (the key comes from this one command's environment)
 *
 * About 60 calls: Solana RPC (mint accounts, epoch, fee), CoinGecko (prices, token data, pools, token info, the coin
 * list for lookalikes) and Jupiter (sell quotes, the curve, round trips), paced by the engine's own limiters. The
 * example basket holds no wallet, so no wallet address is ever asked for.
 *
 * What is saved, per call: the request key (a hash), a short description, the status, content-type and retry-after,
 * and the body as returned with two changes, both listed in the manifest:
 *  - the address scrub rule of record-example-basket.mjs: an address under a field that could name a person
 *    (an authority, a creator, free text) becomes "[address removed]" (a blockhash is a hash, not an address, and is
 *    kept, so the replay prices the network fee);
 *  - the coin list and the market pages are cut to the coins the run's lookalike check can touch (same mint, symbol
 *    or name as a basket or token-info token). Numbers are never changed.
 * Then the run is replayed from the saved files at the recorded clock, and the result is written as expected.json.
 * `npx tsx scripts/fixtures/record-engine.ts --replay [dir]` rewrites expected.json from a saved recording, no calls.
 * The live and replayed numbers are compared and any difference is printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from '../../src/engine/context';
import { createEngine } from '../../src/engine/engine';
import { normaliseWord } from '../../src/engine/sources/coingecko';
import { recordingFetch, type Exchange } from '../../src/engine/transport';
// @ts-expect-error plain .mjs module shared with the CI checks
import { ADDR, PUBLIC_KEYS, fieldOf, isAddress } from '../ci/address-rules.mjs';
import { ENGINE_FIXTURES, loadEngineRecording, newestEngineRecording, replayEngine, runGolden, summarise, type Manifest } from './engine-golden';

// `--replay [dir]`: no live calls; rewrite expected.json from a saved recording (after an intended engine change).
if (process.argv.includes('--replay')) {
  const dir = process.argv[process.argv.indexOf('--replay') + 1] ?? newestEngineRecording();
  const { manifest, exchanges } = loadEngineRecording(dir);
  const misses: string[] = [];
  const run = await runGolden(replayEngine(manifest.clockMs, exchanges, (u) => misses.push(u)));
  fs.writeFileSync(path.join(dir, 'expected.json'), JSON.stringify(summarise(run), null, 1) + '\n');
  console.log(`Rewrote expected.json in ${path.relative(path.resolve(import.meta.dirname, '../..'), dir)} (${misses.length} replay misses).`);
  process.exit(misses.length ? 1 : 0);
}

const key = process.env.COINGECKO_PRO_API_KEY;
if (!key) {
  console.error('COINGECKO_PRO_API_KEY is not set for this command.');
  process.exit(2);
}
const root = path.resolve(import.meta.dirname, '../..');
const listed: Record<string, string> = JSON.parse(fs.readFileSync(path.join(root, 'scripts/ci/public-addresses.json'), 'utf8'));

const raw: (Exchange & { url: string; requestBody: string | null })[] = [];
const clockMs = Date.now();
const startedAt = new Date(clockMs).toISOString();
const live = createEngine({ fetch: recordingFetch((u, i) => fetch(u, i), (e) => raw.push(e)), config: { coingeckoKey: key, offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE } });
const liveRun = await runGolden(live);
const finishedAt = new Date().toISOString();

// Coins the lookalike check can touch: the mints, symbols and names of the basket and the token infos.
const words = new Set<string>();
const mints = new Set<string>();
for (const t of [...liveRun.wallet.holdings.map((h) => h.token), ...liveRun.infos.map((i) => i.token)]) {
  mints.add(t.mint);
  words.add(normaliseWord(t.symbol));
  words.add(normaliseWord(t.name));
}
type Coin = { id: string; symbol: string; name: string; platforms?: Record<string, string | null> | null };
const relevant = (c: Coin) => mints.has(c.platforms?.solana ?? '') || words.has(normaliseWord(c.symbol)) || words.has(normaliseWord(c.name));
const keptIds = new Set<string>();
const filtered: string[] = [];

const removed: Manifest['addressesRemoved'] = [];
function scrub(v: unknown, keyPath: (string | number)[], k: string): unknown {
  if (typeof v === 'string') {
    if (PUBLIC_KEYS.test(fieldOf(keyPath))) return v;
    return v.replace(ADDR, (m: string) => {
      if (!isAddress(m) || listed[m]) return m;
      removed.push({ key: k, path: keyPath.join('.') });
      return '[address removed]';
    });
  }
  if (Array.isArray(v)) return v.map((x, i) => scrub(x, [...keyPath, i], k));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([kk, x]) => [kk, scrub(x, [...keyPath, kk], k)]));
  return v;
}
const describe = (url: string, body: string | null) => {
  const u = new URL(url);
  const pathPart = (u.pathname + (u.search ? '?' + u.searchParams.toString() : '')).replace(/[1-9A-HJ-NP-Za-km-z]{32,44}/g, (m: string) => (listed[m] ? m : '{address}'));
  const method = body ? (JSON.parse(body).method as string) : null;
  return `${u.hostname.split('.').slice(-2).join('.')} ${method ?? pathPart}`.slice(0, 300);
};

const exchanges: Exchange[] = [];
for (const e of raw) {
  let body = e.body;
  if (e.url.includes('/coins/list') && Array.isArray(body)) {
    const before = body.length;
    body = (body as Coin[]).filter(relevant);
    for (const c of body as Coin[]) keptIds.add(c.id);
    filtered.push(`coins/list: kept ${(body as Coin[]).length} of ${before} coins (same mint, symbol or name as a basket or token-info token)`);
  }
  exchanges.push({ key: e.key, source: e.source, what: describe(e.url, e.requestBody), status: e.status, headers: e.headers, body });
}
for (const x of exchanges) {
  if (x.what.includes('/coins/markets') && Array.isArray(x.body)) {
    const before = x.body.length;
    x.body = (x.body as Coin[]).filter((c) => keptIds.has(c.id));
    filtered.push(`coins/markets page: kept ${(x.body as Coin[]).length} of ${before} coins (the ones kept from the coin list)`);
  }
  x.body = scrub(x.body, ['body'], x.key);
}

const stamp = startedAt.replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');
const dir = path.join(ENGINE_FIXTURES, stamp);
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'calls.json'), JSON.stringify(exchanges, null, 1) + '\n');

// Replay at the recorded clock; that result is the expected one.
const misses: string[] = [];
const replay = replayEngine(clockMs, exchanges, (u) => misses.push(describe(u, null)));
const replayRun = await runGolden(replay);
const expected = summarise(replayRun);
fs.writeFileSync(path.join(dir, 'expected.json'), JSON.stringify(expected, null, 1) + '\n');
const manifest: Manifest = {
  what: 'Raw responses behind the engine golden run (example basket, two token pages, three round trips, two token infos). Example amounts, no wallet.',
  clockMs,
  startedAt,
  finishedAt,
  calls: exchanges.length,
  filtered,
  addressesRemoved: removed,
};
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

const a = JSON.stringify(summarise(liveRun));
const b = JSON.stringify(expected);
console.log(`Recorded ${exchanges.length} calls into ${path.relative(root, dir)} (${removed.length} addresses removed, ${misses.length} replay misses).`);
for (const f of filtered) console.log('  ' + f);
if (misses.length) console.log('Replay asked for calls that were not recorded:\n  ' + misses.join('\n  '));
const diffs: string[] = [];
const walk = (x: unknown, y: unknown, at: string) => {
  if (x && y && typeof x === 'object' && typeof y === 'object') {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${at}.${k}`);
  } else if (JSON.stringify(x) !== JSON.stringify(y)) diffs.push(`${at}: live ${JSON.stringify(x)} / replay ${JSON.stringify(y)}`);
};
walk(JSON.parse(a), JSON.parse(b), 'summary');
console.log(a === b ? 'Replay gives the same numbers as the live run.' : `The replay differs from the live run in ${diffs.length} place(s); expected.json holds the replay:\n  ${diffs.slice(0, 12).join('\n  ')}`);
const w = replayRun.wallet;
console.log(`  on screen ${w.totals.onScreenUsd.value?.toFixed(2)} · if sold now ${w.totals.ifSoldNowUsd.value?.toFixed(2)} · % real ${w.totals.pctReal.value?.toFixed(1)}`);
process.exit(0);
