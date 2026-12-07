#!/usr/bin/env node
// Adds the price-path candles to a saved example-basket recording that was made before the recorder asked for them:
//
//   COINGECKO_PRO_API_KEY=... node scripts/fixtures/record-price-paths.mjs [fixtures/recorded/<stamp>]
//
// For each basket token, the 15-minute candles of its top pool (the pool the recorded tokens/multi answer names),
// asked with before_timestamp set to when tokens/multi was recorded, so the candles end where the recording does.
// Saved as coingecko/ohlcv-<SYMBOL>.json in the recorder's format, one call every 1.1 seconds, and listed in the
// manifest under "added". The key is sent as a header only; it is never printed and never written to a file.
import fs from "node:fs";
import path from "node:path";

const KEY = process.env.COINGECKO_PRO_API_KEY;
if (!KEY) {
  console.error("COINGECKO_PRO_API_KEY is not set for this command.");
  process.exit(2);
}
const root = path.resolve(import.meta.dirname, "../..");
const base = path.join(root, "fixtures/recorded");
const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(base, fs.readdirSync(base).sort().at(-1));
const CG = "https://pro-api.coingecko.com/api/v3/onchain";
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
const manifest = read("manifest.json");
const multi = read("coingecko/tokens-multi.json");
const before = Math.floor(Date.parse(multi.request.at) / 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const added = [];

for (const t of manifest.basket) {
  const top = multi.response.body?.data?.find((d) => d.attributes?.address === t.mint)?.relationships?.top_pools
    ?.data?.[0]?.id;
  if (!top?.startsWith("solana_")) continue;
  const url = `${CG}/networks/solana/pools/${top.slice(7)}/ohlcv/minute?aggregate=15&limit=96&before_timestamp=${before}`;
  const at = new Date().toISOString();
  const res = await fetch(url, {
    headers: { accept: "application/json", "x-cg-pro-api-key": KEY },
    signal: AbortSignal.timeout(20_000),
  });
  const headers = Object.fromEntries(
    ["date", "content-type", "retry-after"].filter((h) => res.headers.has(h)).map((h) => [h, res.headers.get(h)]),
  );
  const text = await res.text();
  let body = text;
  try {
    body = JSON.parse(text);
  } catch {
    // keep text
  }
  // Candles hold numbers only: nothing here can name a person, so nothing is scrubbed.
  const file = `coingecko/ohlcv-${t.symbol}.json`;
  const entry = {
    request: { source: "coingecko", method: "GET", url, at, attempt: 1 },
    response: { status: res.status, headers, body },
    error: null,
  };
  fs.writeFileSync(path.join(dir, file), JSON.stringify(entry, null, 2) + "\n");
  added.push(`${file}: candles before ${multi.request.at}, recorded ${at} (status ${res.status})`);
  console.log(`${res.status} ${file}`);
  await sleep(1100);
}
manifest.added = [...(manifest.added ?? []), ...added];
fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
