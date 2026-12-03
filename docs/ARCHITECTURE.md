# Lowtide architecture

Lowtide answers one question: if this Solana wallet sold everything now, what would it really get? For each token it
puts the CoinGecko price ("on screen") next to a live Jupiter sell quote ("if sold now") and explains the gap in plain
English. This document is the map of the code.

Read it before you add a file.

## Stack

| Piece | Choice |
| --- | --- |
| App | TanStack Start 1.170 (file routes, server routes, server functions), React 19, Vite 8 |
| Server | Nitro 3, node-server preset. `npm run build` writes `.output/`, served with `node .output/server/index.mjs` |
| Styles | Tailwind CSS v4. The A · Midnight v2 tokens live in `src/styles.css` (`@theme`) and are mirrored in `src/design/tokens.ts` |
| Type | Geist variable, self-hosted subset, tabular figures on by default |
| Contracts | zod 4 schemas with inferred types (`src/contracts/`) |
| Tests | Vitest (unit), Playwright with axe (phone and desktop), Lighthouse (budgets) |
| Image | `Dockerfile`: Node 20 slim, healthcheck on `/api/health`, runs as `node` |

## Module map

```
src/
  contracts/      Shared data contracts (zod) and the rules every payload keeps. THE interface between the engine and the screens.
    index.ts        Server and engine entry: schemas plus types ("@/contracts").
    client.ts       Browser entry: constants, labels, rules and types, with no zod ("@/contracts/client").
    primitives.ts   Known/Unknown values, sources, timestamps, % real, freshness, attribution, example info.
    quote.ts        One Jupiter quote outcome: quoted | no_route | error | not_quoted.
    wallet-report.ts, token-detail.ts, round-trip.ts, watch.ts, share.ts, source-health.ts, api.ts
    invariants.ts   Cross-field checks (sums, gap breakdown, statuses, snapshot ids, no NaN, no blank labels).
    rules.ts        Rule constants: the 95% line, cross-check (and its plain-English rule), Dead and dust lines, refresh
                    targets, curve and round-trip sizes.
    labels.ts       The words the UI uses for statuses, sources and unknowns.
    test-factory.ts Synthetic builders for unit tests only.
  design/tokens.ts  Token values in TypeScript, plus contrast checks.
  styles.css        Tailwind theme tokens, CSS variables, Geist, base layer, shell CSS.
  lib/              format.ts (money, %, amounts, short addresses), lab-flag.ts.
  server/           Server-only code: http.ts (JSON and errors), api.ts (the data API), fns.ts (server functions for
                    loaders), rate-limit.ts (per-IP limits), health.ts, security-headers.ts, compress.ts, lab.ts.
  engine/           Server only. Turns sources into contract payloads.
    sources/          rpc.ts, coingecko.ts, jupiter.ts (clients), schemas.ts (zod for every upstream answer).
    upstream.ts       The one way out: limiter turn, timeout, 429 backoff, zod check, health bookkeeping.
    limiter.ts, cache.ts, health.ts, context.ts (limits, config, clock; measured limits in its header).
    snapshot.ts       One wallet snapshot: holdings, facts, prices, then quotes filling in.
    report.ts, token.ts, check.ts  WalletReport, TokenDetail, RoundTripCheck from a snapshot.
    token-info.ts     TokenInfo (name, CoinGecko price, pools) for Check before you buy.
    classify.ts, amounts.ts, lookalike.ts, words.ts  Rules, BigInt amount maths, lookalikes, plain-English lines.
    engine.ts         Snapshot store, parse-before-serve, getEngine(). transport.ts: record and replay (tests only).
  components/       Attribution, SourceHealthBanner, ExampleLabel, EmptyState, PageHeader, RouteStates, Icon,
                    shell/ (AppShell, NavLinks, Logo, nav.ts). New: components/app/, components/landing/.
  routes/           File routes (see the route map). routeTree.gen.ts is written by the router plugin.
  server-entry.ts   Adds security headers and compression to every response.
public/brand/       Mark, lockups, favicon, app icon.
fixtures/           example-basket.json (built), recorded/<UTC time>/ (raw responses), golden test,
                    engine/<UTC time>/ (the engine golden run: calls, expected numbers, manifest).
scripts/ci/         Local CI: run-all, hygiene checks, e2e and Lighthouse runners, bundle budget, screenshots.
scripts/fixtures/   record-example-basket.mjs (calls the APIs), build-example-basket.ts (pure, deterministic),
                    record-engine.ts and engine-golden.ts (the engine golden run).
scripts/smoke-live.ts  Read-only checks against a running server.
scripts/canary-live.ts The real engine against the real sources, run by hand.
e2e/                Playwright specs and fixtures.
```

