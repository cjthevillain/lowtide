# Lowtide architecture

Lowtide answers one question: if this Solana wallet sold everything now, what would it really get? For each token it
puts the CoinGecko price ("on screen") next to a live Jupiter sell quote ("if sold now") and explains the gap in plain
English. These are my notes on how it is built: the stack, the code, the routes and contracts, where each number
comes from, and the checks I ran along the way.

## Stack

| Piece | Choice |
| --- | --- |
| App | TanStack Start 1.170 (file routes, server routes, server functions), React 19, Vite 8 |
| Server | Nitro 3, node-server preset. `npm run build` writes `.output/`, served with `node .output/server/index.mjs` |
| Styles | Tailwind CSS v4. The A · Midnight v2 tokens live in `src/styles.css` (`@theme`) and are mirrored in `src/design/tokens.ts` |
| Type | Geist variable, self-hosted subset, tabular figures on by default |
| Contracts | zod 4 schemas with inferred types (`src/contracts/`) |
| Tests | Vitest (unit), Playwright with axe (phone and desktop), Lighthouse (budgets) |
| Image | `Dockerfile`: Node 22 slim, healthcheck on `/api/health`, runs as `node` |

## Module map

```
src/
  contracts/      Shared data contracts (zod) and the rules every payload keeps. THE interface between engine and UI.
    index.ts        Server and engine entry: schemas plus types ("@/contracts").
    client.ts       Browser entry: constants, labels, rules and types, with no zod ("@/contracts/client").
    primitives.ts   Known/Unknown values, sources, timestamps, % real, freshness, attribution, example info.
    quote.ts        One Jupiter quote outcome: quoted | no_route | error | not_quoted.
    wallet-report.ts, token-detail.ts, round-trip.ts, watch.ts, share.ts, source-health.ts, api.ts
    actions.ts      The Blink's Solana Actions answers (read-only subset of spec v2.4).
    invariants.ts   Cross-field checks (sums, gap breakdown, statuses, snapshot ids, no NaN, no blank labels).
    rules.ts        Rule constants: the 95% line, cross-check (and its plain-English rule), Dead and dust lines, refresh
                    targets, curve and round-trip sizes.
    labels.ts       The words the UI uses for statuses, sources and unknowns.
    test-factory.ts Synthetic builders for unit tests only.
  design/tokens.ts  Token values in TypeScript, plus contrast checks.
  styles.css        Tailwind theme tokens, CSS variables, Geist, base layer, shell CSS.
  lib/              format.ts (money, %, amounts, short addresses), lab-flag.ts, media.ts (the /media/ allowlist,
                    version and URLs, shared by the hero and the server).
  server/           Server-only code: http.ts (JSON and errors), api.ts (the data API), fns.ts (server functions for
                    loaders), rate-limit.ts (per-IP limits), health.ts, security-headers.ts (CSP with the request's
                    nonce), api-routes.ts (JSON 404 and 405 for /api paths and methods with no route), compress.ts, lab.ts,
                    preview-gate.ts (the private preview password, off unless PREVIEW_PASSWORD is set), media.ts
                    (videos from media/ with byte ranges, see Media), actions.ts and actions-http.ts
                    (the Blink: its answers, and its CORS, version headers and errors; see The Blink).
    watch/            Watch (see Watch): rules.ts (pure alert rules), store.ts (watch files), push.ts (VAPID, web
                      push), watcher.ts (the loop), service.ts (the Watch API, capacity, the process-wide service).
    plugins/          watcher.ts: the Nitro plugin that starts the Watch loop on boot.
  engine/           Server only. Turns sources into contract payloads.
    sources/          rpc.ts, coingecko.ts, jupiter.ts (clients), schemas.ts (zod for every upstream answer).
    upstream.ts       The one way out: limiter turn, timeout, 429 backoff, zod check, health bookkeeping.
    limiter.ts, cache.ts, health.ts, context.ts (limits, config, clock; measured limits in its header).
    snapshot.ts       One wallet snapshot: holdings, facts, prices, then quotes filling in.
    report.ts, token.ts, check.ts  WalletReport, TokenDetail, RoundTripCheck from a snapshot.
    token-info.ts     TokenInfo (name, CoinGecko price, pools) for Check before you buy.
    market-lists.ts   MarketLists (Check's starting lists: CoinGecko's Solana trending and new pools, filtered).
    classify.ts, amounts.ts, lookalike.ts, words.ts  Rules, BigInt amount maths, lookalikes, plain-English lines.
    engine.ts         Snapshot store, parse-before-serve, getEngine() (one per process, on globalThis), watchView()
                      for the watcher. transport.ts: record and replay (tests only).
  components/       Attribution, SourceHealthBanner, ExampleLabel, EmptyState, PageHeader, RouteStates, Icon,
                    shell/ (AppShell, NavLinks, Logo, nav.ts), app/ (the app screens), landing/ (the landing page).
  routes/           File routes (see the route map). routeTree.gen.ts is written by the router plugin (on a merge
                    conflict take either side, then `npm run build` rewrites it).
  server-entry.ts   Makes each request's CSP nonce, answers /media/ (videos, with byte ranges) and /api
                    paths and methods with no route (404, 405), adds security headers and compression to every
                    response (not to video).
  router.tsx        The router; on the server it takes the request's CSP nonce for every inline script it renders.
public/brand/       Mark, lockups, favicon, app icon.
public/landing/     Landing pictures (tide stills, sand) and the shore posters (shore-*-poster.*), kept for the share page and media.
media/              The shore loop (shore-*.webm, shore-*.mp4), streamed by the server with byte ranges at /media/
                    (outside public/, which is sent whole). Copied into the image next to .output.
fixtures/           example-basket.json (built), recorded/<UTC time>/ (raw responses), golden test,
                    engine/<UTC time>/ (the engine golden run: calls, expected numbers, manifest),
                    round-trip-check.json (one real /api/check answer, DELIA at $100, rebuilt exactly from
                    round-trip/<UTC time>/ by its test; tests only, like the example fixture).
scripts/ci/         Local CI: run-all, hygiene checks, e2e and Lighthouse runners, bundle budget, screenshots.
scripts/fixtures/   record-example-basket.mjs (calls the APIs), build-example-basket.ts (pure, deterministic),
                    record-engine.ts and engine-golden.ts (the engine golden run), record-round-trip.ts and
                    round-trip-fixture.ts (the recorded round trip), scrub.ts (the recorders' address rule).
scripts/smoke-live.ts  Read-only checks against a running server.
scripts/canary-live.ts The real engine against the real sources, run manually.
scripts/watch-live-run.ts The Watch loop against the real sources for a few checks, push mocked, run manually.
e2e/                Playwright specs and fixtures. watch-real.spec.ts drives Watch against the real API (see Watch, Tests);
                    push-kit.ts decrypts and checks web pushes (shared with the Watch unit tests); csp.spec.ts checks
                    the CSP on every kind of page; api-routes.spec.ts the API's 404 and 405; api-actions.spec.ts the Blink.
```

**Conventions.**
- UI code imports `@/contracts/client`, never `@/contracts` (zod stays out of the first load, budget 170 KB gzip).
- A contract change updates its tests and this document in the same commit.
- Show numbers through `src/lib/format.ts`. A minus sign is U+2212, there is no currency symbol on the gauge or icons,
  and unknown values show "Not available".
- Icons in `src/components/Icon.tsx` are added, not changed. Budgets (`scripts/ci/`, `lighthouserc.cjs`) are never
  raised.
- Copy rules: no "safe" (say "protect"), no advice ("buy now", "you should"), no promises. The checks
  `hygiene:strings` and `smoke:live` enforce them.
- No wallet addresses of real people anywhere. Tests use the generated key `US517G5965aydkZ46HS38QLi7UQiSojurfbQfKCELFx`.
  Every address in source must be listed in `scripts/ci/public-addresses.json`.
- Ports 4310 to 4314 only (the project range). Check that a port is free (`ss -ltn`) and stop servers by their own
  PID. Never stop processes by name pattern.
- Run `npm run ci` before every merge. Every step must pass.

## Route map

### Pages

