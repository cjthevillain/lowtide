# Lowtide architecture

Lowtide answers one question: if this Solana wallet sold everything now, what would it really get? For each token it
puts the CoinGecko price ("on screen") next to a live Jupiter sell quote ("if sold now") and explains the gap in plain
English. These are my notes on how it's built: the code, the routes, where each number comes from, how it's cached and
rate-limited, and the checks I ran along the way.

## Stack

| Piece | Choice |
| --- | --- |
| App | TanStack Start 1.170 (file routes, server routes, server functions), React 19, Vite 8 |
| Server | Nitro 3, node-server preset. `npm run build` writes `.output/`; `npm start` runs `.output/server/index.mjs` |
| Styles | Tailwind CSS v4: tokens in `src/styles.css` (`@theme`), mirrored in `src/design/tokens.ts`; the landing in `src/components/landing/sea.css` |
| Type | Geist and Geist Mono, self-hosted subsets, tabular figures |
| Contracts | zod 4 schemas with inferred types (`src/contracts/`) |
| Tests | Vitest (unit), Playwright with axe (phone and desktop), Lighthouse (budgets) |
| Image | `Dockerfile`: Node 22 slim, runs as `node`, healthcheck on `/api/health` |

## Code map

```
src/
  contracts/     The data contracts (zod) shared by the engine and the UI, and the rules every answer keeps.
                 index.ts (server entry), client.ts (browser entry, no zod), rules.ts (every threshold and refresh
                 time), labels.ts (the words), invariants.ts (cross-field checks), format.ts (numbers as text),
                 share-link.ts and share-leak.ts (what a share link holds), origin.ts (the public origin), media.ts.
  engine/        Server only. Turns the sources into contract answers.
    sources/       rpc.ts, jupiter.ts, coingecko/ (one file per endpoint group; index.ts lists them), schemas.ts
                   (zod for every upstream answer).
    upstream.ts    The one way out: limiter turn, timeout, 429 backoff, zod check, health bookkeeping.
    limiter.ts, cache.ts, health.ts, context.ts (config, limits, clock).
    snapshot.ts    One wallet reading: balances, facts and prices, then quotes filling in.
    report.ts, rows.ts, report-totals.ts, token.ts, token-curve.ts, check.ts, token-info.ts, market-lists.ts
                   The answers built from a snapshot.
    classify.ts, lookalike.ts, token-checks.ts, words.ts, amounts.ts
                   Statuses, lookalikes, Check's seven checks, plain-English lines, BigInt amount maths.
    example-basket.ts  The two labelled examples (Simple and Messy).
    engine.ts      The snapshot store, parse-before-serve, one engine per process.
  server/        Server only: api.ts (the data API), fns.ts (server functions for page loaders), rate-limit.ts,
                 health.ts, security-headers.ts, api-routes.ts (JSON 404 and 405), preview-gate.ts, media.ts,
                 actions*.ts (the Blink), landing-features.ts, watch/ (Watch), plugins/ (start-up checks, the
                 Watch loop).
  components/    shell/ (app chrome), app/ (report, token, check, watch, sheets), landing/, how/, share/.
  lib/           format.ts (re-exports contracts/format.ts), theme.ts, jupiter-link.ts.
  routes/        File routes (below). routeTree.gen.ts is written by the router plugin.
  server-entry.ts  Per-request CSP nonce, the preview gate, /media/, unknown /api paths, headers and compression.
e2e/             Playwright specs, by surface: landing/, wallet/, token/, check/, watch/, share/, api/, shell/,
                 layout/, motion/, a11y/, how/; shared mocks and helpers in support/.
fixtures/        Recorded real responses: the example baskets (also the landing's fallback), the engine golden run,
                 one round trip.
scripts/ci/      The local CI runner and its checks. scripts/fixtures/: the recorders.
research/        The 2 Dec wallet study's anonymised data (docs/RESEARCH.md).
```

Browser code imports `@/contracts/client`, never `@/contracts`, so zod stays out of the first load; a unit test fails
if it reaches the client entry.

## Routes

### Pages