## Route map

### Pages

| Path | File | Now | Next |
| --- | --- | --- | --- |
| `/` | `routes/index.tsx` | Landing: paste an address, the live example basket, how it works, FAQ, the credit; own header (no app chrome). The nav's "Connect wallet" opens the app's connect sheet; its code (and the wallet code) loads on the tap only | |
| `/w/$address` | `routes/_app/w/$address/route.tsx` (validates), `index.tsx` | Wallet report. The HTML carries the frame and the loading hero in words (the first paint's main text) and an inline script that starts `GET /api/wallet/$address` while the app loads (used once). The report view, share and clean-up sheets load when needed. Bad address shows the plain error; `example-basket` shows "Example basket" | History beyond this tab |
| `/w/$address/t/$mint` | `routes/_app/w/$address/t/$mint.tsx` | Title, empty state | Token page: exit-door curve, tiles, "What we see" |
| `/check` | `routes/_app/check.tsx` | Check before you buy. Steps in the URL: none, `?mint=` (a pasted token first gets `GET /api/token-info/$mint`: name, symbol, logo, price, pools, the credit; then the amount), `?mint=&usd=` (`GET /api/check`, the round trip). 400/404/429/503 say why, with no amount step | |
| `/watch` | `routes/_app/watch.tsx` | Watch, to watch-api-spec.md: `GET /api/watch/config` (`not_configured`, or a server without the Watch API, shows "Alerts aren't switched on yet" and no button); "Turn on alerts" asks for notifications only on the tap, then `POST /api/watch`; the watchId is the only thing kept on the device (localStorage). Alerts newest first, last checked, test alert, pause (`enabled: false`), rules (quiet hours stored in UTC, shown in local time), stop watching (`DELETE`). iPhone outside the Home Screen gets the iOS 16.4+ hint; blocked or unsupported devices say so. The example alert shows only where no real alert exists, labelled. Types: local mirror `components/app/watch/watch-contract.ts` until they land in `src/contracts` | Swap the mirror for the contracts; push handlers in `public/sw.js` |
| `/how` | `routes/_app/how.tsx` | What each number means, status words (from `labels.ts`) | Full method page |
| `/s/$pct` | `routes/s/$pct.tsx` | A shared result: "My wallet is 72% real." from the server's `report.share` only. The link holds the whole percent (0 to 100) and at most two marks, `example=1` (the example basket) and `about=1` ("≈100", price lag); anything else redirects to `/`. Its social image is `GET /api/og/share/$pct` with the same marks (the percent only, no other facts). No address, no amounts | |
| `/lab/tokens` | `routes/lab/tokens.tsx` | Token swatches and type scale. Dev only: 404 in production unless `LOWTIDE_LAB=1` | Component lab |

`routes/_app.tsx` is the app layout: a bottom tab bar on phones (Wallet, Check, Watch) and a sidebar from 1024 px
(adds "How we calculate"). It also holds the skip link and the source-health banner slot. `/` has no app chrome.

### API

| Route | Answers | Errors |
| --- | --- | --- |
| `GET /api/health` | `Health` (always 200 while the process runs). Source health from the calls the engine made; `?probe=1` first makes one light call to each source (cached, per-IP limited) | None |
| `GET /api/wallet/$address[?snapshot=]` | `WalletReport` for a wallet or `example-basket` (live prices and quotes, labelled "Example basket, live prices and quotes"). May be partial: see Progressive reports | 400 `invalid_address` / `invalid_request`, 429, 503 |
| `GET /api/token/$mint?address=` | `TokenDetail`. `address` (a wallet or `example-basket`) is required | 400, 404 `not_found` (not held, or no price), 429, 503 |
| `GET /api/check?mint=&usd=` | `RoundTripCheck`. `usd` from 1 to 1,000,000 | 400, 404 (not a token, or no price), 429, 503 |
| `GET /api/token-info/$mint` | `TokenInfo` for Check before you buy: name, symbol, logo, program, CoinGecko price, pool summary, lookalike and transfer fee, the credit. No quotes. A token CoinGecko does not list still answers (name from on-chain metadata, price Not available) | 400 `invalid_address`, 404 (not a token, or no name anywhere), 429, 503 (balances or CoinGecko down) |

Errors are always `{ error: ApiError }` with the status from `API_ERROR_STATUS` and `cache-control: no-store`.
"No buyers" is never an API error: it is a normal 200 payload whose row has `quote.kind = 'no_route'`.

- **503 `upstream_unavailable`** when the balances (RPC) or the prices (CoinGecko) cannot be read, with the source and
  `retryAfterSec` when known. With `LOWTIDE_OFFLINE=1` (CI) every data route answers this, never made-up numbers.
- **429 `rate_limited`** per client IP (`src/server/rate-limit.ts`): bursts of 60 calls then 1 a second, and calls
  that start new upstream work (a wallet not cached, a token curve not yet taken, a round trip or token info not cached) bursts of
  6 then 1 every 10 s. Polls and cached answers cost no work. The client IP is the socket address, or behind a private
  proxy the last `X-Forwarded-For` entry (else `X-Real-IP`).
- **Server functions for loaders** (`src/server/fns.ts`): `fetchWalletReport({ data: { address, snapshot? } })`,
  `fetchTokenDetail({ data: { mint, address } })`, `fetchRoundTrip({ data: { mint, usd } })`,
  `fetchTokenInfo({ data: { mint } })`. Each returns
  `{ ok: true, value }` or `{ ok: false, status, error }`, the same answers as the HTTP routes, with the same limits.

## Contracts

All in `src/contracts/`; each schema exports its inferred type.

| Contract | For | Key rules |
| --- | --- | --- |
| `WalletReport` | Wallet screen, landing example, share | One `snapshotId` on every row. Rows in the totals sum to `onScreenUsd` and `ifSoldNowUsd`. `gap.priceSlipsUsd + gap.noBuyersUsd = gap.totalUsd`. Status counts match the rows. Every quote time sits inside `quotedFrom`..`quotedTo`. `progress` says whether every quote is in (see Progressive reports) |
| `Holding` (row) | Wallet rows, token page | `onScreenUsd = amount x price`, and the price is always CoinGecko's. `screenAboveSmallSale` is set exactly when `crossCheck.kind = 'screen_above'`. A quoted row's `sellNowUsd` equals the quote's `outUsd`. `no_route` means a measured 0 and the status No buyers, Dead or Lookalike. A failed quote means the status `unavailable`, an unknown sell value and the row left out of the totals. A row still waiting for its quote says `checking`; a row we chose not to quote (dust, frozen) says `not_checked`; both stay out of the totals. `feesInQuote` is set exactly when the quote found a route |
| `QuoteOutcome` | Inside rows and curves | `quoted`, `no_route`, `error` and `not_quoted` are four different things and never mix |
| `TokenDetail` | Token page | The row, the curve (2 to 24 points; errors are gaps, not zeros) and the tiles share the snapshot id. Each quoted curve point carries Jupiter's minimum out (`minReceived`, from `otherAmountThreshold` at 0.5% slippage) and its `route` (`RouteStep[]`: venue, pool, in and out mint and symbol, amounts, split share); other points carry null for both. `fees` is the row's own `FeeEstimates` (one sale when the whole bag has a route; `networkFeePerSale*` either way). One AI line at most: labelled "AI explanation" and based only on numbers on the page |
| `RoundTripCheck` | Check before you buy | Amounts go up; a failed leg leaves the result unknown; no route back is a measured 0; always carries "if the price stays the same" |
| `TokenInfo` | Check before you buy (before the round trip) | The price is CoinGecko's, or Not available, never 0. `pools.count` is how many pools CoinGecko lists on the first page of the token's pool list (at most 20; `countCapped` when full, so there may be more), Unknown when the list could not be read. `pools.top` holds up to 3 of them, largest reserve first, each once. `totalReserveUsd` and `volume24hUsd` are CoinGecko's token totals, not a sum of the pools (a pool's reserve counts both of its tokens). `lookalikeOf` follows the wallet's lookalike rule. Up to six reasons. Cached 60 s per mint |
| `WatchAlert`, `WatchRules`, `WatchSubscription` | Watch | Example alerts carry `example: true` |
| `SharePayload` | Share card, Blink | Strict: percentage, token count, up to three logos and the time. No amounts, no address. The engine builds it on the server and sends it as `WalletReport.share` (null while the report is partial or % real is unknown): `pctReal` is the report's % real rounded down by `sharePctOf` (100 with the price-lag flag), `tokenCount` is the report's rows, `logos` the biggest rows in the totals, `example` whether it is the example basket. The report check rejects a payload that does not match its report. The recorded `fixtures/example-basket.json` leaves it out (app and landing tests clone that file and change it); `sharePayloadOf(report)` builds it from any complete report |
| `SourceHealth` | Banner, health route | A source that is not `ok` explains why in one plain line |
| `ApiError` | Every error | `invalid_address`, `invalid_request`, `not_found`, `rate_limited`, `upstream_unavailable`, `not_implemented`, `internal` |

