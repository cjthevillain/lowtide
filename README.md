# Lowtide

**What is your Solana wallet really worth?** Your wallet app shows one number: the price (from CoinGecko) x the amount.
I built Lowtide to put that number next to what a live Jupiter sell quote would actually pay for each token, and to
explain the difference in plain English.

> **Live app:** _link added at submission_
> **Demo video:** _link added at submission (up to 3 minutes)_

Built for Long Tail (CoinGecko API x Superteam, Solana), Consumer Apps track, 1–15 Dec 2026.

## Try it in 30 seconds

1. Open the app and press **Open the example basket**: six real tokens from liquid to illiquid, with live prices and
   live quotes.
2. Read the top of the report: **If sold now** in dollars, the **% real** gauge, and the gap split into "Price slips as
   you sell" and "No buyers right now".
3. Open a token to see its **exit-door curve**: 17 real quotes, from a $1 sale up to the whole bag.
4. Go to **Check** (`/check`), paste a token and see the round trip: put in $100, sell straight back, see what comes
   out.
5. Paste your own wallet address, or connect a wallet. Lowtide only ever reads the public address.

## Why it matters

For the tokens newcomers end up holding, much of the number on screen is not there. **I checked 40 real wallets of
recent memecoin buyers: the median wallet was 26.5% real.** Selling everything at once would have paid about a quarter
of what the screen showed. All 40 together showed $9,901 on screen; live sell quotes for the same tokens added up to
$3,321. Of the gap, 72% was the price slipping on tokens that have buyers and 28% was tokens with no buyers at all.

How I measured it, on 2 Dec 2026, read-only: recent buyers in the 30 newest Solana pools (from CoinGecko's on-chain
trades), bot-like wallets dropped, balances from Solana RPC, on-screen value from CoinGecko prices, sale value from
live Jupiter quotes for each whole balance. The method, numbers and limits are in [docs/RESEARCH.md](docs/RESEARCH.md)
(no wallet addresses). The data is in [research/wallet-study-2dec/](research/wallet-study-2dec/): one row per token
held, wallets numbered W01 to W40 instead of their addresses, and `python3 analyze.py` in that folder recomputes every
number above.

## What you can do

- **Check a wallet.** Paste any Solana address (or connect a wallet) and get `/w/<address>`: "If sold now" in dollars,
  the **% real** gauge, the gap split into "Price slips as you sell" and "No buyers right now", the network fee on top,
  and every token with a status: Sells in full, Price slips, No buyers, Dead or Lookalike. Big wallets fill in as the
  quotes arrive.
- **Try the example basket** (`/w/example-basket`): six real tokens from liquid to illiquid (SOL, JUP, BONK, DELIA,
  INFINITE, TED) at fixed example amounts, with live prices and live quotes, labelled "Example" wherever it shows. The
  landing page's numbers come from one live snapshot of it.
- **Token detail** (`/w/<address>/t/<mint>`): what the whole bag gets, the least it gets if the price moves 0.5%, and
  the **exit-door curve**: 17 real quotes, from a $1 sale up to the whole bag, showing how much of the screen price each
  size keeps and the largest size that still keeps 95%. Also the route Jupiter would take, pool size, 24 h volume, pool
  age, holders, top-10 and creator share, and "What we see" in plain words.
- **Check before you buy** (`/check`): paste a token to see its name, CoinGecko price, pools and any lookalike or
  transfer-fee warning; pick an amount to see the round trip: put in $X, sell straight back, what comes out (for $50,
  $100, $500, $1,000 and your amount), "if the price stays the same".
- **Watch** (`/watch`): alerts by web push for one wallet, with no account. Alerts when a token's buyers go or come
  back, when the money in a token's pools halves or empties, when the wallet's % real drops under your line, and when
  a token leaves the wallet or the wallet is emptied. Quiet hours, a test alert, pause and stop. Needs the VAPID keys on
  the server; on iPhone, iOS 16.4 or later and Add to Home Screen.
- **Share card**: "My wallet is 72% real." as a link (`/s/<percent>`) with its own social image. The percentage only:
  no address, no amounts.