| Path | What it is |
| --- | --- |
| `/` | The home page: the ask box, the live example, the research, how it works, FAQ. `?dialog=check` opens "Check a wallet" (paste an address, open an example, or connect a wallet) |
| `/w` | Not a page: a server redirect (307) to `/?dialog=check` |
| `/w/$address` | The wallet report. `example-basket` (Simple) and `example-messy` (Messy) are the labelled examples |
| `/w/$address/holdings` | Every holding of the report ("See all" on phones) |
| `/w/$address/t/$mint` | The token page: what a full sale pays, the sell slider and Clean sale (the exit door), the route, pool activity, the 24 h price path, "What we see", Review sale and Sell on Jupiter |
| `/check` | Check before you buy. `?mint=` checks a token; `?mint=&usd=` runs the round trip. A link with no amount opens at $100 |
| `/watch` | Watch: alerts by web push |
| `/how` | How we calculate: every rule, printed from the same constants the engine uses |
| `/s/$pct` | A shared result: "My wallet is 72% real." and its card |
| `/lab/tokens` | Design token swatches; 404 in production unless `LOWTIDE_LAB=1` |

The app pages share one shell: a tab bar on phones (Wallet, Check, Watch) and a sidebar from 1024 px. From 1024 px "How
we calculate" is a "?" at the right of each page header; below that it's a link at the foot of the page. Both open the
home page's How we calculate section, which links on to `/how`. The theme is dark on a first visit; Light, Dark and Auto
(follows the device) are a stored pick. Share pages are always dark.

### API

| Route | Answers |
| --- | --- |
| `GET /api/health[?probe=1]` | Always 200 while the process runs: version, commit, `coingeckoPlan` (`pro`, `demo` or `none`), `coingeckoKey` (`ok`, `missing` or `rejected` once known, never the key) and each source's health. `probe=1` first makes one light call to each source |
| `GET /api/wallet/$address[?snapshot=]` | `WalletReport`. May be partial: see Progressive reports |
| `GET /api/token/$mint?address=[&snapshot=]` | `TokenDetail`, from the report's own snapshot while it's kept |
| `GET /api/token-info/$mint` | `TokenInfo` for Check: name, price, pools and the seven checks. No quotes |
| `GET /api/check?mint=&usd=` | `RoundTripCheck` (`usd` from 1 to 1,000,000) |
| `GET /api/market-lists` | Check's starting lists (trending and new pools), six rows each |
| `/api/watch/**` | The Watch API (see Watch) |
| `GET /api/og/site`, `/api/og/site-square`, `/api/og/share/$pct`, `/api/og/share-square/$pct` | Social and Blink images |
| `GET /actions.json`, `/api/actions/**` | The Blink (see Share links and the Blink) |

Errors are always `{ error: ApiError }` with `cache-control: no-store`: 400 `invalid_address` / `invalid_request`, 422
`not_a_wallet` (a token mint or another account, not a wallet) / `too_many_accounts` (more token accounts than one
report reads), 404 `not_found`, 405 `method_not_allowed` (with `Allow`), 429 `rate_limited`, 503 `upstream_unavailable`
(with the source, `retryAfterSec` and, for CoinGecko, `keyStatus`), 503 `service_unavailable` (Watch is off or full),
500 `internal`. "No buyers" is never an error: it's a normal answer whose row has `quote.kind = 'no_route'`. Any `/api`
path or method with no route gets a JSON 404 or 405 before anything renders (`src/server/api-routes.ts`).

Page loaders call the engine through server functions (`src/server/fns.ts`) with the same answers and limits, so
server rendering never calls its own HTTP API.

## Data flow

```
address --> [1] Solana RPC ---> balances, mints, programs, transfer fees, frozen and empty accounts, network fee
                  |
                  v
            [2] CoinGecko ----> price, 24h change, pools, name, symbol, logo (batched)
                  |
                  v
            [3] Jupiter ------> sell quote per token (whole amount -> USDC), plus a $1 cross-check sale
                  |
                  v
            [4] Engine -------> % real, status, exit door, gap, totals; one snapshot id; checked against the contract
                  |
                  v
            [5] API / loader -> WalletReport | TokenDetail | RoundTripCheck | TokenInfo (JSON)
                  |
                  v
            [6] UI -----------> screens; the CoinGecko credit and the source-health banner wherever data shows
```

1. **Solana RPC.** The address must be base58 that decodes to 32 bytes. `getTokenAccountsByOwner` runs once for SPL
   Token and once for Token-2022; `getMultipleAccounts` reads the mints' decimals, program, transfer-fee settings and
   metadata. Native SOL is valued as wrapped SOL. Tokens worth under $0.01 on screen and frozen accounts aren't quoted.
2. **CoinGecko.** Prices for every mint in as few calls as the plan allows. A mint without a price isn't a row (it's
   counted in `unpricedAccounts`) unless it's a lookalike.