The rules behind them:

- **Source and time on every number.** A `Known` value is `{ value, source, at }`. A value we worked out
  (`source: 'lowtide'`) lists its inputs in `from`.
- **Unknown is never 0.** A value we could not read is `{ value: null, reason }`, with an optional `source` and `note`.
  The UI shows "Not available".
- **Errors stay apart from "no buyers".** See `QuoteOutcome`.
- **% real is capped.** `PctReal.value` is capped at 100. `raw` keeps the measured ratio, and `priceLag` is set
  exactly when `raw` is over 100. The UI then shows "≈100" with the note.
- **Amounts are strings.** Raw token amounts are u64 decimal strings: parse them with BigInt.
- **Example data is labelled.** Example data uses the placeholder address `example-basket` and `example.label`, which
  starts with "Example". The `example` amount source is allowed only there.
- **Fees are shown, not subtracted.** Pool fees and Token-2022 transfer fees are already inside the quotes: Jupiter's
  `outAmount` nets both (checked by simulation, see Token-2022 transfer fees below). Each quoted row says how much of
  each is inside (`feesInQuote`, estimates), and the totals add them up (`fees.transferFeesUsd`, `fees.poolFeesUsd`,
  with `fees.poolFeeLegs` saying how many route legs list a pool fee). The network fee is paid on top, in SOL:
  `fees.networkFeeLamports` covers every sale of the report, `fees.networkFeePerSaleLamports` (and `...Usd`) one sale.
  None of them is subtracted again (`fees.inIfSoldNow: false`).