- **Blink** (read-only): the same link is a Solana Action, so in a client that shows Blinks a friend can check their
  own wallet in place. Few clients show Blinks today (Phantom's docs say it no longer supports them), so a post on X
  will most likely show the share page's card instead; the share page works everywhere.
- **Clean-up (review only)**: the report counts empty token accounts and the SOL rent each one holds, and the clean-up
  sheet shows what closing them would return. Signing is not built yet: nothing is signed or sent from Lowtide.
- **How we calculate** (`/how`): every rule and number, in plain English.

## Screenshots

Real data from a local production build on 3 Dec 2026 (the labelled example basket; no personal wallet).

| Landing | Wallet report (phone) |
| --- | --- |
| ![Landing hero: paste any Solana address](docs/screenshots/landing-desktop.webp) | ![Example basket: if sold now, % real gauge, the gap and holdings](docs/screenshots/wallet-phone.webp) |
| **Token detail with the exit-door curve** | **Check before you buy (phone)** |
| ![Token page: if you sold all of it now, the exit-door curve, route and tiles](docs/screenshots/token-desktop.webp) | ![Round trip for $50 to $1,000: what comes back](docs/screenshots/check-phone.webp) |

## How CoinGecko API is used

CoinGecko is the **"on screen"** number: the price most wallet apps show. Every row's on-screen value is the CoinGecko
price x the amount, always. The server calls CoinGecko with either key: a **Pro** key goes to the Pro API
(`https://pro-api.coingecko.com/api/v3`, key in the `x-cg-pro-api-key` header; my hosted app uses one), a free
**Demo** key to the Demo API (`https://api.coingecko.com/api/v3`, key in the `x-cg-demo-api-key` header). The key
lives in the server's environment only: it is never sent to the browser, logged or put in a payload; `/api/health`
says which plan is in use (`"coingeckoPlan": "pro" | "demo" | "none"`), never the key. The calls, from
`src/engine/sources/coingecko.ts`. Batch is addresses per call on Pro; I took the Demo column from CoinGecko's Demo API
reference (4 Dec 2026), one doc link per row:

| Endpoint | Batch | What Lowtide takes from it | Cached | Demo |
| --- | --- | --- | --- | --- |
| `/onchain/simple/networks/solana/token_price/{addresses}?include_24hr_price_change=true` | 100 | Price and 24 h change of every token held (the on-screen value) | 60 s | Yes, 30 addresses a call ([doc](https://docs.coingecko.com/demo/reference/onchain-simple-price)) |
| `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | 50 | Name, symbol, logo, total reserve, 24 h volume and top pool: the Dead rule, the "screen value is bigger than all the money in its pools" line, Watch's pool alerts | 5 min | Yes, with `include=top_pools`; 30 addresses a call ([doc](https://docs.coingecko.com/demo/reference/tokens-data-contract-addresses)) |
| `/onchain/networks/solana/tokens/{address}/pools?page=1` | 1 | The token's first 20 pools: pool count and the 3 largest for Check before you buy, and the Dead rule when the top pool looks empty | 5 min | Yes; pages past 10 are paid-only, Lowtide reads page 1 ([doc](https://docs.coingecko.com/demo/reference/top-pools-contract-address)) |
| `/onchain/networks/solana/pools/multi/{addresses}` | 30 | Pool fee %, size, age and volume of the pools a sell route goes through: fee estimates and token page tiles | 1 h | Yes, with `pool_fee_percentage`; 30 addresses a call ([doc](https://docs.coingecko.com/demo/reference/pools-addresses)) |
| `/onchain/networks/solana/tokens/{address}/info` | 1 | Holders, top-10 share and creator share (token page tiles) | 15 min | Yes, `holders` included (in beta on every plan) ([doc](https://docs.coingecko.com/demo/reference/token-info-contract-address)) |
| `/onchain/networks/solana/trending_pools?include=base_token,quote_token` and `/new_pools` (same `include`) | 1 | Check's Trending and New lists, first page | 60 s | Yes; pages past 10 are paid-only, Lowtide reads page 1 ([trending](https://docs.coingecko.com/demo/reference/trending-pools-network), [new](https://docs.coingecko.com/demo/reference/latest-pools-network)) |
| `/coins/list?include_platform=true` | | Every coin's Solana mint: a mint CoinGecko lists as a coin's own is never a lookalike | 24 h | Yes; only `status=inactive` is paid-only, Lowtide does not use it ([doc](https://docs.coingecko.com/demo/reference/coins-list)) |
| `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1..2` | | The 500 biggest coins: a token with the same symbol or name but another mint is a Lookalike | 24 h | Yes, 250 a page ([doc](https://docs.coingecko.com/demo/reference/coins-markets)) |

**On a Demo key** every screen works and shows the same things: no endpoint, parameter or field above is paid-only.
What differs, from CoinGecko's docs ([rate limits](https://docs.coingecko.com/docs/errors-and-rate-limits),
[authentication](https://docs.coingecko.com/demo/reference/authentication), [plans](https://www.coingecko.com/en/api/pricing)):

- **100 calls a minute** (every answer counts, errors too) and **10,000 calls a month**. The engine lets 90 calls start
  in any 60 s and queues the rest, so a big wallet or a busy minute waits for its turn instead of meeting a 429 (a
  call still waiting at its deadline says "Not available", as on Pro).
- **30 addresses a call** for prices, token data and pools (Pro: 100, 50 and 30), so a wallet of 90 tokens takes 4
  price calls (its tokens plus USDC and SOL) and 3 token-data calls instead of 1 and 2.
- **CoinGecko's own cache is longer**: Demo answers can be up to 60 s old when they arrive (Pro: prices uncached, token
  and pool data 10 s, lists 30 s), and the coin list 30 min (Pro: 5 min).
- **Watch spends the month fast**: each check of a watched wallet takes at least two calls (prices and token data), so
  one wallet checked every 5 minutes uses at least 576 calls a day. For Watch, a Pro key or a longer
  `LOWTIDE_WATCH_EVERY_MINUTES` fits better.

I test the Demo path with mocks built from these docs (`src/engine/coingecko-plan.test.ts`), not with a live Demo key:
I built Lowtide with a Pro (Analyst plan) key.

- **The USDC price** values every sell quote: a quote pays USDC, and "if sold now" is that USDC x CoinGecko's USDC
  price.
- **Caching and coalescing.** Each answer is cached per token, so a token read for one wallet is free for the next.
  Concurrent requests for the same URL share one call, and a wallet's mints go in as few batched calls as the limits
  above allow. A built report is reused for 30 s. The engine stays under 80 calls per 10 s on Pro (90 a minute on
  Demo), 6 at a time. On a 429 it waits (`Retry-After`, else 1, 2, then 4 s), then serves a value up to 10x its cache
  time old, marked with its age, or says "Not available".
- **Cross-check with a $1 probe.** Next to the whole-bag quote, Jupiter is asked for a $1 sale. If the CoinGecko price
  is more than 10% above what even $1 gets, the row says so ("The screen price is 45% higher than what even a $1 sale
  gets right now."). If the $1 sale gets more than 10% above the CoinGecko price, the screen price is behind: % real is
  capped and shown as "≈100" with a note.
- **Attribution.** Every screen that shows CoinGecko data says "Powered by CoinGecko API", linked to
  <https://www.coingecko.com/en/api>, and so does every Blink description. `npm run hygiene:attribution` fails the
  build if a page loses it.

## How Solana is used

- **Solana RPC** reads the wallet (`src/engine/sources/rpc.ts`). Only a public address is needed:

  | Method | What for | Cached |
  | --- | --- | --- |
  | `getBalance` | Native SOL | 30 s (the snapshot) |
  | `getTokenAccountsByOwner` x2 (jsonParsed) | Token balances under both token programs, SPL Token and Token-2022; frozen accounts; empty accounts and the rent (lamports) each one holds; Token-2022 accounts still holding withheld fees | 30 s |
  | `getMultipleAccounts` on the mints (100 per call) | Decimals, program, Token-2022 transfer-fee settings and metadata name and symbol | 1 h |
  | `getEpochInfo` | Which transfer-fee setting is in force now | 10 min |
  | `getLatestBlockhash`, `getFeeForMessage`, `getRecentPrioritizationFees` | The network fee per sale: the base fee for one signature plus the median recent priority fee x 300,000 compute units | 60 s |

- **Jupiter** answers "what would this sale pay right now": `GET /swap/v1/quote` (ExactIn, 50 bps) from each token to
  USDC for the whole amount, the $1 probe, the sizes of the exit-door curve (1% to 100% of the bag), and the round
  trip (USDC to the token, then exactly what comes out back to USDC). Pool fees and Token-2022 transfer fees are
  already inside each quote (I checked this by simulating real swaps; see
  [Token-2022 transfer fees](docs/ARCHITECTURE.md#token-2022-transfer-fees-checked-2-dec-2026)), so they are shown,
  never taken off twice; the network fee is shown on top, in SOL. No route means "No buyers right now" (or "Dead" when
  the pools are empty); a failed call means "Not available", never 0. Keyless `lite-api.jup.ag` by default, 90 quotes
  per 10 s, biggest holding first.
- **Wallet connect** (loaded on the first tap only): Solana wallet-adapter with Wallet Standard wallets on desktop and
  Android browsers, Mobile Wallet Adapter on Android, and on iPhone links that open the page inside Phantom, Solflare
  or Backpack. Connecting reads the public address only.
- **Read-only.** Nothing in this build asks a wallet to sign anything. A pasted address is not saved: its report is
  kept in the server's memory for up to 10 minutes (so the page can update and the token pages can reuse it), then
  dropped, and nothing about it is written to disk. Watch keeps the address you choose to watch (with its rules, its
  alerts and your browser's push subscription) until you stop watching.
- **The Blink** follows the Solana Actions spec v2.4 on mainnet: `/actions.json` maps the share links to
  `GET /api/actions/share/{percent}`, and `GET`/`POST /api/actions/check` checks a typed or connected address and
  answers that wallet's % real in place. Read-only by design: its buttons are `post` and `external-link` actions, never
  a transaction. See [The Blink](docs/ARCHITECTURE.md#the-blink-solana-actions).
- **Clean-up**: the empty accounts and their rent come from the RPC reads above, measured per account (not a constant).
  Closing them is not built yet.

## Where to look in the code

| What | Where |
| --- | --- |
| CoinGecko calls, batching and the Pro or Demo key | `src/engine/sources/coingecko.ts`, `src/engine/context.ts` |
| Solana RPC reads | `src/engine/sources/rpc.ts` |
| Jupiter quotes | `src/engine/sources/jupiter.ts` |
| Rate limits, caching and 429 backoff | `src/engine/limiter.ts`, `src/engine/cache.ts`, `src/engine/upstream.ts` |
| Statuses, cross-checks and exit doors | `src/engine/classify.ts`, with every threshold in `src/contracts/rules.ts` |
| Lookalikes | `src/engine/lookalike.ts` |
| Payload contracts and cross-field checks (zod) | `src/contracts/`, `src/contracts/invariants.ts` |
| The Blink | `src/routes/actions[.]json.ts`, `src/routes/api/actions/` |
| Watch | `src/server/watch/` |

## Run it locally

You need **Node.js 22.22 or newer** (`engines` in `package.json`; the Docker image uses Node 22), npm and git, and a
**CoinGecko API key: either a Pro key or a free Demo key works** (Pro preferred). Without a key every page loads, but
there is no wallet data (see below).

**A free Demo key:** sign up on CoinGecko's [API pricing page](https://www.coingecko.com/en/api/pricing) (the free Demo
plan), then make a key in the [Developer Dashboard](https://www.coingecko.com/en/developers/dashboard) ("+ Add New
Key"). Put it after `COINGECKO_DEMO_API_KEY=`. What changes on Demo is listed under
[How CoinGecko API is used](#how-coingecko-api-is-used): the same screens, a slower pace for big wallets.

```bash
git clone <repo-url> lowtide && cd lowtide
npm ci
cp .env.example .env.local     # then put your key after COINGECKO_PRO_API_KEY= or COINGECKO_DEMO_API_KEY= ; every other line may stay empty
npm run dev                    # http://localhost:4310  (another port: npm run dev -- --port 4330)
```

`curl localhost:4310/api/health` says `"coingeckoPlan": "demo"` (or `"pro"`) once the key is read.

Open <http://localhost:4310> and press "Open the example basket", or go straight to
<http://localhost:4310/w/example-basket>.

**Keys** (all in [`.env.example`](.env.example), one comment each; values go in `.env.local`, which git ignores):

| Name | For | Needed? |
| --- | --- | --- |
| `COINGECKO_PRO_API_KEY` | CoinGecko Pro API (server only). I built Lowtide with an Analyst plan key. Used when set, even with a Demo key | One of the two, for any wallet, token or Check data |
| `COINGECKO_DEMO_API_KEY` | CoinGecko Demo API, the free plan (server only). Used when there is no Pro key | One of the two |
| `SOLANA_RPC_URL` | Solana RPC. Empty: the public mainnet-beta endpoint (rate-limited) | No |
| `JUPITER_BASE_URL` | Jupiter swap API. Empty: keyless `https://lite-api.jup.ag` | No |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Watch alerts by web push. Make a pair once with `npx web-push generate-vapid-keys`; the subject is a `mailto:` or `https://` contact | Only for Watch |
| `VITE_SITE_URL` | Public origin for share links, social images and the Blink (read at build time) | In production |
| `LOWTIDE_DATA_DIR`, `LOWTIDE_WATCH_EVERY_MINUTES`, `LOWTIDE_WATCH_MAX_WALLETS` | Watch storage (default `.data/`), check interval (default 5 min) and capacity | No |
| `PORT`, `HOST` | Production server address (default port 3000) | No |
| `LOWTIDE_OFFLINE` | `1` makes no outside calls at all (CI) | No |

The rest (the optional preview password, the commit id for `/api/health`, test and CI tooling) is described line by
line in `.env.example`.

**Without a CoinGecko key** the app still runs: the landing page, wallet, token, Check, Watch and How pages, the share
page and its cards, the Blink's GET answers and `/api/health` all load. Every data call (`/api/wallet`, `/api/token`,
`/api/token-info`, `/api/check`) answers 503 "Prices are not available just now", and the screens say "Prices are down
right now"; Lowtide never guesses a price. `LOWTIDE_OFFLINE=1` gives the same pages with no call to CoinGecko, Jupiter
or the RPC (that is how CI runs). Without the VAPID keys, Watch shows "Alerts aren't switched on yet" for the wallet you
opened.

**Production build:**

```bash
npm run build                  # writes .output/
PORT=4310 npm start            # node --env-file-if-exists=.env.local .output/server/index.mjs (port 3000 if PORT is empty)
```

**Docker** (Node 22 slim, runs as `node`, healthcheck on `/api/health`; no key is built into the image):

```bash
docker build -t lowtide .              # optional: --build-arg VITE_SITE_URL=https://your.domain
export COINGECKO_PRO_API_KEY=...       # or COINGECKO_DEMO_API_KEY; and VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT for Watch
docker run --rm -p 3000:3000 -v lowtide-data:/data \
  -e COINGECKO_PRO_API_KEY -e COINGECKO_DEMO_API_KEY -e VAPID_PUBLIC_KEY -e VAPID_PRIVATE_KEY -e VAPID_SUBJECT lowtide
```

The `/data` volume keeps the watches across restarts. Run one instance: the Watch loop lives in the server process.

**Tests and CI** (offline: no key needed):

```bash
npx playwright install chromium   # once, for the e2e and Lighthouse steps
npm run ci                        # 13 steps, then a PASS/FAIL summary
```

`npm run ci` runs lint, typecheck, unit tests (Vitest), the secret scan, forbidden words, the no-wallet-addresses check,
the CoinGecko credit check, the production build, a check that no example data reached the build, the first-load
bundle budget (170 KB gzip), the Chromium install, Playwright e2e on a phone (390x844) and a desktop (1440x900) with
axe, and Lighthouse budgets (performance 0.9, accessibility 0.95, best practices 0.95, LCP 2.5 s, CLS 0.05, TBT
200 ms). Its servers use ports 4310–4314 (`LOWTIDE_PORTS=4330-4334 npm run ci` picks another range) and are stopped by
their own PID.

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests: contracts and invariants, formatting, the engine and its golden run on recorded responses |
| `npm run lint`, `npm run typecheck` | ESLint, TypeScript |
| `npm run hygiene` | Secret scan, forbidden words, address check, CoinGecko credit check, no example data in the build |
| `npm run e2e`, `npm run lighthouse` | One CI step each (needs `npm run build` first) |
| `npm run smoke:live [-- <url>]` | Read-only checks against a running server (default: starts the local build) |
| `npm run fixture:record`, `npm run fixture:build` | Record real responses for the example basket (needs the key), then rebuild `fixtures/example-basket.json` |
| `npx tsx scripts/canary-live.ts` | The real engine against the real sources (needs the key in that command's environment) |

## How Lowtide calculates

- **On screen** = CoinGecko price x amount. **If sold now** = a live Jupiter quote for the whole amount, in USDC.
  **% real** = if sold now / on screen x 100.
- **Statuses** (numbers in `src/contracts/rules.ts`): **Sells in full** when the whole-bag quote keeps at least 95% of
  the on-screen value; **Price slips** under 95%; **No buyers** when there is no route but the biggest pool still holds
  money; **Dead** when there is no route and no pool, or the biggest pool holds under $100 and traded under $1 in 24 h;
  **Lookalike** for the same symbol or name as one of CoinGecko's 500 biggest coins with another mint. Tokens worth
  under $0.01 and frozen accounts are not quoted.
- **The gap** = price slips + no buyers. **The exit door** = the largest sampled size that keeps 95%.

The `/how` page ("How we calculate") prints these rules from the same constants the engine uses. The full data flow,
caching plan and rate limits are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Accuracy controls

I care more about a number being right than about it always being there, so:

- **Unknown is "Not available", never 0.** A failed quote is never "No buyers", and a row Lowtide could not quote
  stays out of the totals.
- **% real over 100 is shown as "≈100"** with a note: the screen price is behind the pools.
- **Every number carries its source and time**, with a freshness state (live, recent, stale) and a source-health
  banner when CoinGecko, Jupiter or the RPC is slow or down.
- **Contracts on every payload.** zod schemas with cross-field checks (rows add up to the totals, the gap's two parts
  add up to the gap, status counts match). The server checks every payload before sending it; one that fails is an
  error, never a wrong number. Raw token amounts are handled as BigInt.
- **Tests on real recorded responses:** the example basket (recorded 2 Dec 2026), the engine's golden run and a real
  round trip, replayed in unit tests; e2e checks every mocked answer against the same schemas.
- **No example data in the production build**, and no third-party wallet address anywhere in the repo (both checked
  in CI).

## Limits and known risks

- **Public RPC limits.** The public mainnet-beta endpoint allows 10 `getTokenAccountsByOwner` calls per 10 s, so about
  one new wallet every 2 s for the whole server; past that, visitors wait and may see a partial report. A dedicated
  RPC (`SOLANA_RPC_URL`) lifts it.
- **Keyless Jupiter** (`lite-api.jup.ag`) allows about 100 quotes per 10 s per server and may change.
- **Watch capacity:** 12 wallets at a 5-minute interval on the public endpoints (more with a dedicated RPC or a longer
  interval), on one server instance.
- **CoinGecko key term:** my Analyst key ends on 31 Dec 2026; after that the hosted app needs a new key.
- **Few Blink clients**, as above: the share page is the main path, the Blink a bonus.
- **Push on iPhone** needs iOS 16.4 or later and the app added to the Home Screen. CI tests push against a local mock
  push service.
- **Pool fees** are mostly not listed by CoinGecko, so the fee split is often "Not available"; the quotes include them
  either way.
- **Lookalikes** are matched on symbol and name, so an honest small token that shares a big coin's symbol is flagged
  too.
- **Signing is not built:** no sells or clean-up from Lowtide yet.

More in [Known risks](docs/ARCHITECTURE.md#known-risks).

## Credits and licences

- Market data: **Powered by [CoinGecko API](https://www.coingecko.com/en/api)** (on-chain prices, pools, token info,
  coin list). Token logos come from the same data.
- Sell quotes and routes: [Jupiter](https://jup.ag). Balances and fees: Solana mainnet RPC.
- Geist is used under the SIL Open Font License (`src/assets/fonts/OFL.txt`).
- The landing hero loop (`media/shore-*`, its posters `public/landing/shore-*-poster.*`) is cut and graded from Pexels
  video 4441009, under the Pexels licence (free for commercial use, edits allowed, no credit required; the raw clip may
  not be resold).
- Licence: MIT, see [LICENSE](LICENSE).
