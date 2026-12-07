#!/usr/bin/env node
// Records real responses for the labelled example basket into fixtures/recorded/<UTC timestamp>/.
//
//   COINGECKO_PRO_API_KEY=... npm run fixture:record      (the key comes from the environment of this one command)
//
// Calls, about one per second:
//   CoinGecko Pro on-chain: simple token price (+24h change, reserve, volume) and tokens/multi (name, symbol,
//     decimals, logo, top pool) for the basket plus USDC; tokens/{mint}/info for each basket token; the 15-minute
//     candles of each basket token's top pool for the last 24 hours (pools/{pool}/ohlcv/minute, the price path).
//   Solana public RPC: getMultipleAccounts with a 1-byte data slice (decimals) so the response holds the token
//     program and nothing that names a person (no mint or freeze authorities).
//   Jupiter lite-api: sell quotes token -> USDC at 1%, 10%, 25%, 50% and 100% of each example amount.
// The example amounts are chosen here, from a target USD value per token at the recorded CoinGecko price, and
// rounded. They are an example, not anybody's wallet. The key is sent as a header only; it is never printed and
// never written to a file. Every response is saved as returned (status, a few headers, body), with one change:
// an address under a field that could name a person (an authority, a creator, free text) is replaced with
// "[address removed]" and listed in the manifest, so the repo holds no third-party wallet addresses. Numbers are
// never changed.
import fs from "node:fs";
import path from "node:path";
import { ADDR, PUBLIC_KEYS, fieldOf, isAddress } from "../ci/address-rules.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const KEY = process.env.COINGECKO_PRO_API_KEY;
if (!KEY) {
  console.error("COINGECKO_PRO_API_KEY is not set for this command.");
  process.exit(2);
}
const CG = "https://pro-api.coingecko.com/api/v3/onchain";
const JUP = (process.env.JUPITER_BASE_URL || "https://lite-api.jup.ag").replace(/\/+$/, "");
const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** The example basket: liquid to illiquid. targetUsd sets the example amount at the recorded price. */
export const BASKET = [
  { symbol: "SOL", mint: "So11111111111111111111111111111111111111112", targetUsd: 200 },
  { symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", targetUsd: 300 },
  { symbol: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", targetUsd: 250 },
  { symbol: "DELIA", mint: "3gZmTYQwXBLj9cH1DCbH6xrv2xchP7DvpwoxnLx1z3q6", targetUsd: 1500 },
  { symbol: "INFINITE", mint: "daKZvBEvEvtnX5nhHjoNiuSTWQu5EFWBEJDPkZnm7or", targetUsd: 1000 },
  { symbol: "TED", mint: "AXZohNbw1YC1R17kE7NCSAQmnRgaW5qHCR4Gchm13z5Z", targetUsd: 400 },
];
const SIZES_PCT = [1, 10, 25, 50, 100];
const SLIPPAGE_BPS = 50;
const PACE_MS = 1100;

const startedAt = new Date();
const stamp = startedAt
  .toISOString()
  .replace(/\.\d+Z$/, "Z")
  .replace(/:/g, "-");
const dir = path.join(root, "fixtures/recorded", stamp);
fs.mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const calls = [];
const failures = [];
const removed = [];
const listed = JSON.parse(fs.readFileSync(path.join(root, "scripts/ci/public-addresses.json"), "utf8"));

/** Copy of a JSON value with addresses under person-type fields removed (same rule as the address check). */
function scrub(v, keyPath, file) {
  if (typeof v === "string") {
    if (PUBLIC_KEYS.test(fieldOf(keyPath))) return v;
    return v.replace(ADDR, (m) => {
      if (!isAddress(m) || listed[m]) return m;
      removed.push({ file, path: keyPath.join(".") });
      return "[address removed]";
    });
  }
  if (Array.isArray(v)) return v.map((x, i) => scrub(x, [...keyPath, i], file));
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, scrub(x, [...keyPath, k], file)]));
  return v;
}

/** Fetch, retry 429s with backoff (2s, 4s, 8s), save the response as returned. Never logs headers or the key. */
async function record(file, source, url, init = {}) {
  let attempt = 0;
  for (;;) {
    attempt++;
    const at = new Date().toISOString();
    let status = 0;
    let headers = {};
    let body = null;
    let error = null;
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
      status = res.status;
      headers = Object.fromEntries(
        ["date", "content-type", "retry-after"].filter((h) => res.headers.has(h)).map((h) => [h, res.headers.get(h)]),
      );
      const text = await res.text();
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    } catch (e) {
      error = String(e?.message || e);
    }
    if (status === 429 && attempt <= 3) {
      console.log(`  429 from ${source}, backing off`);
      await sleep(2000 * 2 ** (attempt - 1));
      continue;
    }
    const entry = {
      request: { source, method: init.method || "GET", url, at, attempt },
      response: { status, headers, body: scrub(body, ["response", "body"], file) },
      error,
    };
    if (init.body) entry.request.body = JSON.parse(init.body);
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), JSON.stringify(entry, null, 2) + "\n");
    calls.push({ file, source, status, at, error });
    const okStatus =
      status === 200 || (source === "jupiter" && status === 400 && body?.errorCode === "NO_ROUTES_FOUND");
    if (!okStatus)
      failures.push({
        file,
        source,
        status,
        error,
        message:
          typeof body === "object" ? (body?.error ?? body?.status?.error_message ?? null) : String(body).slice(0, 200),
      });
    console.log(`${String(status || "ERR").padStart(3)} ${source.padEnd(10)} ${file}`);
    await sleep(PACE_MS);
    return entry;
  }
}