- **Parse before serving.** Schemas run the invariants in `superRefine`. The engine parses every payload before
  serving it. A payload that fails is a 500 `internal`, never a wrong number.

### Status rules

Each row gets one status. The thresholds live in `src/contracts/rules.ts`; the words in `labels.ts`.

| Status | When |
| --- | --- |
| Sells in full | The whole-bag quote pays at least 95% of the on-screen value (`SELLS_IN_FULL_LINE`) |
| Price slips | It has a route but pays under 95% |
| No buyers | No route for the whole bag, but CoinGecko's biggest pool for the token still holds money |
| Dead | No route, and either CoinGecko lists no pool at all, or the biggest pool holds under $100 (`DEAD_RESERVE_USD`) **and** traded under $1 in 24 h (`DEAD_VOLUME_24H_USD`). A missing volume counts as none; an unknown reserve does not count as empty |
| Lookalike | Same symbol or name (ignoring case and punctuation) as one of the 500 biggest coins on CoinGecko, with a different mint, or copying a coin that has no Solana mint at all (a Solana "BTC": `lookalikeOf.mint` is null and `coingeckoId` names the coin). The biggest matching coin wins. A mint CoinGecko lists as a coin's own Solana mint is never a lookalike. Native SOL counts as the wrapped SOL mint |
| Not available (`unavailable`) | The quote call failed (rate limit, timeout, bad answer). Never 0, never No buyers |
| Checking | The quote is still on its way (partial report) |
| Not checked | We chose not to quote: worth under $0.01 on screen (`DUST_LINE_USD`), or the account is frozen |

Precedence: a failed quote is always Not available; otherwise a lookalike is always Lookalike. Rows with no CoinGecko
price are not rows at all (they are counted in `unpricedAccounts`), unless they are lookalikes.

### Progressive reports

A wallet with many tokens needs many quotes, and keyless Jupiter allows about 10 a second for the whole server. So a
report can arrive in steps (additive: a client that ignores `progress` still gets a valid report).

1. `GET /api/wallet/$address` answers within about 8 s of the request (and at least 1.5 s after the balances are
   read). If every quote is in, `progress.complete` is true and `pollAfterMs` is null.
2. Otherwise rows still waiting say `checking` (`quote.kind = 'not_quoted'`, `reason: 'pending'`), the totals cover
   the rows quoted so far, and `progress` says `{ complete: false, rowsDone, rowsToQuote, pollAfterMs: 1000 }`.
3. The client waits `pollAfterMs`, then asks `GET /api/wallet/$address?snapshot=<snapshotId>`. Each poll returns the
   same snapshot (same id, balances and prices) as soon as another row is in, or after about 2.5 s.
4. Repeat until `progress.complete`. A snapshot is kept for 10 minutes; after that the poll starts a new snapshot (a
   new id), which the client shows in place of the old one.

Page loaders get the same through `fetchWalletReport({ data: { address, snapshot } })` (`src/server/fns.ts`).

**Imports.** Browser code (app and landing components and routes) imports from `@/contracts/client`, which has no zod.
Server and engine code imports from `@/contracts`. A unit test fails if zod reaches the client entry.

## Data flow

