/**
 * Records one real answer each of CoinGecko's Solana trending and new pool lists (first page, with both tokens), the
 * two lists on Check's starting screen, into fixtures/market-lists/<UTC time>/. Read-only GETs, two calls in all.
 *
 *   COINGECKO_PRO_API_KEY=... npx tsx scripts/fixtures/record-market-lists.ts
 *
 * The key goes in the request header only and is never written. Each file keeps the request (no key), the status, a
 * few headers and the body, with the recorders' address rule (scrub.ts): anything under a field that could name a
 * person becomes "[address removed]"; pool, token and dex ids are kept.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COINGECKO_PRO_BASE } from "../../src/engine/context";
import { MARKET_LIST_PATHS } from "../../src/engine/sources/coingecko";
import { scrubBody, type Removed } from "./scrub";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const KEY = (process.env.COINGECKO_PRO_API_KEY ?? "").trim();
if (!KEY) {
  console.error("Set COINGECKO_PRO_API_KEY for this one command.");
  process.exit(1);
}
const listed = JSON.parse(fs.readFileSync(path.join(root, "scripts/ci/public-addresses.json"), "utf8")) as Record<
  string,
  string
>;
const stamp = new Date()
  .toISOString()
  .replace(/:/g, "-")
  .replace(/\.\d+Z$/, "Z");
const dir = path.join(root, "fixtures/market-lists", stamp);
fs.mkdirSync(dir, { recursive: true });

const removed: Removed[] = [];
for (const [list, p] of Object.entries(MARKET_LIST_PATHS)) {
  const url = COINGECKO_PRO_BASE + p;
  const at = new Date().toISOString();
  const res = await fetch(url, { headers: { accept: "application/json", "x-cg-pro-api-key": KEY } });
  const headers = Object.fromEntries(
    ["date", "content-type"].filter((h) => res.headers.has(h)).map((h) => [h, res.headers.get(h)]),
  );
  const body = scrubBody(await res.json(), ["response", "body"], list, listed, removed);
  const file = path.join(dir, `${list}-pools.json`);
  fs.writeFileSync(
    file,
    JSON.stringify(
      { request: { source: "coingecko", method: "GET", url, at }, response: { status: res.status, headers, body } },
      null,
      2,
    ) + "\n",
  );
  console.log(`${list}: ${res.status} -> ${path.relative(root, file)}`);
}
fs.writeFileSync(
  path.join(dir, "manifest.json"),
  JSON.stringify(
    {
      what: "CoinGecko's Solana trending and new pool lists, first page with both tokens of each pool, as returned. Read-only; no wallet in it.",
      recordedAt: stamp,
      auth: "CoinGecko Pro key sent as the x-cg-pro-api-key header; the value is not stored anywhere.",
      removedAddresses: removed.length,
    },
    null,
    2,
  ) + "\n",
);