const cgInit = { headers: { accept: "application/json", "x-cg-pro-api-key": KEY } };
const mints = BASKET.map((t) => t.mint);

// 1. CoinGecko prices and token data (basket + USDC for the quote currency).
const priceQs =
  "include_market_cap=true&include_24hr_vol=true&include_24hr_price_change=true&include_total_reserve_in_usd=true";
const price = await record(
  "coingecko/simple-token-price.json",
  "coingecko",
  `${CG}/simple/networks/solana/token_price/${[...mints, USDC].join(",")}?${priceQs}`,
  cgInit,
);
await record(
  "coingecko/tokens-multi.json",
  "coingecko",
  `${CG}/networks/solana/tokens/multi/${[...mints, USDC].join(",")}?include=top_pools`,
  cgInit,
);
for (const t of BASKET)
  await record(
    `coingecko/token-info-${t.symbol}.json`,
    "coingecko",
    `${CG}/networks/solana/tokens/${t.mint}/info`,
    cgInit,
  );

// The top pool's candles for the last 24 hours (the token page's price path).
const multi = JSON.parse(fs.readFileSync(path.join(dir, "coingecko/tokens-multi.json"), "utf8")).response.body;
for (const t of BASKET) {
  const top = multi?.data?.find((d) => d.attributes?.address === t.mint)?.relationships?.top_pools?.data?.[0]?.id;
  if (top?.startsWith("solana_"))
    await record(
      `coingecko/ohlcv-${t.symbol}.json`,
      "coingecko",
      `${CG}/networks/solana/pools/${top.slice(7)}/ohlcv/minute?aggregate=15&limit=96`,
      cgInit,
    );
}

// 2. Solana RPC: token program (account owner) and decimals (1-byte slice at offset 44). No authorities.
await record("solana-rpc/get-multiple-accounts.json", "solana_rpc", RPC, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "getMultipleAccounts",
    params: [mints, { encoding: "base64", dataSlice: { offset: 44, length: 1 } }],
  }),
});
const rpc = JSON.parse(fs.readFileSync(path.join(dir, "solana-rpc/get-multiple-accounts.json"), "utf8"));
const decimalsOf = (i) => {
  const b64 = rpc.response.body?.result?.value?.[i]?.data?.[0];
  return b64 ? Buffer.from(b64, "base64")[0] : null;
};

// 3. Example amounts from the recorded price, then Jupiter sell quotes at several sizes.
const prices = price.response.body?.data?.attributes?.token_prices ?? {};
const round2 = (x) => {
  const p = 10 ** (Math.floor(Math.log10(x)) - 1);
  return Math.round(x / p) * p;
};
const amounts = [];
for (const [i, t] of BASKET.entries()) {
  const usd = Number(prices[t.mint]);
  const decimals = decimalsOf(i);
  if (!(usd > 0) || decimals === null) {
    failures.push({
      file: "(amounts)",
      source: "coingecko",
      status: null,
      message: `no price or decimals for ${t.symbol}; left out`,
    });
    continue;
  }
  // Round the UI amount to two significant figures, then express it in raw units (BigInt).
  const ui = round2(t.targetUsd / usd);
  const [whole, frac = ""] = ui.toFixed(Math.min(decimals, 12)).split(".");
  const raw = (
    BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0")
  ).toString();
  amounts.push({ ...t, decimals, uiAmount: Number(`${whole}.${frac || "0"}`), raw });
}
for (const t of amounts) {
  for (const pct of SIZES_PCT) {
    const amount = ((BigInt(t.raw) * BigInt(pct)) / 100n).toString();
    if (amount === "0") continue;
    const url = `${JUP}/swap/v1/quote?inputMint=${t.mint}&outputMint=${USDC}&amount=${amount}&slippageBps=${SLIPPAGE_BPS}`;
    await record(`jupiter/quote-${t.symbol}-${String(pct).padStart(3, "0")}pct.json`, "jupiter", url, {
      headers: { accept: "application/json" },
    });
  }
}

const finishedAt = new Date().toISOString();
fs.writeFileSync(
  path.join(dir, "manifest.json"),
  JSON.stringify(
    {
      what: "Raw responses for the labelled example basket. Amounts are an example chosen from a target USD value at the recorded price; they are not a wallet.",
      startedAt: startedAt.toISOString(),
      finishedAt,
      auth: "CoinGecko Pro key sent as the x-cg-pro-api-key header; the value is not stored anywhere.",
      endpoints: { coingecko: CG, jupiter: `${JUP}/swap/v1/quote`, solana_rpc: new URL(RPC).origin },
      slippageBps: SLIPPAGE_BPS,
      sizesPct: SIZES_PCT,
      basket: amounts.map(({ symbol, mint, targetUsd, decimals, uiAmount, raw }) => ({
        symbol,
        mint,
        targetUsd,
        decimals,
        uiAmount,
        raw,
      })),
      calls,
      failures,
      addressesRemoved: removed,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `\nRecorded ${calls.length} calls into ${path.relative(root, dir)} (${failures.length} failed, ${removed.length} addresses removed).`,
);
if (failures.length) console.log(JSON.stringify(failures, null, 2));