```
address --> [1] Solana RPC ----> balances, mints, programs, fees, frozen and empty accounts
                  |
                  v
            [2] CoinGecko -----> price, 24h change, reserve, name, symbol, logo (batched)
                  |
                  v
            [3] Jupiter -------> sell quote per token (whole amount, token -> USDC), $1 cross-check probe
                  |
                  v
            [4] Engine --------> % real, status, exit door, gap, totals; one snapshot id; parse against contract
                  |
                  v
            [5] API / server fn -> WalletReport | TokenDetail | RoundTripCheck (JSON)
                  |
                  v
            [6] UI ------------> route loader -> screens; credit and source-health banner on every screen
```

1. **Solana RPC.** The address is checked first (`isWalletAddress`: base58 that decodes to 32 bytes).
   - `getTokenAccountsByOwner`, once for SPL Token and once for Token-2022, gives the balances, frozen state and
     empty accounts. Empty accounts become clean-up rent, measured per account, and `cleanup.accounts` lists each one
     (account, mint, symbol when known, program, lamports), biggest rent first, up to 1,000. `hasWithheldFees` marks
     an empty Token-2022 account that still holds withheld transfer fees (its `transferFeeAmount` extension): a plain
     close fails until they are harvested to the mint (`HarvestWithheldTokensToMint`, which anyone may sign, can go
     first in the same transaction). Its rent still counts as reclaimable.
   - `getMultipleAccounts` on the mints gives decimals, the program and Token-2022 transfer-fee settings (the
     setting in force at the current epoch) and the Token-2022 metadata name and symbol.
   - The network fee per sale is the base fee for one signature (`getFeeForMessage` on a message with one signer)
     plus the median recent priority fee times an assumed 300,000 compute units.
   - Native SOL is valued as wrapped SOL. Several accounts of one mint are added up.
   - Dust (under $0.01 on screen) and frozen accounts are `not_quoted`.
2. **CoinGecko** (server only, key in the header).
   - The simple token price call takes 100 mints at once. A mint without a price is not a row (counted in
     `unpricedAccounts`) unless it is a lookalike, which is shown with its price unknown.
   - `tokens/multi?include=top_pools` (50 per call) gives the name, symbol, logo and the top pool (reserve, 24 h
     volume) for the Dead rule. It names one top pool per token (checked 3 Dec 2026 on six tokens, JUP and SOL
     included).
   - Token info adds `tokens/{a}/pools` (first page, up to 20 pools) for its pool count and the three largest pools.
   - `pools/multi` (30 per call) gives `pool_fee_percentage` for the pools a route goes through (pool fee estimates).
   - `/coins/list?include_platform=true` and the top 500 of `/coins/markets` give the lookalike reference (24 h).
   - The token page adds `info` (holders, top-10 and creator share) and the pool of the route's first leg (tiles).
3. **Jupiter.**
   - `GET /swap/v1/quote?inputMint=<token>&outputMint=USDC&amount=<whole raw amount>&slippageBps=50` (ExactIn), plus
     the cross-check probe ($1 at the CoinGecko price; for a bag worth less, the full sale is the probe). USDC itself
     is quoted into wrapped SOL.
   - `outUsd` = USDC out x the CoinGecko USDC price.
   - The token page samples 17 sizes for the exit-door curve (`CURVE_SIZES_PCT` plus the probe, in order of size),
     reusing the row's own two quotes (the probe and the full sale), and writes the door it finds back to the row.
   - The round trip quotes USDC to the token for $50, $100, $500, $1,000 and the amount asked, then sells exactly
     what comes out back to USDC.
4. **Engine.**
   - % real = sell now / on screen x 100.
   - Status: see Status rules.
   - Exit door: the largest sampled size that keeps 95%. The wallet report samples two sizes, so it can say "part of
     the bag" without placing the door; the token page places it.
   - Gap = price slips + no buyers. Rows are sorted biggest gap first.
   - Everything carries one snapshot id and the quote window.
5. **API.** The route handlers in `src/routes/api/**` call the engine and answer JSON. Page loaders call the same
   engine through a server function, so server-side rendering does not call its own HTTP API.
6. **UI.**
   - Screens render the payload as it is: no maths in components beyond formatting (`src/lib/format.ts`).
   - `<Attribution>` sits wherever CoinGecko data appears.
   - `usePublishSourceHealth(payload.sourceHealth)` feeds the banner.
   - An `example` payload shows `<ExampleLabel>`.

**Example basket.**
- The live landing example ships token mints and example amounts only. Its numbers are quoted live like any wallet.
- The recorded `fixtures/example-basket.json` is for tests, e2e route mocks and design review. It must never be
  imported from `src/`. The `hygiene:demo-data` step fails the build if its label, snapshot id or file name reaches
  `.output/`.

