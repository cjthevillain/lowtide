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
    rules.ts        Rule constants: the 95% line, cross-check line, refresh targets, curve size.
    labels.ts       The words the UI uses for statuses, sources and unknowns.
    test-factory.ts Synthetic builders for unit tests only.
  design/tokens.ts  Token values in TypeScript, plus contrast checks.
  styles.css        Tailwind theme tokens, CSS variables, Geist, base layer, shell CSS.
  lib/              format.ts (money, %, amounts, short addresses), lab-flag.ts.
  server/           Server-only code: http.ts (JSON and errors), health.ts, api-stubs.ts, security-headers.ts,
                    compress.ts, lab.ts.
  engine/           (to come) Source clients, cache, snapshot builder, report builders.
  components/       Attribution, SourceHealthBanner, ExampleLabel, EmptyState, PageHeader, RouteStates, Icon,
                    shell/ (AppShell, NavLinks, Logo, nav.ts). New: components/app/, components/landing/.
  routes/           File routes (see the route map). routeTree.gen.ts is written by the router plugin.
  server-entry.ts   Adds security headers and compression to every response.
public/brand/       Mark, lockups, favicon, app icon.
fixtures/           example-basket.json (built), recorded/<UTC time>/ (raw responses), golden test.
scripts/ci/         Local CI: run-all, hygiene checks, e2e and Lighthouse runners, bundle budget, screenshots.
scripts/fixtures/   record-example-basket.mjs (calls the APIs), build-example-basket.ts (pure, deterministic).
scripts/smoke-live.ts  Read-only checks against a running server.
e2e/                Playwright specs and fixtures.
```

## Route map

### Pages

| Path | File | Now | Next |
| --- | --- | --- | --- |
| `/` | `routes/index.tsx` | Title, empty state, credit; own header (no app chrome) | Landing: paste an address, example basket, how it works |
| `/w/$address` | `routes/_app/w/$address/route.tsx` (validates), `index.tsx` | Title, empty state; bad address shows the plain error; `example-basket` shows "Example basket" | Wallet report |
| `/w/$address/t/$mint` | `routes/_app/w/$address/t/$mint.tsx` | Title, empty state | Token page: exit-door curve, tiles, "What we see" |
| `/check` | `routes/_app/check.tsx` | Title, empty state | Check before you buy (round trip) |
| `/watch` | `routes/_app/watch.tsx` | Title, empty state | Watch rules and alerts |
| `/how` | `routes/_app/how.tsx` | What each number means, status words (from `labels.ts`) | Full method page |
| `/lab/tokens` | `routes/lab/tokens.tsx` | Token swatches and type scale. Dev only: 404 in production unless `LOWTIDE_LAB=1` | Component lab |

`routes/_app.tsx` is the app layout: a bottom tab bar on phones (Wallet, Check, Watch) and a sidebar from 1024 px
(adds "How we calculate"). It also holds the skip link and the source-health banner slot. `/` has no app chrome.

### API

| Route | Answers | Now |
| --- | --- | --- |
| `GET /api/health` | `Health` (always 200 while the process runs; per-source status inside) | Every source `unknown` |
| `GET /api/wallet/$address` | `WalletReport` | 400 `invalid_address` or 501 `not_implemented` |
| `GET /api/token/$mint?address=` | `TokenDetail` | 400 or 501 |
| `GET /api/check?mint=&usd=` | `RoundTripCheck` | 400 `invalid_request` or 501 |

Errors are always `{ error: ApiError }` with the status from `API_ERROR_STATUS` and `cache-control: no-store`.
"No buyers" is never an API error: it is a normal 200 payload whose row has `quote.kind = 'no_route'`.

## Contracts

All in `src/contracts/`; each schema exports its inferred type.

| Contract | For | Key rules |
| --- | --- | --- |
| `WalletReport` | Wallet screen, landing example, share | One `snapshotId` on every row. Rows in the totals sum to `onScreenUsd` and `ifSoldNowUsd`. `gap.priceSlipsUsd + gap.noBuyersUsd = gap.totalUsd`. Status counts match the rows. Every quote time sits inside `quotedFrom`..`quotedTo` |
| `Holding` (row) | Wallet rows, token page | `onScreenUsd = amount x price`. A quoted row's `sellNowUsd` equals the quote's `outUsd`. `no_route` means a measured 0 and the status No buyers, Dead or Lookalike. A failed quote means the status `unavailable`, an unknown sell value and the row left out of the totals |
| `QuoteOutcome` | Inside rows and curves | `quoted`, `no_route`, `error` and `not_quoted` are four different things and never mix |
| `TokenDetail` | Token page | The row, the curve (2 to 24 points; errors are gaps, not zeros) and the tiles share the snapshot id. One AI line at most: labelled "AI explanation" and based only on numbers on the page |
| `RoundTripCheck` | Check before you buy | Amounts go up; a failed leg leaves the result unknown; no route back is a measured 0; always carries "if the price stays the same" |
| `WatchAlert`, `WatchRules`, `WatchSubscription` | Watch | Example alerts carry `example: true` |
| `SharePayload` | Share card, Blink | Strict: percentage, token count, up to three logos and the time. No amounts, no address |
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
- **Fees are shown, not subtracted.** Pool fees are already inside quotes. Network and Token-2022 transfer fees are
  shown as estimates next to the totals (`fees.inIfSoldNow: false`).
- **Parse before serving.** Schemas run the invariants in `superRefine`. The engine parses every payload before
  serving it. A payload that fails is a 500 `internal`, never a wrong number.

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
            [3] Jupiter -------> sell quote per token (whole amount, token -> USDC), small cross-check quote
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
     empty accounts. Empty accounts become clean-up rent, measured per account.
   - `getMultipleAccounts` on the mints gives decimals, the program and Token-2022 transfer-fee settings.
   - A network fee estimate comes from recent fees.
   - Dust and frozen accounts are `not_quoted`.
2. **CoinGecko** (server only, key in the header).
   - The simple token price call takes many mints at once. A mint it does not list gets `priceUsd` unknown
     (`not_listed`) and the row stays out of the totals (`no_price`).
   - `tokens/multi` gives the name, symbol and logo.
   - The token page adds `info` (holders) and `pools` (tiles).
3. **Jupiter.**
   - `GET /swap/v1/quote?inputMint=<token>&outputMint=USDC&amount=<whole raw amount>&slippageBps=50` (ExactIn).
   - `outUsd` = USDC out x the CoinGecko USDC price.
   - The token page samples about 16 sizes for the exit-door curve.
   - The round trip quotes USDC to the token, then the token back to USDC.
4. **Engine.**
   - % real = sell now / on screen x 100.
   - Status: 95% or more is Sells in full, below that is Price slips, and no route is No buyers.
   - Exit door: the largest sampled size that keeps 95%.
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
| Balances, frozen and empty accounts | RPC `getTokenAccountsByOwner` x2 | 30 s per address |
| Mint facts (decimals, program, transfer fee) | RPC `getMultipleAccounts` | 1 h |
| Network fee estimate | RPC recent fees | 60 s |
| Price, 24h change, reserve, volume | CoinGecko simple token price (batched) | 60 s |
| Name, symbol, logo, top pool | CoinGecko `tokens/multi` | 1 h |
| Holders, creator share | CoinGecko `tokens/{a}/info` | 15 min |
| Pools (size, age, volume) | CoinGecko `tokens/{a}/pools` | 5 min |
| Sell quotes | Jupiter `/swap/v1/quote`, keyed by mint and raw amount | 20 s |
| Built report | Engine snapshot, keyed by address | 30 s (same snapshot id for repeat views in the window) |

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

**Rate limits and 429 backoff.**
- Jupiter (keyless `lite-api`) goes through one process-wide queue, starting at about 1 request per second. Raise the
  rate only after measuring.
- RPC and CoinGecko use small per-source concurrency limits.
- On a 429, honour `Retry-After`. Without it, back off for 1 s, 2 s, then 4 s, plus jitter, with at most 3 retries
  inside the request's deadline.
- After that:
  - Serve the last good cached value, if it is younger than 10 times the target. Mark it with `showingCachedFrom`
    and set the source health to `slow` or `degraded`.
  - With no such value, the number is unknown with reason `rate_limited`. For a quote that is
    `{ kind: 'error', error: 'rate_limited' }`, so the row says "Not available" and stays out of the totals.
  - Never 0, never "No buyers".

**Cross-check rule.**
- For each priced token, compare CoinGecko's unit price with the unit price of a small Jupiter sell quote: about 1%
  of the bag. The token page reuses the smallest point of its curve.
- They agree when they differ by no more than `CROSS_CHECK_LINE_PCT` (10%).
- Beyond that they disagree:
  - The row uses the **lower** unit price for its on-screen value (`crossCheck.kind = 'disagree'`, `shown: 'lower'`).
  - The UI says the two prices disagree and which one is shown.
  - The higher price is never used.
- If the small quote fails, the cross-check is `not_checked` and the CoinGecko price stands.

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

- **Quote throughput.** A wallet with 40 tokens needs 40 or more Jupiter quotes. At about 1 request per second that is
  40 s for a cold report. Mitigations: quote by on-screen value (largest first), skip dust (`not_quoted`), cache
  quotes by mint and amount, and coalesce. If that is not enough, the report may need to arrive in two steps (rows
  first, quotes filling in), which would change the contract.
- **Keyless Jupiter.** `lite-api.jup.ag` is rate-limited and may require a key or move. The base URL is configurable
  (`JUPITER_BASE_URL`).
- **Public RPC.** `api.mainnet-beta.solana.com` rate-limits `getTokenAccountsByOwner` hard, and large wallets will hit
  429s. A dedicated endpoint is needed before launch (`SOLANA_RPC_URL`).
- **CoinGecko key term.** The current Pro key ends 31 Dec 2026, after the 15 Dec deadline. Judging that runs past
  31 Dec would see source errors.
- **Price lag.** The CoinGecko price can trail the pools (the recording shows a small quote 6% above the screen price
  for one token). Mitigations: % real is capped at 100 with `priceLag`, and the cross-check catches large
  differences.
- **Dead pools.** An empty pool can keep an old price. In the recording, one token has a $0.0000004 reserve, a
  $0.000143 price and no route. Whether such a row says "Dead" or "No buyers" needs a rule.
- **Token-2022 transfer fees.** It is unverified whether Jupiter's `outAmount` already nets out the transfer fee. Until
  that is checked, fees are shown as estimates beside the total, not subtracted.
- **Bundle weight.** The wallet-connect libraries are large. They must load only when someone connects, or the
  first-load budget (170 KB gzip) and the Lighthouse budgets fail.
- **Fixture age.** The example basket was recorded on 2 Dec 2026. Re-record it before the demo with
  `npm run fixture:record` and `npm run fixture:build`. The golden test checks that the file matches its recording.
