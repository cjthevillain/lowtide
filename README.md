# Lowtide

What is your Solana wallet really worth? Lowtide puts the CoinGecko price of every token in a wallet next to what a
live Jupiter sell quote would actually pay out, and says the difference in plain English.

Built for the Long Tail hackathon (CoinGecko API x Superteam, Consumer Apps). Status: scaffold. The screens and the
engine are being built; see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the plan.

## Setup

Requirements: Node 20.19 or newer, npm.

```bash
npm install
cp .env.example .env.local      # then fill in the values you have (names are listed below)
npm run dev                     # http://127.0.0.1:4310
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 4310 |
| `npm run build` / `npm start` | Production build into `.output/`, then serve it |
| `npm test` | Unit tests (contracts, invariants, formatting, the example fixture, the engine and its golden run on recorded responses) |
| `npm run ci` | Everything below, in order, with a PASS/FAIL summary |
| `npm run lint`, `npm run typecheck` | ESLint, TypeScript |
| `npm run hygiene` | Secret scan, forbidden words, address check, CoinGecko credit check, no example data in the build |
| `npm run e2e` | Playwright on a phone (390x844) and a desktop (1440x900) viewport, with axe |
| `npm run lighthouse` | Lighthouse budgets (performance 0.9, accessibility 0.95, best practices 0.95, LCP 2.5 s, CLS 0.05, TBT 200 ms) |
| `npm run smoke:live [-- <url>]` | Read-only checks against a running server |
| `npm run shots` | Review screenshots into `ci-reports/shots/` |
| `npm run fixture:record` / `fixture:build` | Record real responses for the example basket, then build `fixtures/example-basket.json` |
| `npx tsx scripts/fixtures/record-engine.ts` | Record the engine golden run (`fixtures/engine/`); `--replay` rewrites its expected numbers |
| `npx tsx scripts/canary-live.ts` | Live canary: the real engine against the real sources (needs the CoinGecko key in that command's environment) |

CI servers use ports 4310 to 4314 only (`LOWTIDE_PORTS` changes the range) and are stopped by their own PID.

## Environment (`.env.example`)

Names only. Values go in `.env.local` (gitignored) or the host's environment, never in the repo.

| Name | Used for |
| --- | --- |
| `COINGECKO_PRO_API_KEY` | CoinGecko Pro on-chain API, server only |
| `SOLANA_RPC_URL` | Solana JSON-RPC. Default: the public mainnet-beta endpoint (rate-limited) |
| `JUPITER_BASE_URL` | Jupiter swap API base. Default: `https://lite-api.jup.ag` (keyless, rate-limited) |
| `VITE_SOLANA_RPC_URL` | RPC the browser may use for wallet connect (public, built into the bundle) |
| `VITE_SITE_URL` | Public site origin for share links, social images and the Blink's icons and links (built into the bundle). Set it in production |
| `PORT`, `HOST` | Production server address |
| `LOWTIDE_LAB` | `1` serves the design-token lab page in production |
| `LOWTIDE_OFFLINE` | `1` makes no outside calls (CI) |
| `SOURCE_COMMIT`, `GIT_COMMIT` | Commit id shown by `/api/health` |
| `LOWTIDE_PORTS`, `SMOKE_URL`, `SMOKE_BASIC_AUTH` | Local tooling |

## How CoinGecko API is used

CoinGecko supplies the screen price: the number most wallet apps show. Lowtide calls the Pro on-chain endpoints from
the server only, with the key in the `x-cg-pro-api-key` header:

| Endpoint (`/api/v3/onchain/...`) | What Lowtide takes from it |
| --- | --- |
| `simple/networks/solana/token_price/{addresses}` | Price and 24h change, 100 tokens per call |
| `networks/solana/tokens/multi/{addresses}?include=top_pools` | Name, symbol, logo, and the top pools' reserve and 24h volume (the Dead rule), 50 per call |
| `networks/solana/pools/multi/{addresses}` | `pool_fee_percentage`, size, age and volume of the pools a sell route goes through (fee estimates, token page tiles) |
| `networks/solana/tokens/{address}/info` | Holders, top-10 share, creator share (token page tiles) |

Plus `/api/v3/coins/list?include_platform=true` and the top 500 of `/api/v3/coins/markets` (once a day) for the
lookalike check: a token with the same symbol or name as a big coin but a different mint.

Every screen that shows CoinGecko data carries the credit "Powered by CoinGecko API", linked to
<https://www.coingecko.com/en/api>; a CI check fails the build when a page loses it. Prices are cached for 60 seconds
and requests are shared between visitors (see the caching plan in the architecture doc).

## How Solana is used

- **Solana RPC** reads the wallet: token balances under both token programs (SPL Token and Token-2022), each mint's
  decimals, program and transfer-fee settings, frozen accounts, empty accounts and their rent, and the network fee.
- **Jupiter** (the Solana swap aggregator) answers "what would this sale pay right now": a sell quote from each token
  to USDC for the whole amount, a small one to cross-check the screen price, about 16 sizes for the exit-door curve,
  and the round trip for "Check before you buy". No route means "No buyers right now" (or "Dead" when the pools are
  empty). A failed call means "Not available", never 0.
- The report needs only a public address. Nothing in this build asks a wallet to sign anything.

## Example basket

`fixtures/example-basket.json` is a wallet report for an example basket of six tokens, from liquid to illiquid, built
from real responses recorded on 2 Dec 2026 at 18:12 UTC (raw files in `fixtures/recorded/`). The amounts are chosen
for the example and the address is a placeholder; the label says so. It is used by tests and never ships in the
production build.

## Screenshots

_Screenshots of the wallet report, token page and landing go here once the screens are built._

## Licence notes

Geist is used under the SIL Open Font License (`src/assets/fonts/OFL.txt`).

The landing hero loop (`media/shore-*`, its posters `public/landing/shore-*-poster.*`) is cut and graded from Pexels
video 4441009, under the Pexels licence (free for commercial use, edits allowed, no credit required; the raw clip may
not be resold).