3. **Jupiter.** `GET /swap/v1/quote` (ExactIn, 50 bps) from each token to USDC for the whole amount, biggest holding
   first. `outUsd` = USDC out x CoinGecko's USDC price. USDC itself is quoted into wrapped SOL.
4. **Engine.** % real = if sold now / on screen x 100, capped at 100 (see Cross-check). Gap = price slips + no buyers.
   Every number carries its source and time; unknown is `{ value: null, reason }`, shown as "Not available", never 0.
   The engine parses every answer against its contract before serving it; one that fails is a 500, never a wrong
   number.

### CoinGecko

The server calls CoinGecko with either key. A **Pro** key goes to `https://pro-api.coingecko.com/api/v3` in the
`x-cg-pro-api-key` header; a free **Demo** key to `https://api.coingecko.com/api/v3` in `x-cg-demo-api-key`. When both
are set the Pro key is used. The key is server-only: never sent to the browser, logged or put in an answer. Code:
`src/engine/sources/coingecko/` (`index.ts` lists the endpoints by file).

| Endpoint | Batch (Pro / Demo) | What Lowtide takes | Cached | On Demo |
| --- | --- | --- | --- | --- |
| `/onchain/simple/networks/solana/token_price/{addresses}?include_24hr_price_change=true` | 100 / 30 | Price and 24 h change of every token held (the on-screen value) | 30 s | Yes ([doc](https://docs.coingecko.com/demo/reference/onchain-simple-price)) |
| `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | 50 / 30 | Name, symbol, logo, total reserve, 24 h volume, top pool, pool activity: the Dead rule, the "bigger than all the money in its pools" line, Watch's pool alerts | 5 min | Yes ([doc](https://docs.coingecko.com/demo/reference/tokens-data-contract-addresses)) |
| `/onchain/networks/solana/tokens/{address}/pools?page=1` | 1 | The token's first 20 pools: pool count and the 3 largest for Check, and the Dead rule when the top pool looks empty | 5 min | Yes, page 1 ([doc](https://docs.coingecko.com/demo/reference/top-pools-contract-address)) |
| `/onchain/networks/solana/pools/multi/{addresses}` | 30 / 30 | Fee %, size, age and volume of the pools a sale goes through | 1 h | Yes ([doc](https://docs.coingecko.com/demo/reference/pools-addresses)) |
| `/onchain/networks/solana/tokens/{address}/info` | 1 | Holders, top-10 share, creator share | 15 min | Yes ([doc](https://docs.coingecko.com/demo/reference/token-info-contract-address)) |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=15&limit=96` | 1 | The token page's 24 h price path | 5 min | Yes ([doc](https://docs.coingecko.com/demo/reference/pool-ohlcv-contract-address)) |
| `/onchain/networks/solana/trending_pools` and `/new_pools`, `?include=base_token,quote_token` | 1 | Check's starting lists, first page | 60 s | Yes, page 1 ([trending](https://docs.coingecko.com/demo/reference/trending-pools-network), [new](https://docs.coingecko.com/demo/reference/latest-pools-network)) |
| `/coins/list?include_platform=true` | | Every coin's Solana mint: a coin's own mint is never a lookalike | 24 h | Yes ([doc](https://docs.coingecko.com/demo/reference/coins-list)) |
| `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1..2` | | The 500 biggest coins, the lookalike reference | 24 h | Yes ([doc](https://docs.coingecko.com/demo/reference/coins-markets)) |

The "On Demo" column comes from CoinGecko's Demo API reference; I built Lowtide with a Pro (Analyst) key and test the
Demo path with mocks built from those docs (`src/engine/coingecko-plan.test.ts`), not with a live Demo key. No
endpoint, parameter or field Lowtide uses is paid-only. What differs on Demo
([rate limits](https://docs.coingecko.com/docs/errors-and-rate-limits)):

- **100 calls a minute** (every answer counts, errors too) and **10,000 a month**. The engine lets 90 calls start in
  any 60 s and queues the rest, so a big wallet waits its turn instead of meeting a 429.
- **30 addresses a call**, so a wallet of 90 tokens takes 4 price calls instead of 1.
- **CoinGecko's own cache is longer**: Demo answers can be up to 60 s old when they arrive.
- **Watch spends the month fast**: each check of a watched wallet takes at least two calls, so one wallet every 5
  minutes uses at least 576 calls a day. For Watch on Demo, a longer `LOWTIDE_WATCH_EVERY_MINUTES` fits better.

**Cross-check with a $1 sale.** Next to the whole-bag quote, Jupiter is asked for a $1 sale (the whole bag when it's
worth less). "On screen" is always the CoinGecko price; the cross-check never changes it.

- CoinGecko more than 10% above what $1 gets (`screen_above`): "What we see" says "The screen price is 45% higher than
  what even a $1 sale gets right now." The difference stays in "Price slips as you sell".
- $1 gets more than 10% above CoinGecko (`quote_above`): the screen price is behind. A full sale that beats it shows %
  real as "≈100" (capped, `priceLag`) with a note.
- A bag worth under $1 on screen is never flagged: its whole sale is the probe.
- When a row's on-screen value is more than all the money in the token's pools (the larger of CoinGecko's total reserve
  and the sum of the pools it lists), "What we see" adds "Your screen value is more than all this token’s pools have to
  sell into ($X)."

**Attribution.** Every screen, card and Blink description with CoinGecko data says "Powered by CoinGecko API", linked to
<https://www.coingecko.com/en/api>. `npm run hygiene:attribution` fails the build if a page loses it.

### Solana RPC

`src/engine/sources/rpc.ts`. Only a public address is needed.

| Method | What for | Cached |
| --- | --- | --- |
| `getBalance` | Native SOL | 30 s (the snapshot) |
| `getTokenAccountsByOwner` x2 (jsonParsed) | Balances under SPL Token and Token-2022; frozen accounts; empty accounts and the rent each holds; empty Token-2022 accounts still holding withheld fees | 30 s |
| `getMultipleAccounts` (100 per call) | Decimals, program, Token-2022 transfer-fee settings, metadata name and symbol | 1 h |
| `getEpochInfo` | Which transfer-fee setting is in force | 10 min |
| `getLatestBlockhash`, `getFeeForMessage`, `getRecentPrioritizationFees` | Network fee per sale: the base fee for one signature plus the median recent priority fee x 300,000 compute units | 60 s |

Clean-up rent is measured per account, not a constant. An empty Token-2022 account with withheld transfer fees is
marked `hasWithheldFees`: a plain close fails until those fees are harvested to the mint.

### Jupiter

`src/engine/sources/jupiter.ts`, keyless `https://lite-api.jup.ag` by default (`JUPITER_BASE_URL` changes it). Three
answers are kept apart: a route (`outAmount` already nets pool fees, price impact and Token-2022 transfer fees), no
route (a real 0: "No buyers"), and an error (unknown: "Not available", left out of the totals). The token page samples
17 sizes for Clean sale, the exit door (`CURVE_SIZES_PCT` plus the probe). Check quotes USDC to the token for $50, $100,
$500, $1,000 and the amount asked, then sells exactly what comes out back to USDC; USDC itself isn't quoted there
(`same_as_base`). Sell on Jupiter (`src/lib/jupiter-link.ts`) only opens jup.ag with the token, USDC and the amount
filled in; Lowtide never builds a transaction.

## Rules

Every number lives in `src/contracts/rules.ts`; the words in `src/contracts/labels.ts`.

| Status | When |
| --- | --- |
| Sells in full | The whole-bag quote pays at least 95% of the on-screen value |
| Price slips | It has a route but pays under 95% |
| No buyers | No route, but CoinGecko's biggest pool for the token still holds money |
| Dead | No route, and no pool at all, or the biggest pool holds under $100 **and** traded under $1 in 24 h |
| Lookalike | Same symbol or name as one of CoinGecko's 500 biggest coins, with a different mint (or a copy of a coin with no Solana mint, like a Solana "BTC") |
| Not available | The quote call failed. Never 0, never No buyers |
| Checking | The quote is still on its way |
| Not checked | Worth under $0.01 on screen, or the account is frozen |

A failed quote is always Not available; otherwise a lookalike is always Lookalike. **Exit door** ("Clean sale" in the
app): the largest sampled size that keeps 95%. The wallet report samples two sizes, so it can say "Part of bag"; the
token page places it ("Up to $300").

**Check's verdict** runs seven checks (pool age, 24 h price move, top 10 wallets, creator share, lookalike name, token
fee (a Token-2022 transfer tax), and token controls (whether someone can still mint more or freeze accounts)), each with
one line when it stands out. A check that couldn't be read says Not available and never stands out.

**Contracts.** The schemas run their invariants in `superRefine`: rows in the totals add up to `onScreenUsd` and
`ifSoldNowUsd`, the gap's two parts add up to the gap, status counts match the rows, every row shares the snapshot id,
no NaN, no blank labels. Raw token amounts are u64 strings parsed as BigInt. Fees inside a quote are shown
(`feesInQuote`, `fees.*`) but never subtracted again; the network fee is shown on top, in SOL.

### Progressive reports

A wallet with many tokens needs many quotes, so a report can arrive in steps.

1. `GET /api/wallet/$address` answers about 2 s after the request with whatever is ready: it always waits for the
   balances and prices, then gives the quotes at least 0.5 s.
2. Rows still waiting say `checking`; the totals cover the rows quoted so far (`partialTotals`), and `progress` says
   how many are done and when to ask again.
3. The client asks `?snapshot=<snapshotId>`: the same snapshot (same balances and prices) as soon as another row is
   in, or after about 2.5 s, until `progress.complete`.
4. A snapshot is kept for 10 minutes. The freshness label stays Live for 30 s (`REPORT_TTL_MS`); after that it turns
   amber with Refresh, so a press always brings newer quotes.

### Example baskets

Two labelled examples, neither anybody's wallet: real tokens at fixed example amounts, priced and quoted live like any
wallet (`src/engine/example-basket.ts`). **Simple** (`example-basket`): SOL, JUP, BONK, DELIA, INFINITE, TED, from easy
to sell to hard. **Messy** (`example-messy`): ZCAT, PEPE, DEV, Rabbit, JUP, TED, picked for the hard cases (a transfer
tax, a lookalike, no buyers, a dead token). Their amounts are fixed, so they need no balances. When the RPC can't give
Simple's mint facts, it uses fixed facts that can't change on chain; Messy has no such fallback (one of its tokens
still has a mint authority). A token CoinGecko no longer prices isn't a row: on 10 Dec TED had no price, so Simple
showed five tokens and Messy no Dead token.

The recorded `fixtures/example-basket.json` (2 Dec) and `fixtures/example-messy.json` (7 Dec) are for tests, and the
home page also falls back on them when the live example can't come (busy, down, a key problem or an error; not when
offline). They're labelled "recorded" with their own date and loaded with a dynamic import, so each ships as a chunk of
its own (`example-basket-<hash>.js`, `example-messy-<hash>.js`). `hygiene:demo` fails the build if recorded or test data
shows up anywhere else in `.output/`, and `.dockerignore` keeps only these two fixtures for the image. The home page's
feature cards read the server's cached example answers, with a dated snapshot as the fallback.

## Caching and freshness

| Data | Source | Kept for |
| --- | --- | --- |
| Built report (snapshot) | Engine, per address | 30 s for new views; polls by id for 10 min |
| Price, 24 h change | CoinGecko | 30 s (half the 60 s target) |
| Name, symbol, logo, top pools; a token's pool list; price path | CoinGecko | 5 min |
| Route pools' fee, size, age | CoinGecko | 1 h |
| Holders, top-10, creator | CoinGecko | 15 min |
| Lookalike reference | CoinGecko | 24 h |
| Check's starting lists | CoinGecko | 60 s, shared by every visitor |
| Sell quotes | Jupiter, per input, output and raw amount | 10 s (inside the 40 s target) |
| Round trip | Engine, per mint and amount | 20 s |
| Token info | Engine, per mint | 30 s |

Freshness targets are `FRESHNESS_TTL_SEC`: CoinGecko 60 s, Jupiter 40 s, RPC 30 s. A value is `live` within its
target, `recent` within five times it, `stale` after. Each screen's time is its oldest price and oldest quote.
Concurrent requests for the same URL share one call, and a token read for one wallet is free for the next.

### Rate limits and backoff

I measured these on 2 Dec 2026 from response headers and a short, paced ramp:

| Source | Measured | Engine budget |
| --- | --- | --- |
| Jupiter `lite-api` | 100 quotes per 10 s per IP | 90 per 10 s, 8 at a time, one queue, biggest holding first |
| Public Solana RPC | Per method per 10 s: `getTokenAccountsByOwner` 10, `getMultipleAccounts` 50, `getRecentPrioritizationFees` 20, `getLatestBlockhash` 100, `getBalance` and `getEpochInfo` 150 | 90% of each; 4x on a dedicated `SOLANA_RPC_URL`, steered by its 429s |
| CoinGecko Pro | About 500 calls a minute | 80 per 10 s, 6 at a time |
| CoinGecko Demo | Not measured; the docs say 100 a minute | 90 per 60 s, 6 at a time |

Jupiter documents 30 requests a minute per IP for keyless `api.jup.ag`
([rate limits](https://developers.jup.ag/docs/portal/rate-limits)) and is phasing `lite-api` out
([migration](https://developers.jup.ag/docs/portal/migration)); `lite-api`'s own limit isn't documented.

On a 429 the engine honours `Retry-After`, else backs off 1, 2, then 4 s with jitter, inside the request's deadline.
After that it serves the last good value if it's younger than 10 times its target, marked with its age, or says "Not
available". Never 0, never "No buyers".

## Share links and the Blink

A share link (`/s/72`) holds one whole number from 0 to 100, at most two marks (`example=1`, `about=1` for "≈100") and,
when the sharer leaves it on, the biggest leak ("TED is 90% of the missing 25%.") signed by the server with
`SHARE_SECRET` (HMAC-SHA256). Without the secret, links never carry a leak. Percentages and at most one public token
symbol: no amounts, no address. Code: `src/contracts/share-link.ts`, `share-leak.ts`, `src/engine/share-sign.ts`.

**The Blink** (`src/server/actions*.ts`, `src/routes/actions[.]json.ts`, `src/routes/api/actions/`) follows the Solana
Actions spec v2.4 on mainnet, and is read-only: its buttons are `post` and `external-link`, never a transaction.

| Route | Answers |
| --- | --- |
| `GET /actions.json` | Maps `/s/*` to `/api/actions/share/*` and `/` to `/api/actions/check` |
| `GET /api/actions/share/$pct` | The shared result with an address field: **Check** (any address) and **Check my wallet** |
| `GET /api/actions/check` | The same buttons, with the site's question |
| `POST /api/actions/check` | Checks the address with the real engine, waiting up to 7.5 s for every quote (8 s hard deadline), and answers in place: "This wallet is 54% real" with **Full report** and, for the connected wallet or an example, **Share on X** |
| `POST /api/actions/report`, `POST /api/actions/share-x/$pct` | Links to the full report and to an X post with the result |

These routes send `Access-Control-Allow-Origin: *` as the spec requires; nothing else does. Icons are square
(`/api/og/share-square/$pct`, `/api/og/site-square`). Links are absolute, from `VITE_SITE_URL` (in production without
it, the request's own host; forwarded host headers aren't trusted). Blink clients fetch public https URLs only, so
testing one needs a deployment. Few clients show Blinks today, so the share page is the main path.

## Watch

Alerts by web push for one wallet, with no account (`src/server/watch/`, the loop started by
`src/server/plugins/watcher.ts`, the push handlers in `public/sw.js`). Creating a watch returns a `watchId`, the only
key to it, which the device keeps.

| Route | Answers |
| --- | --- |
| `GET /api/watch/config` | `push` (`ready` or `not_configured`), the VAPID public key, the check interval |
| `POST /api/watch` | 201 `WatchState` for a new watch (address, rules, the browser's push subscription) |
| `GET`, `PATCH`, `DELETE /api/watch/$watchId` | Read, change (`enabled`, `rules`) or delete a watch |
| `POST /api/watch/$watchId/test` | One test push (one a minute per watch) |

**Alerts** (pure rules in `src/server/watch/rules.ts`, numbers in `rules.ts`): `no_buyers` and `buyers_returned` (each
after 2 checks in a row), `pool_down` (the money in its pools falls 50% from its high in the last hour), `pool_emptied`
(the same, ending under $100), `pct_real_below` (your line), `token_left` and `wallet_emptied`. Token alerts only for
bags worth $1 or more. The same alert isn't sent again within 6 hours. Quiet hours keep the alert in the list without a
push. Texts use real numbers only.

**The watcher** checks each watched wallet every 5 minutes (`LOWTIDE_WATCH_EVERY_MINUTES`, 1 to 60), one wallet at a
time, reusing a visitor's fresh snapshot when there is one. Its calls go through its own 15% share of each measured
limit, below every visitor. That gives **12 wallets at 5 minutes** on the public endpoints (`LOWTIDE_WATCH_MAX_WALLETS`
overrides); past that, a new watch gets 503 `service_unavailable`. At most 5 watches per network and 2,000 in all. A
watch ends when its device hasn't opened it for 30 days, or its wallet has read empty for a day.

**Storage:** one JSON file per watch in `<LOWTIDE_DATA_DIR>/watches/` (default `.data/`), written atomically, folder
0700 and files 0600. **Push:** VAPID keys from the environment (all three, or Watch is off); payloads are encrypted by
the `web-push` package, and push endpoints must be on a known browser push service. With `LOWTIDE_OFFLINE=1` no push
leaves the server. One server instance only: two would check and push twice.

## Security

- **CSP with a nonce per request** (`src/server/security-headers.ts`): `script-src 'self' 'nonce-…'`, never
  `'unsafe-inline'`; the router puts the nonce on every inline script. HTML also gets `X-Frame-Options: DENY` and,
  over HTTPS, HSTS. CORS is off except on the Blink's routes.
- **Per-IP limits** (`src/server/rate-limit.ts`): bursts of 60 calls then 1 a second; calls that start new upstream
  work, bursts of 6 then 1 every 10 s. The client IP is the socket address, or behind `TRUSTED_PROXY_HOPS` private
  proxies (default 1) the `X-Forwarded-For` entry that many places from the end; an IPv6 address counts as its /64.
- **No addresses stored** for a pasted wallet: its report lives in memory for up to 10 minutes. The log never gets an
  address, a watch id, a key or a push endpoint.
- **Private preview gate** (`src/server/preview-gate.ts`): off unless `PREVIEW_PASSWORD` is set. With it, every page
  and API answer needs the password (a signed cookie) except `/api/health` and a few static app files.

## Run, test and deploy

**Settings** (`.env.example` explains every line; values go in `.env.local`, which git ignores):

| Name | For | Needed? |
| --- | --- | --- |
| `COINGECKO_DEMO_API_KEY` or `COINGECKO_PRO_API_KEY` | CoinGecko (server only). Pro wins when both are set | Yes, for any data |
| `SOLANA_RPC_URL` | Solana RPC. Empty: the public mainnet-beta endpoint | No |
| `JUPITER_BASE_URL` | Jupiter. Empty: keyless `https://lite-api.jup.ag` | No |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Watch. Make a pair once with `npx web-push generate-vapid-keys` | Only for Watch |
| `SHARE_SECRET` | Signs the biggest leak in share links (32+ characters) | No |
| `VITE_SITE_URL` | Public origin for share links and the Blink (built in) | In production |
| `TRUSTED_PROXY_HOPS` | Proxies in front of the server (default 1) | No |
| `LOWTIDE_DATA_DIR`, `LOWTIDE_WATCH_EVERY_MINUTES`, `LOWTIDE_WATCH_MAX_WALLETS` | Watch storage, interval, capacity | No |
| `PORT`, `HOST` | Production server address (default port 3000) | No |
| `PREVIEW_PASSWORD` | A password for a private preview (see Security) | No |
| `VITE_SOLANA_RPC_URL` | Another Solana RPC origin the browser may call (added to the CSP) | No |
| `SOURCE_COMMIT`, `GIT_COMMIT`, `COMMIT_SHA` | The commit `/api/health` shows (deploy platforms set one) | No |
| `LOWTIDE_OFFLINE` | `1` makes no outside calls (CI; in `.env.test.example`) | No |

**Docker** (no key is built into the image):

```bash
docker build -t lowtide .              # optional: --build-arg VITE_SITE_URL=https://your.domain
docker run --rm -p 3000:3000 -v lowtide-data:/data \
  -e COINGECKO_DEMO_API_KEY -e VAPID_PUBLIC_KEY -e VAPID_PRIVATE_KEY -e VAPID_SUBJECT lowtide
```

The `/data` volume keeps the watches across restarts.

**Tests and CI.** Everything runs offline (`LOWTIDE_OFFLINE=1`), with no key. `npm run ci` (`scripts/ci/run-all.mjs`)
runs 16 steps and prints a PASS/FAIL summary: lint, format, typecheck (two passes: server and browser code), unit tests,
the secret scan, forbidden words, the no-wallet-addresses check, the CoinGecko credit check, the typography check, the
design check, the build, no recorded or test data in the build (apart from the two labelled example recordings, each in
its own chunk), the bundle budget (170 KB gzip first load), the Chromium install, Playwright e2e on a phone (390x844)
and a desktop (1440x900) with axe, and Lighthouse budgets. The e2e suite has no fixed waits and runs with no retries.
Its servers use ports 4310 to 4314 (`LOWTIDE_PORTS` picks another range).

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests (Vitest), including the engine's golden run on recorded responses |
| `npm run lint`, `npm run typecheck` | ESLint, TypeScript |
| `npm run hygiene` | The hygiene checks; its last step (no recorded or test data in the build) needs `npm run build` first |
| `npm run e2e`, `npm run lighthouse` | One CI step each; both need `npm run build` first |
| `npm run e2e:webkit` | Optional: the phone tests on WebKit (`npx playwright install webkit` first) |
| `npm run smoke:live [-- <url>]` | Read-only checks against a running server |
| `npm run fixture:record`, `npm run fixture:build`, `npm run fixture:messy` | Re-record the example baskets (needs a key) |

The forbidden-words check reads its list from `FORBIDDEN_STRINGS_FILE` and skips that part with a note when it isn't
set. The e2e route mocks (`e2e/support/app-mock.ts`) are checked against the same zod schemas as the server.

## Known risks

- **CoinGecko key term.** My Pro key ends on 31 Dec 2026. The code doesn't fall back by itself: a key CoinGecko
  rejects makes every data screen say so (`keyStatus: rejected`). Removing `COINGECKO_PRO_API_KEY` and setting
  `COINGECKO_DEMO_API_KEY` moves the app to Demo.
- **Quote throughput.** A cold wallet needs two quotes per token worth $1 or more. On 2 Dec a cold report for real
  wallets of 10 to 30 rows took 0.6 to 1.2 s; six at once, the last ones arrived partial and were complete by 12.6 s.
- **Public RPC.** 10 `getTokenAccountsByOwner` calls per 10 s means about one new wallet every 2 s for everyone; past
  that, visitors queue (a partial report, or a 503 after 25 s). A dedicated `SOLANA_RPC_URL` lifts it.
- **Keyless Jupiter** may need a key or move; `JUPITER_BASE_URL` is configurable.
- **Few Blink clients.** Phantom's docs say it no longer supports Blinks, so a post on X will most likely show the share
  page's card. Blink clients that proxy requests would share one IP's limits.
- **Price lag.** CoinGecko's price can trail the pools; % real is capped at 100 with a note, and the cross-check says
  when a $1 sale beats the screen price.
- **Stale prices on unsellable tokens.** CoinGecko keeps a price for tokens nobody can sell, so the on-screen total of
  such wallets can swing while % real stays right.
- **Pool fees are mostly not listed.** CoinGecko fills `pool_fee_percentage` mostly for Raydium CLMM pools, so the fee
  split is often unknown (`fees.poolFeeLegs` says how many legs were covered). The quotes include pool fees either way.
- **Lookalikes** are matched on name and symbol, so an honest small token sharing a big coin's symbol is flagged too.
- **Watch** fits 12 wallets at 5 minutes on one server instance.
- **Fixture age.** The examples were recorded on 2 and 7 Dec, and the home page's recorded fallback shows those dates;
  `npm run fixture:record`, `fixture:build` and `fixture:messy` re-record them.

## Token-2022 transfer fees (checked 2 Dec 2026)

Question: does Jupiter's quoted `outAmount` already take off a Token-2022 transfer fee, or would the seller get less?

How: I ran read-only `simulateTransaction` (no signature, no funds moved) on real Jupiter swap transactions for BERN, a
Token-2022 token with a 2.69% transfer fee, built for a holder's public address. I saved no address.

- **Sell (BERN to USDC):** the fee is withheld at the pool's vault (2.69% of the amount sent), and the USDC the seller
  receives equals the quote's `outAmount`.
- **Buy (SOL to BERN, 0.01 SOL):** the pool sent 83,499,032 raw units; 2.69% (2,246,124) was withheld at the buyer's
  account; the buyer's balance rose by 81,252,908, exactly the quote's `outAmount`.

So both legs of a quote are net of the transfer fee. The engine doesn't subtract it again: each quoted row shows it as
`feesInQuote.transferUsd` (an estimate), and Check shows a fee paid on the way in and again on the way out.

## Jupiter per-leg pool fees (checked 2 and 3 Dec 2026)

Question: does Jupiter's quote give a fee per route leg (`routePlan[].swapInfo.feeAmount`), so pool fees could come
from the quote?

How: I read every quote in the 2 Dec recordings, three new quotes on 3 Dec (SOL, JUP and BONK on different venues) and
the 3 Dec golden recording (65 quotes, 95 legs), all on keyless `/swap/v1/quote`, plus one keyless `/ultra/v1/order`.

- **`/swap/v1/quote`:** no leg carries `feeAmount` or `feeMint`. `swapInfo` holds only `ammKey`, `label`, the mints and
  the amounts.
- **`/ultra/v1/order`:** its `feeBps: 10` is Jupiter's own 0.1% platform fee, not a pool fee; its legs carry no fee
  either.

So there's no reliable per-leg pool fee from Jupiter. The engine uses CoinGecko's `pool_fee_percentage` for the pools a
route goes through (an estimate; unknown when not listed, never 0). The quote's `outAmount` already nets every pool
fee, so "If sold now" is right either way; only the split shown under "fees inside the quote" is partial.