| Path | File | Now | Next |
| --- | --- | --- | --- |
| `/` | `routes/index.tsx` | Landing: paste an address, the live example basket, how it works, FAQ, the credit; own header (no app chrome). The nav's "Connect wallet" opens the app's connect sheet; its code (and the wallet code) loads on the tap only | |
| `/w/$address` | `routes/_app/w/$address/route.tsx` (validates), `index.tsx` | Wallet report. The HTML carries the frame and the loading hero in words (the first paint's main text) and an inline script that starts `GET /api/wallet/$address` while the app loads (used once). The report view, share and clean-up sheets load when needed. Bad address shows the plain error; `example-basket` shows "Example basket" | History beyond this tab |
| `/w/$address/t/$mint` | `routes/_app/w/$address/t/$mint.tsx` | Title, empty state | Token page: exit-door curve, tiles, "What we see" |
| `/check` | `routes/_app/check.tsx` | Check before you buy. Steps in the URL: none (the starting screen: the address field, Recently checked from this device, the wallet in view's tokens and `GET /api/market-lists`; a tap checks at $100), `?mint=` (a pasted token first gets `GET /api/token-info/$mint`: name, symbol, logo, price, pools, the credit; then the amount), `?mint=&usd=` (`GET /api/check`, the round trip). 400/404/429/503 say why, with no amount step | |
| `/watch` | `routes/_app/watch.tsx` (page in `components/app/watch/WatchPage.tsx`) | Watch, on the Watch API contracts (types from `@/contracts/client`, no zod in the browser): `GET /api/watch/config` (`not_configured`, or a JSON 404 from a server without the Watch API, shows "Alerts aren't switched on yet" and no button); "Turn on alerts" asks for notifications only on the tap, then `POST /api/watch`; the watchId is the only thing kept on the device (localStorage). Alerts newest first, last checked, test alert (202 with the watch, shown as answered), pause (`enabled: false`), rules (quiet hours stored in UTC, shown in local time), stop watching (`DELETE`). A watch the server no longer has (404) is forgotten and the screen says alerts stopped on this device; 503 `service_unavailable` reads as alerts not switched on (`push`) or Watch is full (`watch`). See Watch, The screen and the API. iPhone outside the Home Screen gets the iOS 16.4+ hint; blocked or unsupported devices say so. The example alert shows only where no real alert exists, labelled | |
| `/how` | `routes/how.tsx` (page in `components/how/`) | A worked example on the example basket, what each number means, where the numbers come from, status words (from `labels.ts`) | Full method page |
| `/s/$pct` | `routes/s/$pct.tsx` | A shared result: "My wallet is 72% real." from the server's `report.share` only. The link holds the whole percent (0 to 100) and at most two marks, `example=1` (the example basket) and `about=1` ("≈100", price lag); anything else redirects to `/`. Its social image is `GET /api/og/share/$pct` with the same marks (the percent only, no other facts). No address, no amounts. Its square twin, `GET /api/og/share-square/$pct` (1080 x 1080, and `/api/og/site-square` for the site card), is the Blink's icon. In a Blink client the same link is the Blink (`/actions.json` maps `/s/*` to `/api/actions/share/*`; see The Blink) | |
| `/lab/tokens` | `routes/lab/tokens.tsx` | Token swatches and type scale. Dev only: 404 in production unless `LOWTIDE_LAB=1` | Component lab |

`routes/_app.tsx` is the app layout: a bottom tab bar on phones (Wallet, Check, Watch) and a sidebar from 1024 px
(adds "How we calculate"). It also holds the skip link and the source-health banner slot. `/` has no app chrome.

### API

| Route | Answers | Errors |
| --- | --- | --- |
| `GET /api/health` | `Health` (always 200 while the process runs). Source health from the calls the engine made; `?probe=1` first makes one light call to each source (cached, per-IP limited) | None |
| `GET /api/wallet/$address[?snapshot=]` | `WalletReport` for a wallet or `example-basket` (live prices and quotes, labelled "Real tokens, live quotes, example amounts."). May be partial: see Progressive reports | 400 `invalid_address` / `invalid_request`, 429, 503 |
| `GET /api/token/$mint?address=[&snapshot=]` | `TokenDetail`. `address` (a wallet or `example-basket`) is required. With `snapshot` (the report's `snapshotId`) the page comes from that same snapshot while it is kept (10 min): same balances, prices and quotes as the report; an expired id gets a fresh snapshot | 400, 404 `not_found` (not held, or no price), 429, 503 |
| `GET /api/check?mint=&usd=` | `RoundTripCheck`. `usd` from 1 to 1,000,000 | 400, 404 (not a token, or no price), 429, 503 |
| `GET /actions.json`, `GET /api/actions/share/$pct`, `GET`/`POST /api/actions/check`, `POST /api/actions/report` | The Blink (Solana Actions, since 3 Dec): `ActionsJson`, `ActionGetResponse`, `ActionPostResponse`. `OPTIONS` on each (CORS preflight). See The Blink | `ActionErrorBody` (`{ message, error }`): 400 `invalid_address` / `invalid_request`, 429, 503, 500 |
| `GET /api/market-lists` | `MarketLists` for Check's starting screen (since 4 Dec): "Trading now on Solana" and "New pools on Solana", six rows each from CoinGecko's `trending_pools` and `new_pools` (first page, with both tokens of each pool), each row with its Lookalike and transfer-fee flags. A list CoinGecko could not give is Unknown in a 200 answer (the screen says "Not available right now"). No quotes | 429, 500 |
| `GET /api/token-info/$mint` | `TokenInfo` for Check before you buy: name, symbol, logo, program, CoinGecko price, pool summary, lookalike and transfer fee, the credit. No quotes. A token CoinGecko does not list still answers (name from on-chain metadata, price Not available) | 400 `invalid_address`, 404 (not a token, or no name anywhere), 429, 503 (balances or CoinGecko down) |

Errors are always `{ error: ApiError }` with the status from `API_ERROR_STATUS` and `cache-control: no-store`.
"No buyers" is never an API error: it is a normal 200 payload whose row has `quote.kind = 'no_route'`.

- **Paths and methods with no route (since 3 Dec).** Under `/api` the server entry checks the request against the
  route tree before anything renders (`src/server/api-routes.ts`): a path with no API route (`/api`, `/api/nope`,
  `/api/watch/x/y/z`, `/api/wallet` with no address), whatever the method and the Accept header, is a 404
  `not_found`; a method the route has no handler for is a 405 `method_not_allowed` with an `Allow` header (and the
  same list in `allow`). HEAD works wherever GET does (the server answers it from the GET handler, without a body).
  OPTIONS is answered only by the Blink's routes (their CORS preflight handler, so their lists include it); anywhere
  else it is a 405 like any other method. A new API route needs nothing extra: its handlers are the list. On the
  Blink's paths (`/actions.json`, `/api/actions/**`) the same 404 and 405 also carry the Blink's CORS headers and the
  spec's `message` next to `error`. Page routes and static files never reach this check (an unknown page is still the HTML 404 page). Before,
  such requests fell through to the page renderer: an HTML page (a 200 for `POST /api/health`), or a 406 to a JSON
  client.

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
| `WalletReport` | Wallet screen, landing example, share | One `snapshotId` on every row. Rows in the totals sum to `onScreenUsd` and `ifSoldNowUsd`. `gap.priceSlipsUsd + gap.noBuyersUsd = gap.totalUsd`. Status counts match the rows. Every quote time sits inside `quotedFrom`..`quotedTo`. `progress` says whether every quote is in (see Progressive reports), and `progress.lastQuoteAt` when the newest quote that answered (a route or no route, probes included, failures not) landed: count "Updated Xs ago" from it (null before the first answer; optional, sent since 3 Dec) |
| `Holding` (row) | Wallet rows, token page | `onScreenUsd = amount x price`, and the price is always CoinGecko's. `screenAboveSmallSale` is set exactly when `crossCheck.kind = 'screen_above'`, and never for a bag worth under $1 on screen (`CROSS_CHECK_MIN_BAG_USD`). A quoted row's `sellNowUsd` equals the quote's `outUsd`. `no_route` means a measured 0 and the status No buyers, Dead or Lookalike. A failed quote means the status `unavailable`, an unknown sell value and the row left out of the totals. A row still waiting for its quote says `checking`; a row I chose not to quote (dust, frozen) says `not_checked`; both stay out of the totals. `feesInQuote` is set exactly when the quote found a route |
| `QuoteOutcome` | Inside rows and curves | `quoted`, `no_route`, `error` and `not_quoted` are four different things and never mix |
| `TokenDetail` | Token page | The row, the curve (2 to 24 points; errors are gaps, not zeros) and the tiles share the snapshot id. Each quoted curve point carries Jupiter's minimum out (`minReceived`, from `otherAmountThreshold` at 0.5% slippage) and its `route` (`RouteStep[]`: venue, pool, in and out mint and symbol, amounts, split share); other points carry null for both. `fees` is the row's own `FeeEstimates` (one sale when the whole bag has a route; `networkFeePerSale*` either way). One AI line at most: labelled "AI explanation" and based only on numbers on the page |
| `RoundTripCheck` | Check before you buy | Amounts go up; a failed leg leaves the result unknown; no route back is a measured 0; always carries "if the price stays the same". `noRouteStatus` (Dead or No buyers, by the wallet rows' rule) only when the selected amount found no route; the starting lists show it in place of the volume once the token is checked |
| `TokenInfo` | Check before you buy (before the round trip) | The price is CoinGecko's, or Not available, never 0. `pools.count` is how many pools CoinGecko lists on the first page of the token's pool list (at most 20; `countCapped` when full, so there may be more), Unknown when the list could not be read. `pools.top` holds up to 3 of them, largest reserve first, each once. `totalReserveUsd` and `volume24hUsd` are CoinGecko's token totals, not a sum of the pools (a pool's reserve counts both of its tokens). `lookalikeOf` follows the wallet's lookalike rule. Up to six reasons. Cached 60 s per mint |
| `MarketLists` (`MarketList`, `MarketListRow`) | Check's starting screen (since 4 Dec) | Each list sits under its own name (`trending`, `new`), in CoinGecko's order, at most six rows (`MARKET_LIST_ROWS`), one row per token. Each row lists the side of its pool that is not SOL / wrapped SOL, USDC or USDT; a pool with only those (SOL–USDC, USDC–USDT) is left out, and so is any token whose name or symbol reads as a number or a % (`marketListSkips` in `rules.ts`). Reserve and 24 h volume are CoinGecko's or Unknown, never 0. `lookalike` is the wallet's lookalike rule (a pill, never a filter), null when the coin list could not be read. `transferFeeBps` is the Token-2022 transfer fee in force (0 = none), null when the mint could not be read. A list that could not be read is `Unknown`, never sample rows |
| `PoolActivity` (`TokenDetail.poolActivity`) | Token page (since 4 Dec) | Buys, sells, buyers and sellers of the token's biggest pool for 5 min, 1 h, 6 h and 24 h, and its price change for the first three, from the `tokens/multi` answer the engine already reads (no new call). Only when that pool's base token is the token (SOL's biggest pool is MONERO / SOL, so SOL has none). Buyers never exceed buys (sellers, sells), and the windows nest. Null or absent: the card is left out |
| `Holding.biggestPoolReserveUsd` | "What we see" (since 4 Dec) | The reserve of the row's biggest CoinGecko pool (the one the Dead rule reads). Optional; a Dead row's is always under `DEAD_RESERVE_USD` |
| `WatchAlert`, `WatchRules`, `WatchSubscription` | Watch | Example alerts carry `example: true`. Only wallet-wide alerts (`pct_real_below`) have no token. `from`/`to` are real readings with their source and time (see Watch, Alerts). Test and screenshot alerts (`e2e/app-data.ts`) must be ones the watcher could send: `src/server/watch/test-alerts.test.ts` replays each through the watcher's rules |
| `WatchId`, `WatchPush`, `WatchCreateRequest`, `WatchUpdateRequest`, `WatchConfig`, `WatchState`, `WatchPushPayload` | Watch API (since 3 Dec) | A watch id is 22 to 64 URL-safe characters (`WATCH_ID_PATTERN` in `rules.ts`, which the browser uses too). Push keys are real key sizes (p256dh 65 bytes, auth 16, base64url) and the endpoint is https. An update sends `enabled`, `rules` or both. `WatchConfig.vapidPublicKey` is set exactly when `push` is `ready`. `WatchState.alerts` are the watch's own, newest first, at most 20, never examples. The push payload's `url` is a same-site path |
| `WATCH_*` in `rules.ts` | Watch screen, How page, watcher | The numbers the watcher uses (the browser can import them too), and `WATCH_RULE_TEXT`, the rules in plain English |
| `SharePayload` | Share card, Blink | Strict: percentage, token count, up to three logos and the time. No amounts, no address. The engine builds it on the server and sends it as `WalletReport.share` (null while the report is partial or % real is unknown): `pctReal` is the report's % real rounded down by `sharePctOf` (100 with the price-lag flag), `tokenCount` is the report's rows, `logos` the biggest rows in the totals, `example` whether it is the example basket. The report check rejects a payload that does not match its report. The recorded `fixtures/example-basket.json` leaves it out (app and landing tests clone that file and change it); `sharePayloadOf(report)` builds it from any complete report |
| `ActionsJson`, `ActionGetResponse` (`BlinkAction`), `LinkedAction`, `ActionParameter`, `ActionPostRequest`, `ActionPostResponse`, `ActionErrorBody` | The Blink (since 3 Dec; see The Blink) | Solana Actions spec v2.4 (`ACTION_VERSION`), stricter than the spec and checked against its own types (`@solana/actions-spec`, types only) by `actions.test.ts`. Read-only: a linked action is `post` or `external-link`, never `transaction` or `message`, and a POST answers either the next action inline (`post`) or a link (`external-link`). Icons and links are absolute http(s) URLs; labels at most five words; each `{name}` in a link has its parameter and back; a pattern has its `patternDescription`. Every action's description credits CoinGecko. Strict shapes (no extra field, so no amount can slip in). The POST body is read loosely (extra fields allowed, as the spec asks). An error body is `{ message, error }`: the spec's `ActionError` that clients show, and Lowtide's `ApiError` with the same words (`ApiErrorBody` reads it too) |
| `SourceHealth` | Banner, health route | A source that is not `ok` explains why in one plain line |
| `ApiError` | Every error | `invalid_address`, `invalid_request`, `not_found`, `rate_limited`, `upstream_unavailable`, `not_implemented`, `service_unavailable` (503, since 3 Dec: one of Lowtide's own features cannot serve now, `feature: 'push' \| 'watch'`), `method_not_allowed` (405, since 3 Dec: an API route that does not answer this method; `allow` lists the methods it does, as the `Allow` header does), `internal` |

The rules behind them:

- **Source and time on every number.** A `Known` value is `{ value, source, at }`. A value Lowtide works out
  (`source: 'lowtide'`) lists its inputs in `from`.
- **Unknown is never 0.** A value Lowtide could not read is `{ value: null, reason }`, with an optional `source` and `note`.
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
| Dead | No route, and either CoinGecko lists no pool at all, or the biggest pool holds under $100 (`DEAD_RESERVE_USD`) **and** traded under $1 in 24 h (`DEAD_VOLUME_24H_USD`). A missing volume counts as none; an unknown reserve does not count as empty. `tokens/multi` names one top pool per token; when that one looks empty, the token's pool list (`tokens/{a}/pools`, first page) is read and the biggest pool of either decides |
| Lookalike | Same symbol or name (ignoring case and punctuation) as one of the 500 biggest coins on CoinGecko, with a different mint, or copying a coin that has no Solana mint at all (a Solana "BTC": `lookalikeOf.mint` is null and `coingeckoId` names the coin). The biggest matching coin wins. A mint CoinGecko lists as a coin's own Solana mint is never a lookalike. Native SOL counts as the wrapped SOL mint |
| Not available (`unavailable`) | The quote call failed (rate limit, timeout, bad answer). Never 0, never No buyers |
| Checking | The quote is still on its way (partial report) |
| Not checked | I chose not to quote it: worth under $0.01 on screen (`DUST_LINE_USD`), or the account is frozen |

Precedence: a failed quote is always Not available; otherwise a lookalike is always Lookalike. Rows with no CoinGecko
price are not rows at all (they are counted in `unpricedAccounts`), unless they are lookalikes.

### Progressive reports

A wallet with many tokens needs many quotes, and keyless Jupiter allows about 10 a second for the whole server. So a
report can arrive in steps (additive: a client that ignores `progress` still gets a valid report).

1. `GET /api/wallet/$address` answers about 2 s after the request (`FIRST_WAIT_MS`) with whatever is ready: it
   always waits for the balances and prices, and then gives the quotes at least 0.5 s (`MIN_QUOTE_WAIT_MS`). If every
   quote is in, `progress.complete` is true and `pollAfterMs` is null. (Until 3 Dec the first answer waited up to 8 s;
   a 181-token wallet then waited 8.2 s for anything at all.)
2. Otherwise rows still waiting say `checking` (`quote.kind = 'not_quoted'`, `reason: 'pending'`), the totals cover
   the rows quoted so far, and `progress` says `{ complete: false, rowsDone, rowsToQuote, pollAfterMs: 1000 }`.
3. The client waits `pollAfterMs`, then asks `GET /api/wallet/$address?snapshot=<snapshotId>`. Each poll returns the
   same snapshot (same id, balances and prices) as soon as another row is in, or after about 2.5 s.
4. Repeat until `progress.complete`. A snapshot is kept for 10 minutes; after that the poll starts a new snapshot (a
   new id), which the client shows in place of the old one.

Page loaders get the same through `fetchWalletReport({ data: { address, snapshot } })` (`src/server/fns.ts`).

**Imports.** Browser code (components and routes) imports from `@/contracts/client`, which has no zod.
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
     volume) for the Dead rule. It names one top pool per token (I checked on 3 Dec 2026 with six tokens, JUP and SOL
     included).
   - Token info adds `tokens/{a}/pools` (first page, up to 20 pools) for its pool count and the three largest pools.
   - `pools/multi` (30 per call) gives `pool_fee_percentage` for the pools a route goes through (pool fee estimates).
   - `/coins/list?include_platform=true` and the top 500 of `/coins/markets` give the lookalike reference (24 h).
   - Check's starting lists (since 4 Dec): `/onchain/networks/solana/trending_pools?include=base_token,quote_token`
     and `/onchain/networks/solana/new_pools?include=base_token,quote_token`, first page only, 60 s, coalesced, shared
     by every visitor (both tokens, so a pool with SOL as its base still lists its other token; same two calls). Their
     Lookalike flags use the coin list above; their transfer fees come from the mint facts (one `getMultipleAccounts`
     for the listed mints not read in the last hour, plus the cached epoch), at most once per list refresh.
   - A check whose amount finds no route reads the token's named top pool (from `tokens/multi`, already asked) and,
     before calling it Dead, `tokens/{a}/pools`, as a wallet row does. The pools' `transactions` and `price_change_percentage` in the `tokens/multi` answer give the token
     page's pool activity (no extra call).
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
- Its amounts are fixed, so it needs no balances from the RPC. When the RPC cannot give its mint facts either, it uses
  fixed facts (`src/engine/example-basket.ts`: decimals, program, no transfer-fee extension, mint and freeze authority
  revoked; facts that cannot change once set, read on chain at `EXAMPLE_FACTS_CHECKED_AT` and checked against the
  engine golden recording by a unit test). So with the RPC down it still answers; only the network fee is Not available.
- The recorded `fixtures/example-basket.json` and `fixtures/example-messy.json` are for tests and e2e route mocks,
  with one exception: when the live example is busy, down or has no key, the landing shows the recorded copy instead,
  labelled "recorded", for the rest of the visit (`src/components/landing/live.tsx`). It loads in a chunk of its own
  and never goes through the API. The `hygiene:demo-data` step fails the build if a recording's label, snapshot id or
  file name reaches `.output/` anywhere outside those two chunks.
- `fixtures/round-trip-check.json` is for tests only: a real round trip (DELIA at $100) recorded
  with `COINGECKO_PRO_API_KEY=... npx tsx scripts/fixtures/record-round-trip.ts`, so e2e tests can show the ready
  state (the landing no longer asks for a round trip). It is what `/api/check`'s own code path makes from the recording, replayed at the recorded clock;
  its test rebuilds it exactly. `--replay` rewrites it from the saved recording after an intended engine change.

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
| Check's starting lists | CoinGecko `trending_pools` and `new_pools` (Solana, first page, with both tokens) | 60 s each, coalesced; the last good list for 10 min if a call fails |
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

**Rate limits and 429 backoff.** I measured these on 2 Dec 2026 from response headers and a short, paced ramp:

| Source | Measured | Engine budget |
| --- | --- | --- |
| Jupiter `lite-api` | 100 quotes per 10 s per IP (`x-ratelimit-remaining`, `x-ratelimit-reset`); about 60 ms a quote from the server | 90 per 10 s, 8 at a time, one queue for the whole process, biggest holding first; pauses when the header says 3 or fewer are left |
| Public Solana RPC | Per method, per 10 s, sliding: `getTokenAccountsByOwner` 10, `getMultipleAccounts` 50, `getRecentPrioritizationFees` 20, `getLatestBlockhash` 100, `getBalance` and `getEpochInfo` 150; 429s carry `Retry-After: 10`; `getTokenLargestAccounts` refused | 9 / 45 / 18 / 90 / 130 per 10 s (4x on a custom `SOLANA_RPC_URL`, steered by its 429s) |
| CoinGecko Pro | About 500 calls a minute on the current plan | 80 per 10 s, 6 at a time |
| CoinGecko Demo (free key) | Not measured (I used no Demo key): CoinGecko's docs say 100 calls a minute, every answer counted, 10,000 a month, 30 addresses a call | 90 per 60 s, 6 at a time; the rest queue |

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
- **Tiny bags (decided 3 Dec):** a bag worth under $1 on screen (`CROSS_CHECK_MIN_BAG_USD`) is never flagged. Its
  whole sale is the probe, so there is nothing separate to compare: the cross-check is `not_checked` (`not_applicable`)
  and the gap counts in "Price slips as you sell". The contract rejects a `screen_above` row worth under $1.
- **Screen value above every pool (3 Dec):** when a row's on-screen value is bigger than CoinGecko's total reserve for
  the token (`total_reserve_in_usd` of `tokens/multi`, all its pools), the row keeps that value "On screen" (that is what
  wallet apps show) and "What we see" adds a warn line (`screen_above_pools`): "Your screen value is bigger than all
  the money in this token's pools ($X)."
- `disagree` (engine v1: show the lower price) stays in the schema type so older client code compiles, but the
  contract rejects it, and a screen price from any source but CoinGecko.
- The How page prints `CROSS_CHECK_RULE_TEXT` (built from the constants).

## Landing page (Sea glass)

Since 3 Dec the landing page (`/`) uses the Sea glass design: light by default, dark under
`prefers-color-scheme: dark`, no toggle. Only the landing changes; the app screens (`/w…`, `/check`, `/watch`, `/how`),
the share page `/s/$pct`, the social cards and the PWA manifest stay Midnight.

- **Code:** `Landing.tsx` (the order of the sections), `SeaHero.tsx` (S1 nav, hero, peek card), `sections/` (one file per section)
  (S2 research, S3 how it works, S6 a few more things, S7 share, S8 nothing hidden, S9 questions, S11 footer; there
  is no S10, the final call was removed on 3 Dec, so S9 runs straight into the footer), `SeaApp.tsx` (S4, the app window), `SeaChapters.tsx` (S5; each chapter starts with its H3, the numbered
  labels were dropped on 3 Dec), `ShareCard.tsx`,
  `SeaParts.tsx` (pills, gauge, logo, lockup), `AskBox.tsx` (the ask box: `addressFrom`, then `/w/<address>`),
  `NavConnect.tsx`, and `sea-view.ts` (pure view model, unit tested in `sea-view.test.ts`).
- **Built but switched off for now:** `landing-flags.ts`. `S4_TABS` (false since 3 Dec): S4 ships the Wallet
  window only, with no tab row, and its Share button links to the example's share page. Set it to true for the Wallet
  and Share tabs; their code, styles, motion and keyboard test are kept (the test is skipped while the tabs are off).
- **Styles:** `sea.css`, linked by the route head, every rule under the `.sg` root. Tokens sit on `.sg` (light) and
  in a `prefers-color-scheme: dark` block. `html:has(.sg)` takes the page colour, so other routes keep their own
  background. The route head sets `color-scheme: light dark` and the light `theme-color`; the dark `theme-color` is a
  `<meta media="(prefers-color-scheme: dark)">` rendered by `Landing`. Layouts: desktop from 1024; below 1024 one block
  holds the tablet values (the mock-up designs at 768: padding 32, content up to 704, S2 stats in a row, S3 art and S5
  text on the left) and the inner spacing and type the phone shares; the phone block below 768 (the mock-up phone
  designs) changes only what differs (padding 16, 24 between blocks, the stats, step art and chapter cards stacked). A small tablet-only block
  places the hero and app glows.
- **Aurora:** CSS radial gradients (no blur filters, no images), three blobs in the hero. Their slow drift (24 px over
  24 s, out of phase; 16 px on phones) is the page's one loop.
- **Motion (since 3 Dec):** `sea-motion.ts` and the motion block at the end of `sea.css`. Calm and fast, one move per element, only transform and opacity (plus one blur on
  the H1), CSS keyframes and shared IntersectionObservers; no animation or scroll library.
  - *At rest first.* The server renders every element at rest; nothing is hidden without JavaScript. The route head
    runs `MOTION_HEAD_SCRIPT` (with the response's CSP nonce) before the first paint: it adds `lt-motion` to `<html>`
    unless the visitor asks for reduced motion (Save-Data adds `lt-still`, which stops the drift). Only that class arms
    the hero sequence and the reveals. A client-side visit to `/` switches it on in a layout effect.
  - *Hero (from the first paint, plain CSS):* aurora, chip, the two H1 lines (rise and unblur), sub, ask box, trust
    line and the peek card in a fixed timeline; the Vessel logo intro in the nav (3 s from 0.3 s).
  - *The drain:* the peek card's big number, gauge and gap bar run from the on-screen value down to the real one
    (1200 ms from 900 ms, `useCountUp` with `from`). The snapshot is fetched in the browser, so the choice is made once,
    in a layout effect, before the number is first drawn. If the snapshot is in within 1 s of the hero's start (read
    from the peek card's own CSS animation), or the card is still out of view, the number is drawn at the on-screen
    value and drains once it is due and the card is 30% in view (or has been on screen for 1 s). If it comes later
    while the card is on screen, the real value shows at once. No visitor sees the real value, then the on-screen one,
    then a count down. Rows that arrive in time rise in 60 ms apart from 1100 ms.
  - *Scroll reveals:* elements marked `data-reveal` ("self", "group", "word") and group items `data-ri` (their place in
    the stagger, at most 5 steps) are armed at the visitor's first scroll, and only when still below the fold
    (`data-rv`/`data-rvg`/`data-rw` = "wait"); until then the whole page is at rest for anything that reads it without
    scrolling (an audit, find in page, a screen reader's view). They reveal once (opacity 0.01 and a 20 px rise to rest over 600 ms, 80 ms apart; 16 px, 520 ms and 60 ms on
    phones) when their top passes 88% of the viewport, or after 400 ms on screen. `data-own` items reveal on their own
    where the layout stacks. Count-ups (S2, S5 $95.84, S6) run once at 50% in view; the S3 mini UIs play when the card
    is fully in view. A revealed element keeps a still `translate: 0 0`, so the end of a reveal changes no layout.
  - *States:* hover and press colours, the S4 tab pill slide and view fade (with `S4_TABS` on), the accordion opening
    by height.
  - *Reduced motion:* no `lt-motion`, so no reveals, no hero sequence, no drain, no loop; values are final from the
    first frame; tabs and accordion switch at once.
- **Fonts:** Geist (already self-hosted) and Geist Mono (`src/assets/fonts-web/geist-mono-subset.woff2`, Latin subset,
  OFL in `GeistMono-OFL.txt`) with `font-display: swap`, not preloaded. `geist-landing-symbols.woff2` adds the two
  symbols (¢ and ÷) the shared Geist subset lacks.
- **Live data:** one example-basket snapshot (`live.tsx`) fills the hero chip and peek card, S3 steps 2 and 3, the S4
  window, the S6 exit door, the S7 card, the S8 receipt and the S5 push text (the app's `no_buyers` alert wording, live
  when TED has no route). Unknown values show "Not available", never 0. The S2 research numbers and the S5 Delia and
  check cards are dated examples, labelled as such. Every block with CoinGecko data carries the linked
  credit.
- **Kept on purpose:** `media/`, `src/server/media.ts`, the `/media/` route and `public/landing/*`; the landing no
  longer plays the shore loop, the hero video, the tide pictures' parallax, the scroll scene, the app panel's tilt and
  sweep, the grain or the ticker. The share page uses the landing's own nav, footer, colours and buttons, and every
  share and site card is drawn from the landing's share card and hero.
- Tests: `e2e/landing.spec.ts` (every section in both schemes, axe, S4 as the Wallet window only (or its tabs by
  keyboard with `S4_TABS` on), the accordion by keyboard, S5 chapters starting with their H3, the ask box, pill
  word labels, the credit, "Not available" when the snapshot fails, the tablet layout at 768 and 1023, no sideways
  scroll from 320 to 1920, the app's black background kept) and `e2e/landing-motion.spec.ts` (reduced motion: nothing
  hidden at any scroll position and every number final from the first frame; JavaScript off: the page reads at rest;
  the drain only ever runs down, and a late snapshot shows the real value at once; what is on screen at load never
  waits and every reveal comes in and stays). The axe helper (`e2e/fixtures.ts`) scrolls the page once and waits for
  the load sequence to end, so it checks the page at rest.
- Scroll smoothness: `npm run motion:fps` (after a build; not in CI) scrolls `/` with the wheel at 4x CPU slowdown at
  1440x900 and 390x844 and counts the frames drawn; the target is at least 50 fps. It writes
  `ci-reports/motion-fps.json`.

### Media (byte ranges)

Safari (iPhone, iPad, Mac) plays video only from a server that answers byte ranges (206). The production server
sends the files in `.output/public` whole (a `Range` request gets a 200), and it serves them before the server entry
runs. So videos live outside `public/`, in `media/` at the repo root, and `src/server-entry.ts` answers
`/media/<name>` itself (`src/server/media.ts`), after the preview gate and before the app:

- **Allowlist:** only the names in `MEDIA_TYPES` (`src/lib/media.ts`); nothing from the URL is joined into a path.
  Anything else under `/media/` is a plain 404. GET and HEAD only (else 405 with `Allow`).
- **Ranges:** one range per request, `bytes=N-M`, `bytes=N-` or `bytes=-N`: 206 with `Content-Range: bytes
  start-end/size` and exactly those bytes, streamed from disk. A range past the end, backwards or `-0`: 416 with
  `Content-Range: bytes */size`. Anything that is not one byte range (another unit, several ranges, bad syntax) is
  ignored and the whole file is sent (200), as HTTP allows; so is a range whose `If-Range` is no longer current.
  HEAD answers the GET headers with no body and ignores `Range`.
- **Headers:** `Accept-Ranges: bytes`, the `Content-Type` from the allowlist, `Content-Length`, a strong `ETag`
  (size and modification time) and `Last-Modified`. `If-None-Match` (checked first) or `If-Modified-Since` answer
  304. Never compressed.
- **Cache:** the URL with the current `?v=` (`MEDIA_VERSION`) is cached for a year (`immutable`); any other URL
  revalidates every time. Bump `MEDIA_VERSION` whenever a file in `media/` or a shore poster changes.
- **Where the files are:** `media/` under the working directory: the repo root in `npm run dev` and in CI, `/app` in
  the image (the Dockerfile copies `media/` next to `.output`). In `npm run dev` Vite's own file server answers these
  GETs first (it serves the project root, with ranges); the module answers the rest.
- **Landing pictures:** each file in `public/landing/` gets `Cache-Control: public, max-age=604800` (a week; Nitro
  route rules built from the folder in `vite.config.ts`). A week, not a year, because these keep their names when
  they change; one rule per file, so a missing name still gets the 404 page's own `private, no-cache`. Hashed
  `/assets/` files keep their year.
- Tests: `src/server/media.test.ts` (range parsing and every answer above on a test file), `e2e/media.spec.ts` (the
  real files on the production server: 206 with the right bytes, 416, HEAD, 304, If-Range, 404 and 405, the cache
  headers), and `npm run smoke:live` asks a running server for the first 100 bytes and expects a 206.

## Security headers and CSP

`src/server/security-headers.ts`, applied to every response by `src/server-entry.ts`: nosniff, a strict
Referrer-Policy and a Permissions-Policy everywhere; HTML pages also get the Content-Security-Policy,
`X-Frame-Options: DENY` and, over HTTPS, HSTS.

- **Scripts by nonce (since 3 Dec).** `script-src 'self' 'nonce-<n>'`, never `'unsafe-inline'`. The server entry
  makes a fresh nonce for each request (16 random bytes, base64) and passes it to the handler in the request context
  (`handler.fetch(request, { context: { nonce } })`); `getRouter()` reads it on the server (`getGlobalStartContext()`)
  and sets `createRouter({ ssr: { nonce } })`, so every inline script the router and React render carries it: the
  wallet pages' head script (`earlyWalletScript`, the early report request on `/w/$address` and its holdings), the
  streamed hydration data, scroll restoration. The browser's router reads it back from the page's `csp-nonce` meta
  tag. The same nonce goes into that response's CSP header. An HTML response with a nonce gets
  `cache-control: private, no-cache`, so a shared cache never serves one nonce twice; HTML without a nonce allows no
  inline script at all. A new inline script must go through the router (route `head().scripts`, `ScriptOnce`), never
  a raw `<script>` or `dangerouslySetInnerHTML`, or the CSP blocks it. A route `head().scripts` inline script runs
  twice with a nonce: after hydration the router adds it again because it looks for the server's copy by its nonce
  attribute, which browsers blank once a script is parsed. Such a script must be harmless to run twice;
  `earlyWalletScript` does nothing when the same script is already in the document (`e2e/app-wallet.spec.ts`
  checks the page asks for the report once).
- **CORS** is off everywhere (the browser's same-origin rule) except the Blink's routes, `/actions.json` and
  `/api/actions/**`, which send `Access-Control-Allow-Origin: *` as the Solana Actions spec requires (public,
  read-only, no cookies, percentages only). JSON, so the CSP does not apply to them.
- **Styles** keep `'unsafe-inline'` (style attributes). **connect-src** is this origin, the public Solana RPC (plus
  `VITE_SOLANA_RPC_URL`) and `ws://localhost:*` for Mobile Wallet Adapter, the one wildcard; never a bare `*`.
- Tests: `security-headers.test.ts` (the policy), `e2e/csp.spec.ts` (landing, wallet, holdings, Check, Watch, How
  and a share page: no `securitypolicyviolation` event and no CSP console message, a control that needs hydration
  works, a nonce in `script-src` and no `'unsafe-inline'`, a fresh nonce per response).

## Private preview gate

The app can sit behind a password: `src/server/preview-gate.ts`, run first by `src/server-entry.ts`. It is off
unless `PREVIEW_PASSWORD` is set, which only a private preview deployment does (never local dev, CI or the public
launch).

- With it set, every request needs the password except `GET`/`HEAD /api/health` (the container healthcheck) and
  `/sw.js`, `/manifest.webmanifest`, `/favicon.ico` (nothing private; an installed home-screen app or a service worker
  update check may fetch them without the page's cookies).
- A page navigation without the password gets a small password page (401, no-store, no script). The form posts to
  `/_preview`, which sets the `lt_preview` cookie (an HMAC of a fixed label keyed by the password, never the password;
  HttpOnly, SameSite=Lax, Secure over HTTPS, 30 days) and redirects back to the page (same-site paths only).
  Changing `PREVIEW_PASSWORD` signs everyone out. A cookie rather than Basic auth, because an installed home-screen
  app does not keep a Basic login.
- Scripts can send HTTP Basic auth with any username instead (`SMOKE_BASIC_AUTH` for `npm run smoke:live`).
- API calls without the password get a plain 401. Password tries are limited per IP (10, then one every 30 s),
  right or wrong. Every page and API response carries `X-Robots-Tag: noindex` while the gate is on.
- Not gated: the built static files in `.output/public` (hashed JS and CSS, `public/` images and the shore posters,
  icons). The production server serves them before the server entry runs. They hold no data and no keys; every
  page, every API answer and every share card is gated, and so are the videos (`/media/`, answered by the server
  entry after the gate; the page's video requests carry its cookie).
- Tests: `src/server/preview-gate.test.ts`.

## The Blink (Solana Actions)

In a client that shows Blinks, a shared result ("My wallet is 72% real. What’s yours?", the `/s/$pct` link) lets a
friend check their own wallet right inside the post and see their own % real. Read-only: no transaction, nothing to
sign, no fee. Since 3 Dec.

**A bonus, not the main path (decided 3 Dec).** Few clients show Blinks now: Phantom's developer docs say it no longer
supports them, and Dialect's sites and registry did not answer when I checked on 3 Dec. So the share page
`/s/$pct` stays the loop: every client that does not show Blinks opens it (or the landing page), and nothing there
depends on the Blink. The Blink is kept small and spec-correct. Code: `src/server/actions.ts` (the answers), `src/server/actions-http.ts` (CORS, version headers,
errors), the routes `src/routes/actions[.]json.ts` and `src/routes/api/actions/**`, the contracts
`src/contracts/actions.ts`.

### Spec and choices

- **Spec v2.4**, the latest published (`@solana/actions-spec` 2.4.2, the reference types; already a dependency, types
  only). Every answer carries `X-Action-Version: 2.4` and `X-Blockchain-Ids: solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp`
  (Solana mainnet, CAIP-2).
- **CORS** on every answer of these routes, and nowhere else: the reference SDK's `ACTIONS_CORS_HEADERS` values
  (`Access-Control-Allow-Origin: *`, `-Allow-Methods: GET,POST,PUT,OPTIONS` (the spec's value; PUT itself is a 405),
  `-Allow-Headers: Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version,
  X-Accept-Blockchain-Ids`, `-Expose-Headers: X-Action-Version, X-Blockchain-Ids`). `OPTIONS` answers 200 with no body,
  the same headers and `Allow`.
- **Action types: `post` and `external-link` only.** A check's POST answers `{ type: 'post', links: { next: { type:
  'inline', action } } }`, so the result shows in place with no second request; the full report is an
  `external-link`. Where the spec leaves room (which clients render `post` linked actions and inline next actions,
  added in v2.2 and v2.3), these are its own read-only way to answer without a transaction, so I took them as the
  most widely supported option. The contract rejects `transaction` and `message`.
- **Square icons** (1080 x 1080), because Blink clients show the image square: `/api/og/share-square/$pct` (the share
  card's square twin, same facts and marks) for a number, `/api/og/site-square` otherwise. The wide cards stay the
  social images of the pages.
- **A browser that opens an action URL itself** (a top-level navigation, `Sec-Fetch-Mode: navigate`; Blink clients
  fetch, they never navigate) gets a 302 to the page it stands for: `/s/$pct` with its marks, else `/`.
- **Links are absolute** (the origin is `VITE_SITE_URL`, else the request with a proxy's forwarded proto and host, like
  the share page's meta tags). The typed address goes in the link's query as `{address}` (the reference examples'
  way); `data.address` in the POST body is read too, for clients that send fields there.

### The routes

| Route | Answers |
| --- | --- |
| `GET /actions.json` | `ActionsJson`: `/s/*` to `/api/actions/share/*`, `/` to `/api/actions/check`, `/api/actions/**` to itself. Clients keep the query, so `/s/100?about=1` keeps its mark |
| `GET /api/actions/share/$pct[?example=1][&about=1]` | A shared result, from the same facts as `/s/$pct` (`share-pct.ts`): title "My wallet is 72% real. What’s yours?" (or "This example basket is…", "≈100"), the square share card `/api/og/share-square/$pct` as the icon, a description with the credit, and one address field, **Any Solana address**, with **Check** (`post`, `?address={address}`, nothing to sign), plus **Check my wallet** (`post`, the connected wallet: the same route, so it costs nothing extra). A bad number gets the neutral action, never an error. The marks also count in the share page router's own form (`%221%22`), so a link copied from the address bar keeps them |
| `GET /api/actions/check` | The neutral action: "What’s your wallet really worth?", the square site card as the icon, the same buttons |
| `POST /api/actions/check[?address=]` | Body `{ account }`. Checks the typed address (else `account`) with the address rules (`WalletAddress`, so `example-basket` works too), then runs the real engine (below) and answers the next action inline |
| `POST /api/actions/report?address=` | `{ type: 'external-link', externalLink: '<origin>/w/<address>' }`: the full report |

**A check** asks the engine for the report and waits for every quote up to 7.5 s (`BLINK_SETTLE_MS`), with a hard
deadline of 8 s (`BLINK_DEADLINE_MS`: under a 10 s request limit, which some proxies and hosts have; a typical cold
wallet takes 0.6 to 1.3 s). Then:

- **Complete, with a % real:** "This wallet is 54% real", the description "12 tokens, checked 3 Dec 2026, 14:05 UTC.
  How much of its value on screen would really pay out if sold now." plus the credit, the person's own square share
  card as the icon, and **Open the full report** (`external-link`) and **Check** (any address).
- **Complete, % real unknown:** "This wallet’s % real: Not available", with the engine's reason. Never a number the
  engine does not have.
- **Not complete by the deadline:** "Still checking. Open the full report." with **Open the full report** and **Check
  again**. The snapshot keeps going; the report page and Check again reuse it for 30 s.
- **The engine cannot answer** (a source down, or `LOWTIDE_OFFLINE=1` in CI): its `ApiError` as the spec's error body,
  `{ message, error }` with the status for its code (503 `upstream_unavailable`); the client shows `message`.

What a Blink shows is the share payload's facts only: percentage, token count, time. No amounts, no balances, and the
address never in words: it only travels in the links of that person's own result (the report link, Check again),
which only they see. The server log never gets it.

**Limits.** A check takes one request token and one work token from the data API's per-IP buckets (each check may
start upstream work), the report link one request token; GETs and preflights take none (no upstream work, like the
share card). Bodies are JSON, at most 8 KB (an empty body counts as `{}`); anything else is a 400.

**Tests.** `src/contracts/actions.test.ts` (the schemas against the spec's own types, read-only, credit, labels,
placeholders), `src/server/actions.test.ts` (GET and POST shapes, marks, the neutral action, errors, the deadline,
Not available, the offline 503, limits, the log; one check runs on the recorded engine run in `fixtures/engine/`, the
example basket replayed), `src/server/api-routes.test.ts`, `e2e/api-actions.spec.ts` (GET then the POSTs a client
makes, every preflight, the square icons, a browser opening an action URL landing on the share page, a page on another
origin reading the Blink but not the rest of the API) and `npm run smoke:live` (`/actions.json`, one action GET and
its square icon; GETs only).

### Test the Blink

Blink clients fetch public https URLs only, so this needs a deployment (or a tunnel) first.

1. Deploy with `VITE_SITE_URL` set to the public origin (icons and links use it), without the preview gate (it answers
   401 to every client).
2. `curl -sD - https://<host>/actions.json` and `curl -sD - https://<host>/api/actions/share/72`: 200, the CORS and
   `X-Action-Version` headers, the JSON. Then `npm run smoke:live -- https://<host>`.
3. If a Blink renderer is available, point it at `https://<host>/api/actions/share/72` (the reference SDK documents
   Dialect's interstitial, `https://dial.to/?action=solana-action:<action URL>`, which did not answer on 3 Dec), connect
   a wallet and try both checks (nothing to sign).
4. Open `https://<host>/s/72` in a plain browser: the share page, as every client without Blinks shows it.

## Watch (alerts by web push)

I settled the Watch API on 3 Dec 2026. No accounts: creating a watch returns a `watchId`, the only
key to it, which the device keeps. Code: `src/server/watch/`, the plugin `src/server/plugins/watcher.ts`, the routes
under `src/routes/api/watch/`, and the push handlers in `public/sw.js`.

### API

| Route | Answers | Errors |
| --- | --- | --- |
| `GET /api/watch/config` | `WatchConfig`: `push` (`ready` or `not_configured`), the VAPID public key, `checkEveryMinutes` | None |
| `POST /api/watch` | 201 `WatchState` for a new watch (`WatchCreateRequest`: address or `example-basket`, rules, the browser's push subscription) | 400 `invalid_address` / `invalid_request` (also: a push endpoint that is not a known browser push service, a key that is not a P-256 point, a body that is not JSON or over 8 KB), 429, 503 `service_unavailable` with `feature: 'push'` (no VAPID keys) or `feature: 'watch'` (the watcher is full) |
| `GET /api/watch/$watchId` | `WatchState` | 404 `not_found`, 429 |
| `PATCH /api/watch/$watchId` | `WatchState` (`WatchUpdateRequest`: `enabled`, `rules` or both). Switching a watch back on starts its rules over | 400, 404, 429 |
| `DELETE /api/watch/$watchId` | 204; the watch and everything about it are gone | 404, 429 |
| `POST /api/watch/$watchId/test` | 202 `WatchState` after one push titled "Lowtide": "Test alert: alerts from Lowtide will look like this." | 404 (also when the push service says the subscription is gone: the watch is deleted), 429 (one test a minute per watch), 503 `service_unavailable`/`push` (no keys, or the push service did not take it) |

`subscription.push` is `on` while the server holds the browser's subscription. When a push service answers 404 or 410
the subscription is gone, so the watch is deleted and GET answers 404: the UI then shows the not-watching state.

Limits per IP: every Watch call takes from a bucket of 30 (one back every 2 s); creating also takes from a bucket of 5
(one back every 2 minutes). Push endpoints must be on `fcm.googleapis.com`, `android.googleapis.com`,
`*.push.services.mozilla.com`, `*.notify.windows.com` or `*.push.apple.com` (https, default port), so a watch cannot
make the server call any other URL. The log never gets a watch id, an address, a key or an endpoint.

### What the server keeps

One JSON file per watch in `<LOWTIDE_DATA_DIR>/watches/<watchId>.json` (default `.data/`, ignored by git and Docker):
the id, the address, the rules, enabled, the push subscription (endpoint and keys), createdAt, lastCheckedAt, the last
20 alerts, and what the rules remember (per token: route or no route as last alerted, the latest sale with and without
a route, pool totals of the last hour, the bag's screen value, the last check that had it as a row (token, balance,
screen value) and how many complete checks in a row found none of it; the wallet's last screen value and whether it
is empty; the % real line state; when each alert was last sent). Nothing else. Fields added later have defaults, so
older files keep loading: a file without `rules.tokensLeave` reads as on (since 3 Dec). Node 20 has no SQLite without a flag, and a few hundred small records need no database: each write goes
to a temporary file that is flushed and renamed over the old one (atomic), one write at a time per watch; the folder
is 0700 and the files 0600, created on the first save. Every file is checked against the contract when the server
starts; one that does not parse is skipped. Test-push times and failure backoffs are in memory only.

### Alerts

The rules are pure functions (`src/server/watch/rules.ts`) with their numbers in `src/contracts/rules.ts`:

| Kind | When | `from` -> `to` | Example text (TEST DATA) |
| --- | --- | --- | --- |
| `no_buyers` | A full sale of the bag stops finding a route and stays so for 2 checks in a row (`WATCH_CONFIRM_CHECKS`) | The last full sale with a route -> 0 (Jupiter: no route) | "DELIA: no buyers right now. A sale of your whole bag finds no route; on screen it shows $1,520." |
| `buyers_returned` | It finds a route again, 2 checks in a row | 0 -> what the full sale gets | "DELIA: buyers are back. A sale of your whole bag gets about $701.00 right now." |
| `pool_down` | The money in the token's pools (CoinGecko total reserve) falls 50% or more from its high in the last 60 minutes | The high -> now (CoinGecko), `changePct` | "DELIA: the money in its pools fell 50%, from $18,078 to $9,000 in 10 minutes." |
| `pool_emptied` | The same, ending under $100 (`WATCH_POOL_EMPTY_USD`, the Dead line) | The high -> now | "DELIA: its pools are almost empty, from $16,659 to $0.39 in 10 minutes." |
| `pct_real_below` | The wallet's % real goes from at or above the line to below it, in a complete check where rows Lowtide could not quote hold under 5% of the screen value | The last reading -> now (worked out from CoinGecko and Jupiter) | "Your wallet is now 54% real, under your 60% line: selling everything now gets about $1,248 of the $2,286 on screen." |
| `token_left` | A token the last check that had it as a row showed with a bag of $1 or more on screen is no longer held at all (balance 0 or its account gone), in 2 complete checks in a row. Judged by the balances read (`WatchView.held`), so a row the report could not price or name is not taken for a token that left. A partial decrease is not this alert; native SOL counts when it was a row | The bag on screen at that check (CoinGecko) -> 0 (Solana RPC: none held) | "DELIA left this wallet. The last check that saw it found 13M DELIA, about $1,520 on screen; now there is none." |
| `wallet_emptied` | The wallet's screen value (every token held at the CoinGecko price) goes from $10 or more (`WATCH_EMPTIED_FROM_USD`) at the check before to under $1 in all, in 2 complete checks in a row. Not judged while a token held that was worth $1 or more has no price, so a price outage never reads as empty. Replaces the `token_left` alerts of the same check (one alert, not one per token), also while its own cool-down holds it back | The reading before -> now (worked out from Solana RPC balances and CoinGecko prices) | "This wallet is now empty: it holds under $1 on screen. The check before it emptied found about $2,174 across 5 tokens." |

- The first check of a watch only sets the starting point (a wallet already under its line alerts only after it has
  been back above). A new % real line starts over too.
- Token alerts only for bags worth at least $1 on screen (`WATCH_MIN_BAG_USD`, the last screen value seen). Pools that
  held under $100 are not watched for drops. A check that could not quote a token changes nothing for it.
- Cool-down: the same kind for the same token (or the wallet) is not alerted again within 6 hours
  (`WATCH_COOL_DOWN_MINUTES`); a change held back alerts when the cool-down ends, if it still holds. After a pool alert
  the next drop is measured from the new level.
- Quiet hours (UTC, from inclusive, to exclusive, may wrap midnight; from = to is none): the alert is kept in the list
  but not pushed.
- Texts are plain English with real numbers only, no advice words, never "safe" (tested). Tokens leaving are said
  neutrally: no guess at why (no "hacked", "drained" or "if that wasn't you"); the screen shows them in the accent
  colour ("Left wallet", "Wallet empty"), not as good or bad news.
- Rules (`WatchRules`, the "Alert me when" list): `noBuyers` (no buyers and buyers back), `poolDropsByHalf` (pool
  down and emptied), `tokensLeave` ("Tokens leave this wallet": token_left and wallet_emptied, on by default, and on
  for any request or stored watch without it), `pctRealBelow` (the line, or off) and `quietHours`. Their plain-English
  lines are `WATCH_RULE_TEXT`.

### The watcher and its load

`src/server/watch/watcher.ts`, started by the Nitro plugin on boot; off when `LOWTIDE_OFFLINE=1` (CI) or without
VAPID keys. Every 15 s it looks for wallets whose last check is older than `checkEveryMinutes` (default 5,
`LOWTIDE_WATCH_EVERY_MINUTES` 1 to 60). Watches of the same wallet share one check; wallets go one at a time, the most
overdue first. A check is `Engine.watchView`: a visitor's fresh snapshot of the wallet when there is one (no calls at
all), otherwise a private watch snapshot that is never served to visitors: full-sale quotes only (no $1 probes), no
network fee, no pool fees, quotes allowed to start up to 150 s in. Prices and quotes it reads are cached for visitors
too. A failed check is tried again after 1, 2, 4... minutes, at most the interval; `lastCheckedAt` moves only when a
check read the wallet. Alerts are saved first, then pushed.

Every call of a watch snapshot passes the watcher's own limiters first (`createBudget('watch', WATCH_SHARE_PCT)`,
15%: under the 20% ceiling with room for retries), then the engine's shared ones, queued below every visitor
(priority -1). Its share of each measured free limit (per 10 s; `MEASURED_PER_10S` in `context.ts`):

| Limit (measured) | Watcher share |
| --- | --- |
| Jupiter lite, 100 quotes per IP | 15 |
| CoinGecko, 83 calls | 12 |
| RPC `getTokenAccountsByOwner`, 10 (public) | 1 (6 with a dedicated RPC) |
| RPC `getMultipleAccounts`, 50 / `getBalance` and `getEpochInfo`, 150 | 7 / 22 |

One check of a wallet with n rows above the dust line: 1 `getBalance`, 2 `getTokenAccountsByOwner` (SPL Token and
Token-2022), 1 `getMultipleAccounts` per 100 mints and the epoch (both cached), CoinGecko prices and token data (one
call each per 30 mints; the coin index is cached for hours), n quotes, and a pool list only for a no-route row whose
top pool looks empty. I measured on 3 Dec (`scripts/watch-live-run.ts`, live sources, push mocked): the example basket
(6 rows) 13 calls in 1.0 to 1.3 s cold, 7 calls warm; a 12 to 13-row research wallet 14 to 17 calls in 10.4 to 10.6 s
(the RPC share: two reads at one per 10 s).

Capacity = how many different wallets fit one interval, with 20% to spare (`watchCapacity`): the RPC share gives one
wallet per 20 s (15 per 5 minutes), the quote share 15 per 10 s (450 per 5 minutes, 22 wallets at an assumed 20 rows).
So **12 wallets at 5 minutes** on the public endpoints (24 at 10 minutes; 18 at 5 minutes with a dedicated RPC, where
quotes bind). Past that, `POST /api/watch` for a new wallet answers 503 `service_unavailable`/`watch`
(`LOWTIDE_WATCH_MAX_WALLETS` overrides). Any number of devices can watch the same wallet at no extra cost. At most
2,000 watches in all.

### Push

Web Push with VAPID from the environment (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`: a mailto: address
or an https URL). All three must be set and the public key must belong to the private one, or `config.push` is
`not_configured` (the reason goes to the log once, never the keys). The `web-push` package (3.6.7, server only)
encrypts the payload (aes128gcm, RFC 8291) and signs the VAPID header; the request goes through Lowtide's own fetch with a
10 s timeout. Alerts live 6 hours at the push service (TTL), test pushes 5 minutes. With `LOWTIDE_OFFLINE=1` no push
leaves the server. Payload: `{ title: "Lowtide", body: alert.text, url: "/watch", tag: alert.id }`
(`WatchPushPayload`). The service worker shows it (icon `/brand/icon-192.png`) and on click focuses an open Lowtide
tab, moving it to the alert's page, or opens one; it never opens another site.

Tests (`src/server/watch/*.test.ts`) make a VAPID pair and browser keys in memory and use a mock push service that
decrypts each push and checks its VAPID signature itself (`e2e/push-kit.ts`, shared with the e2e); CI never calls a
push service.

### The screen and the API

The Watch screen (`components/app/watch/WatchPage.tsx`, routed from `routes/_app/watch.tsx`) uses the contract types and constants
(`WatchConfig`, `WatchState`, `WatchCreateRequest`, `WatchUpdateRequest`, `WATCH_*`, `WATCH_ID_PATTERN`) from
`@/contracts/client`, types only; the e2e mocks check every mocked answer against the zod schemas.

- **Test push:** `POST /api/watch/$watchId/test` answers 202 with the `WatchState`; the screen shows it as answered.
  Its 429 says "one test alert a minute"; a 503 `push` with `retryAfterSec` says the push service did not take it and
  when to try again.
- **Gone (404):** any call for a stored watch that answers 404 (GET on load or on the watcher's beat, PATCH, the test
  push) means the server no longer has it, usually because a push service said this device's subscription is gone.
  The device forgets the watchId (and, with nothing left to watch, its push subscription) and shows the not-watching
  state with one plain line: "Alerts stopped on this device: its notifications were switched off or expired, so the
  watch and its alerts were deleted. You can start watching again any time." With no wallet to show, the empty state
  says the same. A DELETE that answers 404 counts as deleted.
- **503 `service_unavailable`:** `feature: 'push'` shows "Alerts aren't switched on yet" with no button, the same as a
  config that says `not_configured`; `feature: 'watch'` shows "Watch is full right now", and "Try again in N minutes"
  only when `retryAfterSec` is a number (`featureOffWords` in `report/States.tsx`, also used by `LoadErrorState`).
- **Config fallback:** a JSON 404 for `/api/watch/config` (a build without the Watch API) still reads as
  `not_configured`. The 406 fallback is gone: unknown API paths answer JSON now, never the page renderer's 406.

### Tests against the real API

`e2e/watch-real.spec.ts` drives the Watch screen against the real API on the production build. `npm run e2e`
(`scripts/ci/run-e2e.mjs`) starts a second server for it next to the usual one, inside the same CI step:

- offline (`LOWTIDE_OFFLINE=1`, so the watcher is off and nothing reaches a data source);
- a VAPID pair made by the runner in memory (`web-push` `generateVAPIDKeys()`), passed to that server's environment
  only, never written or printed;
- `LOWTIDE_DATA_DIR` in a temporary folder under the system temp dir, deleted after the run;
- the push test hook, `LOWTIDE_E2E_PUSH_SINK=http://127.0.0.1:<port>`, pointing at a local mock push service
  (`scripts/ci/push-sink.mjs`: records each push, answers 201 or a status set per endpoint, such as 410).

The browser gets notification permission from the test context, and `PushManager.subscribe`/`getSubscription` and
`PushSubscription.unsubscribe` are stubbed by an init script with a subscription whose keys the test made (a P-256
pair and a 16-byte auth secret) and an `https://fcm.googleapis.com/fcm/send/e2e-...` endpoint, which the server's
allowlist takes. So no real push service is called by the browser or the server. The spec turns on alerts, sends a
test alert, pauses, changes the rules and stops watching, and checks the screen, `GET /api/watch/$watchId` and the
mock's deliveries after each step (each push decrypted with the test's keys, parsed as `WatchPushPayload`, its VAPID
signature checked); a second test has the mock answer 410 and checks the 404 path end to end. The runner takes three
ports from the project range (the usual server, the mock push service, the Watch server) and stops each by PID.

**The push test hook** (`pushSinkFromEnv` and `pushSenderFor` in `src/server/watch/push.ts`): when
`LOWTIDE_E2E_PUSH_SINK` is set, every push (test pushes and alerts, offline too) goes to `POST <sink>/push` with the
same encrypted body and VAPID headers, plus the push service URL it was for in `x-push-endpoint`. It accepts only
`http://127.0.0.1:<port>` or `http://localhost:<port>` (no other host, no https, path, query or credentials); any
other value is refused and then no push is sent at all, so a test typo never reaches a real push service. It is read
from the environment once, when the Watch service starts, never from a request; when on, the server logs one line:
`[watch] TEST HOOK ON (LOWTIDE_E2E_PUSH_SINK): every push goes to the local mock push service at ...`. The push
services allowlist is unchanged and still checked before any send. Unit tests: `src/server/watch/push-sink.test.ts`.

### Production

- Env: the three `VAPID_*` (make the pair once with `npx web-push generate-vapid-keys` and keep it: a new pair cuts off
  every subscription), optionally `LOWTIDE_WATCH_EVERY_MINUTES` and `LOWTIDE_WATCH_MAX_WALLETS`. Never set
  `LOWTIDE_E2E_PUSH_SINK` (the e2e test hook): with it, no push reaches a phone. A server log line starting
  `[watch] TEST HOOK ON` means it is set.
- Storage: the Docker image sets `LOWTIDE_DATA_DIR=/data` and makes `/data` writable for the `node` user. Mount a
  persistent volume there (a new named volume takes that owner), or every deploy starts with no watches.
- One instance: the loop and the store live in the server process. Two instances would check and push twice.

## Known risks

- **Quote throughput.** A cold wallet needs two quotes per token above $1 (one under). Quotes go biggest first, dust
  is skipped, quotes are cached by mint and amount and shared, and a report that is not done in about 2 s arrives
  partial and fills in (Progressive reports). I measured locally on 2 Dec 2026: a cold report for 5 real wallets of 10
  to 30 rows took 0.6 to 1.2 s each one after another (8.2 s for one that queued behind the Jupiter window), and
  0.01 to 0.03 s warm. Six cold reports at once: the first two in 1.9 s, the rest partial at 9.5 to 11.6 s and
  complete by 12.6 s. The example basket: 1.1 to 1.3 s cold, 0.01 s warm. A token page curve: 0.4 s. A round trip:
  under 0.1 s.
- **Watch capacity.** On the public endpoints the watcher takes 12 wallets at a 5-minute interval (see Watch). A
  dedicated RPC or a longer interval raises it; the store and the loop are for one server instance.
- **Few Blink clients.** Phantom's docs say it no longer supports Blinks, and Dialect's sites and registry did not
  answer on 3 Dec, so a post on X will most likely show the share page's card, not a Blink. The share page is the main
  path; the Blink is a bonus that works in any client that follows the spec.
- **Blink clients and the per-IP limits.** A Blink client may send action requests through its own proxy
  (unverified); then everyone checking through it shares that proxy's IP and the work bucket (6 checks, then one every
  10 s). Watch for 429s on `/api/actions/check`; a fix is a bigger bucket for the proxy's addresses.
- **Keyless Jupiter.** `lite-api.jup.ag` is rate-limited and may require a key or move. The base URL is configurable
  (`JUPITER_BASE_URL`).
- **Public RPC.** `api.mainnet-beta.solana.com` allows 10 `getTokenAccountsByOwner` calls per 10 s, so about 0.5 new
  wallets a second for everybody together; beyond that visitors wait in the queue (and see a partial report or a 503
  after 25 s). A free dedicated endpoint (`SOLANA_RPC_URL`) lifts that limit; the engine then starts at 4x the public
  budgets and lets the endpoint's 429s steer it. A free Jupiter key (`JUPITER_BASE_URL` pointing at the keyed API)
  would move quotes off the shared per-IP `lite-api` window. I signed up for neither.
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

How: I ran read-only `simulateTransaction` (no signature, no funds moved) on real Jupiter swap transactions for BERN,
a Token-2022 token with a 2.69% transfer fee, built for a holder's public address. I ran it locally and saved no address.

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

How: I read every quote in the 2 Dec recordings (76 calls, about 40 of them quotes), three new quotes on 3 Dec (SOL routed
through PancakeSwap, JUP through Whirlpool, BONK through Bonkswap) and the 3 Dec golden recording (65 quotes, 95
legs), all on the keyless `lite-api.jup.ag/swap/v1/quote`.
I also read one keyless `/ultra/v1/order` without a taker for comparison.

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