## Caching plan

| Data | Call | Refresh target (TTL) |
| --- | --- | --- |
| Balances, frozen and empty accounts | RPC `getBalance`, `getTokenAccountsByOwner` x2 | 30 s per address (the snapshot) |
| Mint facts (decimals, program, transfer fee, metadata) | RPC `getMultipleAccounts` (100 per call) | 1 h |
| Epoch (which transfer-fee setting is in force) | RPC `getEpochInfo` | 10 min |
| Network fee estimate | RPC `getLatestBlockhash`, `getFeeForMessage`, `getRecentPrioritizationFees` | 60 s |
| Price, 24h change | CoinGecko simple token price (100 per call) | 60 s |
| Name, symbol, logo, top pools | CoinGecko `tokens/multi` (50 per call) | 5 min |
| Pool fee, size, age, volume of route pools | CoinGecko `pools/multi` (30 per call) | 1 h |
| Holders, top-10 and creator share | CoinGecko `tokens/{a}/info` | 15 min |
| A token's pool list (token info) | CoinGecko `tokens/{a}/pools`, first page (20). `tokens/multi` names only one top pool per token | 5 min |
| Lookalike reference | CoinGecko `/coins/list` and the top 500 of `/coins/markets` | 24 h |
| Sell quotes | Jupiter `/swap/v1/quote`, keyed by input, output and raw amount | 20 s |
| Built report | Engine snapshot, keyed by address | 30 s (same snapshot id for repeat views in the window); polls by id for 10 min |
| Round trip | Engine, keyed by mint and amount | 20 s |
| Token info | Engine, keyed by mint | 60 s |

The freshness targets used in payloads are `FRESHNESS_TTL_SEC` in `src/contracts/rules.ts`: CoinGecko 60 s, Jupiter
20 s and RPC 30 s. Freshness states:

- `live`: within the target
- `recent`: within five times the target
- `stale`: older than that

**Request coalescing.**
- One in-flight promise per canonical request (method, URL and sorted parameters). Concurrent visitors asking for the
  same wallet, mint or quote share one upstream call.
- CoinGecko calls are batched: all mints of a wallet go in as few calls as the per-call address limit allows.
- The report cache means a reload or a shared link inside 30 s costs no upstream calls.

**Rate limits and 429 backoff.** Measured on 2 Dec 2026 from response headers and a short, paced ramp:

| Source | Measured | Engine budget |
| --- | --- | --- |
| Jupiter `lite-api` | 100 quotes per 10 s per IP (`x-ratelimit-remaining`, `x-ratelimit-reset`); about 60 ms a quote from the server | 90 per 10 s, 8 at a time, one queue for the whole process, biggest holding first; pauses when the header says 3 or fewer are left |
| Public Solana RPC | Per method, per 10 s, sliding: `getTokenAccountsByOwner` 10, `getMultipleAccounts` 50, `getRecentPrioritizationFees` 20, `getLatestBlockhash` 100, `getBalance` and `getEpochInfo` 150; 429s carry `Retry-After: 10`; `getTokenLargestAccounts` refused | 9 / 45 / 18 / 90 / 130 per 10 s (4x on a custom `SOLANA_RPC_URL`, steered by its 429s) |
| CoinGecko Pro | About 500 calls a minute on the current plan | 80 per 10 s, 6 at a time |

- `getTokenAccountsByOwner` is the binding limit: two calls per wallet means about 0.5 new wallets a second for the
  whole server on the public RPC. Jupiter allows about 4 wallets of 10 tokens every 10 s.
- On a 429, honour `Retry-After`. Without it, back off for 1 s, 2 s, then 4 s, plus jitter, with at most 3 retries
  inside the request's deadline.
- After that:
  - Serve the last good cached value, if it is younger than 10 times the target. Mark it with `showingCachedFrom`
    and set the source health to `slow` or `degraded`.
  - With no such value, the number is unknown with reason `rate_limited`. For a quote that is
    `{ kind: 'error', error: 'rate_limited' }`, so the row says "Not available" and stays out of the totals.
  - Never 0, never "No buyers".

**Cross-check rule (v2, decided 2 Dec).**
- "On screen" is **always** the CoinGecko price x the amount. The cross-check never changes it: lowering it hid exactly
  the gap the product shows (one research wallet went from $1,737 on screen to $11.5), and wallet apps show a number
  close to CoinGecko's.
- The probe is a tiny sale: `CROSS_CHECK_PROBE_USD` ($1) at the CoinGecko price, or the whole bag when it is worth
  less (then the full sale is the probe). It measures the price right now without moving it much. The token page uses
  it as the first point of its curve.
