# Lowtide

**Lowtide shows what your Solana wallet would really pay out if you sold everything now, not just what the screen
says.**

Wallet apps show each token's price times the amount you hold. For the tokens newcomers end up holding, much of that
number isn't there. **In my research, the typical memecoin buyer's wallet was only 26.5% real: across the wallets I
checked, $1.00 on screen would have paid 34¢ if sold.** ([How I measured it](docs/RESEARCH.md))

- **Live app:** <https://lowtide.cjv.app>
- **Demo video:** <https://iframe.mediadelivery.net/play/838409/57ee4301-02de-4dfc-944c-bd4d98011fcd>
- **Try it:** press **Try the example** on the home page, or open [Simple](https://lowtide.cjv.app/w/example-basket)
  (well-known real tokens, mostly easy to sell) or [Messy](https://lowtide.cjv.app/w/example-messy) (real tokens picked
  for the hard cases). Or paste any Solana address. Nothing to sign, no account.

Built for Long Tail (CoinGecko API x Superteam, Solana), Consumer Apps track, December 2026.

| Home page | Wallet report (phone) |
| --- | --- |
| ![Home page: paste any Solana address, or try the example](docs/screenshots/landing-desktop.webp) | ![Wallet report: if sold now, % real and where the gap comes from](docs/screenshots/wallet-phone.webp) |
| **Token page with the Clean sale** | **Check before you buy (phone)** |
| ![Token page: what a full sale pays, the sell slider and the Clean sale](docs/screenshots/token-desktop.webp) | ![Check: $50 to $1,000 in, what comes back, and the seven checks](docs/screenshots/check-phone.webp) |

## Words you'll see

- **On screen:** what a wallet app shows: the CoinGecko price x the amount you hold.
- **Sell quote:** a live answer from Jupiter, the main Solana trading service, to "what would I get if I sold this
  now?". Nothing is sold; it's only a question.
- **If sold now:** what the sell quotes add up to, in dollars.
- **% real:** if sold now / on screen. 100% means the screen is right; 26% means most of it isn't there.
- **Clean sale:** how much of a token you can sell and still keep about 95% of the screen price.
- **Statuses:** _Sells in full_ (keeps 95% or more), _Price slips_ (keeps less), _No buyers_ (no one to sell to right
  now), _Dead_ (no buyers and nearly nothing in its pools), _Lookalike_ (same name or symbol as a bigger coin, at a
  different address).

## What you can do

- **Check a wallet.** Paste an address or connect a wallet. You get one number (if sold now), the % real, where the gap
  comes from ("Price slips as you sell" and "No buyers right now"), the network fee on top, and every token with its
  status and the reasons in plain words. Big wallets fill in as the quotes arrive.
- **Open a token.** See its Clean sale: 17 real quotes from a $1 sale up to the whole bag. Slide to a size, review what
  it would pay, and open the same sale on Jupiter's own site with **Sell on Jupiter**. Lowtide never signs or sends
  anything.
- **Check before you buy.** Pick a token and an amount. Lowtide quotes the buy and the sale straight back for $50, $100,
  $500, $1,000 and your amount, "if the price stays the same", and runs seven checks on the token (pool age, price move,
  top 10 wallets, creator, lookalike name, token fee, and token controls such as mint and freeze).
- **Watch.** Get a push alert when a token stops finding buyers, its pools drop by half, a token leaves the wallet, or
  your % real falls under your line. No account and no app store; on iPhone it needs iOS 16.4+ and Add to Home Screen.
- **Share.** "My wallet is 72% real." as a link with its own card, which can also name the biggest leak ("TED is 90%
  of the missing 25%."). Percentages and at most one token symbol: never amounts or the address.
- **Blink.** The share link is also a Solana Action ("Blink"): in an app that shows Blinks, a friend can check their
  own wallet right inside the post. Few apps show Blinks today, so the share page is the main path.
- **Clean-up (review only).** See your empty token accounts and the SOL rent closing them would return.
- **How we calculate** (`/how`): every rule and number in plain English.

## How CoinGecko API is used

CoinGecko is the "on screen" number, and the facts behind every plain-English reason.

- **Prices and 24 h change** for every token held: the on-screen value. The USDC price turns each sell quote into
  dollars.
- **Token data and pools:** name, symbol, logo, the money in its pools and 24 h volume. This decides _Dead_, says when
  a screen value is bigger than all the money in a token's pools, and drives Watch's pool alerts.
- **Pool details:** pool fees, age and volume of the pools a sale goes through, and a 24 h price path on the token
  page.
- **Token info:** holders, top-10 share and creator share, for the token page and Check's seven checks.
- **Trending and new pools:** Check's starting lists.
- **Coin list and top 500 coins:** a token with the same name or symbol as a big coin but another address is a
  _Lookalike_.

The key stays on the server: it's never sent to the browser or logged. A Pro key and a free Demo key both work, with
the same screens. Every screen with CoinGecko data says "Powered by CoinGecko API" with a link, and a CI check fails if
a page loses it. The endpoints, batching, caching and rate limits are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#coingecko).

## How Solana is used

- **Solana RPC** reads the wallet from its public address: SOL and token balances under both token programs (SPL Token
  and Token-2022), transfer-fee settings, empty accounts and their rent, and the network fee for a sale.
- **Jupiter** quotes each token's whole amount into USDC (plus a $1 sale as a cross-check, the Clean sale sizes and
  Check's round trip). Pool fees and Token-2022 transfer fees are already inside each quote, so they're shown, never
  taken off twice. No route means "No buyers right now"; a failed call means "Not available", never 0.
- **Wallet connect** uses Solana wallet-adapter (Wallet Standard), Mobile Wallet Adapter on Android, and links that
  open the page inside Phantom, Solflare or Backpack on iPhone. It reads the public address only.
- **The Blink** follows the Solana Actions spec v2.4 on mainnet. Its buttons are read-only: no transaction, nothing to
  sign.
- **Read-only.** Nothing in Lowtide asks a wallet to sign. A pasted address isn't saved: its report stays in the
  server's memory for up to 10 minutes, then it's dropped. Watch keeps only the address you choose to watch, until you
  stop.

## Run it locally

You need Node.js 22.22 or newer, npm and git. Clone this repository and open its folder, then:

```bash
npm ci
cp .env.example .env.local     # then put a CoinGecko key on the COINGECKO_DEMO_API_KEY= line
npm run dev                    # http://localhost:4310 (another port: npm run dev -- --port 4330)
```

Open <http://localhost:4310> and press **Try the example**, or go to <http://localhost:4310/w/example-basket>.

**The key.** In `.env.local`, the one line you need is `COINGECKO_DEMO_API_KEY=` (a free key) or
`COINGECKO_PRO_API_KEY=` (a paid one; it wins if both are set). Every other line may stay empty. For a free Demo key,
sign up for the Demo plan on CoinGecko's [API pricing page](https://www.coingecko.com/en/api/pricing), then make a key in
the [Developer Dashboard](https://www.coingecko.com/en/developers/dashboard). Restart `npm run dev` after adding it.
`curl localhost:4310/api/health` then shows `"coingeckoPlan": "demo"` (or `"pro"`).

**Without a key** every page still loads, and Lowtide doesn't guess a price. `/api/health` shows `"coingeckoPlan":
"none"`. In `npm run dev` the wallet, token and Check screens say "No CoinGecko API key: Prices need a CoinGecko API
key. Add one to .env.local and restart. The README shows how." The data API answers 503 with "No API key is set, so
prices can’t load."

**A production build:** `npm run build`, then `PORT=4310 npm start`.

**Tests** run offline, with no key: `npm test` for the unit tests, and `npm run ci` for the full 16-step check (lint,
format, types, unit tests, hygiene checks, build, bundle budget, Playwright on a phone and a desktop with axe, and
Lighthouse). Docker, the optional settings and the test details are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#run-test-and-deploy).

## Where to look in the code

- [`src/contracts/rules.ts`](src/contracts/rules.ts): every threshold and refresh time, also printed on `/how`.
- [`src/engine/classify.ts`](src/engine/classify.ts): how measured numbers become statuses, cross-checks and exit
  doors.
- [`src/engine/sources/coingecko/index.ts`](src/engine/sources/coingecko/index.ts): every CoinGecko call, by file.
- [`src/engine/sources/jupiter.ts`](src/engine/sources/jupiter.ts): sell quotes, and how "no route" differs from an
  error.
- [`src/engine/sources/rpc.ts`](src/engine/sources/rpc.ts): the Solana reads.
- [`src/contracts/invariants.ts`](src/contracts/invariants.ts): the checks every answer passes before it's sent (rows
  add up to the totals, the gap's parts add up).

## Limits and known risks

- **My CoinGecko Pro key ends on 31 Dec 2026**, during judging. Lowtide doesn't switch plans by itself: once CoinGecko
  stops accepting a key, the screens say "CoinGecko didn’t accept this site’s API key" instead of showing prices. Before
  then I'll move the hosted app to a Demo key, which shows the same screens at a slower pace for big wallets.
- **Public endpoints.** The public Solana RPC allows about one new wallet every 2 seconds for the whole server, and
  keyless Jupiter about 100 quotes per 10 seconds. Past that, visitors wait and may see a report fill in. A dedicated
  RPC (`SOLANA_RPC_URL`) lifts the first. When the live example can't load, the home page shows its recorded quotes
  instead, labelled "recorded" with their date.
- **Watch** fits 12 wallets at a 5-minute interval on the public endpoints, on one server.
- **Few apps show Blinks**, so a post on X will most likely show the share page's card.
- **Pool fees** are often not listed by CoinGecko, so the fee split can say "Not available"; the quotes include them
  either way.
- **Lookalikes** are matched on name and symbol, so an honest small token that shares a big coin's symbol is flagged
  too.
- **No selling or clean-up from Lowtide:** Sell on Jupiter opens Jupiter's own site, and clean-up is a review only.

More in [Known risks](docs/ARCHITECTURE.md#known-risks).

## Credits and licences

- Market data: **Powered by [CoinGecko API](https://www.coingecko.com/en/api)** (on-chain prices, pools, token info,
  coin list). Token logos come from the same data.
- Sell quotes and routes: [Jupiter](https://jup.ag). Balances and fees: Solana mainnet RPC.
- Geist and Geist Mono fonts, under the SIL Open Font License (`src/assets/fonts/OFL.txt`,
  `src/assets/fonts-web/GeistMono-OFL.txt`).
- The shore video in `media/` and its posters are cut from Pexels video 4441009, under the Pexels licence.
- Lowtide's code: MIT, see [LICENSE](LICENSE).