- Compare unit prices (`crossCheckVerdict` in `rules.ts`; "above" is measured against the lower price):
  - **`screen_above`**: CoinGecko is more than `CROSS_CHECK_LINE_PCT` (10%) above what the probe gets. The row sets
    `screenAboveSmallSale: true` and "What we see" says "The screen price is 45% higher than what even a $1 sale gets
    right now." (or "A $1 sale gets nothing right now, far below the screen price." when it gets nothing). The
    difference stays inside "Price slips as you sell", so the breakdown keeps its two parts.
  - **`quote_above`**: the probe gets more than 10% above CoinGecko: the screen price is behind. A full sale that beats
    the screen price shows % real as about 100 (capped, `priceLag`); otherwise the row says the screen price is behind.
  - **`agree`**: neither is more than 10% above the other.
- If the probe fails or finds no route, the cross-check is `not_checked`.
- `disagree` (engine v1: show the lower price) stays in the schema type so older client code compiles, but the
  contract rejects it, and a screen price from any source but CoinGecko.
- The How page prints `CROSS_CHECK_RULE_TEXT` (built from the constants).

## Conventions

- Ports 4310 to 4314 only. Check that a port is free (`ss -ltn`) and stop servers by their own PID. Never stop
  processes by name pattern.
- UI code imports `@/contracts/client`, never `@/contracts` (zod stays out of the first load, budget 170 KB gzip).
- Show numbers through `src/lib/format.ts`. A minus sign is U+2212, there is no currency symbol on the gauge or icons,
  and unknown values show "Not available".
- Copy rules: no "safe" (say "protect"), no advice ("buy now", "you should"), no promises. The checks
  `hygiene:strings` and `smoke:live` enforce them.
- No wallet addresses of real people anywhere. Tests use the generated key `US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx`.
  Every address in source must be listed in `scripts/ci/public-addresses.json`.
- Run `npm run ci` before every merge. Every step must pass.

## Known risks

- **Quote throughput.** A cold wallet needs two quotes per token above $1 (one under). Quotes go biggest first, dust
  is skipped, quotes are cached by mint and amount and shared, and a report that is not done in about 8 s arrives
  partial and fills in (Progressive reports). Measured locally on 2 Dec 2026: a cold report for 5 real wallets of 10
  to 30 rows took 0.6 to 1.2 s each one after another (8.2 s for one that queued behind the Jupiter window), and
  0.01 to 0.03 s warm. Six cold reports at once: the first two in 1.9 s, the rest partial at 9.5 to 11.6 s and
  complete by 12.6 s. The example basket: 1.1 to 1.3 s cold, 0.01 s warm. A token page curve: 0.4 s. A round trip:
  under 0.1 s.
- **Keyless Jupiter.** `lite-api.jup.ag` is rate-limited and may require a key or move. The base URL is configurable
  (`JUPITER_BASE_URL`).
- **Public RPC.** `api.mainnet-beta.solana.com` allows 10 `getTokenAccountsByOwner` calls per 10 s, so about 0.5 new
  wallets a second for everybody together; beyond that visitors wait in the queue (and see a partial report or a 503
  after 25 s). A free dedicated endpoint (`SOLANA_RPC_URL`) lifts that limit; the engine then starts at 4x the public
  budgets and lets the endpoint's 429s steer it. A free Jupiter key (`JUPITER_BASE_URL` pointing at the keyed API)
  would move quotes off the shared per-IP `lite-api` window. Neither was signed up for.
- **CoinGecko key term.** The current Pro key ends 31 Dec 2026, after the 15 Dec deadline. Judging that runs past
  31 Dec would see source errors.
- **Price lag.** The CoinGecko price can trail the pools (the recording shows a small quote 6% above the screen price
  for one token). Mitigations: % real is capped at 100 with `priceLag`, and the cross-check says when the $1 probe
  gets more than 10% above the screen price (`quote_above`).
- **Stale prices on unsellable tokens.** CoinGecko keeps a price for tokens nobody can sell; for one research wallet
  two such tokens moved "on screen" from about $800 to $3,500 within the day while "if sold now" stayed under $1.
  The % real stays right (about 0.01%), but the on-screen total of such wallets swings.
- **Pool fees are mostly not listed.** CoinGecko fills `pool_fee_percentage` mostly for Raydium CLMM pools, so pool fee
  estimates are often unknown; `fees.poolFeeLegs` says how many legs were covered (0 of 10 in the 3 Dec golden run;
  `tokens/{a}/pools` did not send the field at all for JUP's 20 pools). Jupiter's quote has no per-leg fee either
  (see Jupiter per-leg pool fees). Pool fees are inside the quotes either way.
- **Empty Token-2022 accounts with withheld fees.** They count as reclaimable rent, but a plain close fails until the
  withheld fees are harvested to the mint; `cleanup.accounts[].hasWithheldFees` marks them so the close transaction
  can harvest first or leave them out.
- **Junk top pools.** CoinGecko's top pools for a token can include a pool of another token pair with a huge reserve.
  The token page uses the pool the route actually goes through first; the Dead rule uses the token's own top pools.
- **Lookalikes.** The reference is the 500 biggest coins on CoinGecko, with or without a Solana mint (native SOL
  counts as wrapped SOL). A Solana token called "BTC" is flagged as copying Bitcoin (`lookalikeOf.mint: null`). The
  rule matches symbols exactly, so an honest small token that shares a big coin's symbol and is not listed on
  CoinGecko is flagged too; a token CoinGecko lists under its own mint never is.
- **Bundle weight.** The wallet-connect libraries are large. They must load only when someone connects, or the
  first-load budget (170 KB gzip) and the Lighthouse budgets fail.
- **Fixture age.** The example basket was recorded on 2 Dec 2026. Re-record it before the demo with
  `npm run fixture:record` and `npm run fixture:build`. The golden test checks that the file matches its recording.
  The engine golden run (`fixtures/engine/`) is re-recorded with `npx tsx scripts/fixtures/record-engine.ts`; after an
  intended engine change, `--replay` rewrites its expected numbers from the same recording. The recording keeps the
  blockhash (a 32-byte hash, not an account; `blockhash` is in the address rules' public fields), so the replay prices
  the network fee like the live run.

## Token-2022 transfer fees (checked 2 Dec 2026)

Question: does Jupiter's quoted `outAmount` already take off a Token-2022 transfer fee, or would the seller get less?

How: read-only `simulateTransaction` (no signature, no funds moved) of real Jupiter swap transactions for BERN, a
Token-2022 token with a 2.69% transfer fee, built for a holder's public address. Local only; no address was saved.

- **Sell (BERN to USDC):** the fee is withheld at the pool's vault (2.69% of the amount sent), and the USDC the seller
  receives equals the quote's `outAmount`. The quote already accounts for it.
- **Buy (SOL to BERN, 0.01 SOL):** the pool sent 83,499,032 raw units; 2.69% (2,246,124) was withheld at the buyer's
  account; the buyer's balance rose by 81,252,908, exactly the quote's `outAmount`.

So both legs of a quote are net of the transfer fee. The engine does not subtract it again: each quoted row shows it
as `feesInQuote.transferUsd` (an estimate: the fee rule `ceil(amount x bps / 10,000)` capped at the maximum, valued at
the row's price), and the round trip shows a fee paid on the way in and again on the way out. A transfer-fee setting
the engine cannot read leaves the fee unknown, never 0.

## Jupiter per-leg pool fees (checked 2 and 3 Dec 2026)

Question: does Jupiter's quote give a fee per route leg (`routePlan[].swapInfo.feeAmount` and `feeMint`), so pool
fees could come from the quote, with CoinGecko as a cross-check?

How: every quote in the 2 Dec recordings (76 calls, about 40 of them quotes), three new quotes on 3 Dec (SOL routed
through PancakeSwap, JUP through Whirlpool, BONK through Bonkswap) and the 3 Dec golden recording (65 quotes, 95
legs), all on the keyless `lite-api.jup.ag/swap/v1/quote`.
One keyless `/ultra/v1/order` without a taker was also read for comparison.

- **`/swap/v1/quote`:** no leg carries `feeAmount` or `feeMint` (0 of all legs). `swapInfo` holds only `ammKey`,
  `label`, `inputMint`, `outputMint`, `inAmount`, `outAmount` (and `updateContextSlot`).
- **`/ultra/v1/order`:** `feeBps: 10`, `feeMint` (USDC) and `platformFee { feeBps: 10 }` are Jupiter's own 0.1%
  platform fee on the order, not a pool fee; its `routePlan` legs carry `percent`, `bps` and `usdValue`, and no
  fee either. Ultra also has its own, smaller keyless limit.

So there is no reliable per-leg pool fee from Jupiter. The engine keeps CoinGecko's `pool_fee_percentage` for the
pools a route goes through (`feesInQuote.poolUsd`, an estimate; unknown when not listed, never 0) and records the
leg count in `fees.poolFeeLegs`. The quote's `outAmount` already nets every pool fee, so "If sold now" is right
either way; only the split shown under "fees inside the quote" is partial. `JupQuote` keeps no fee field, and the
schema comment says why.

