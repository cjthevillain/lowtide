# How much of a wallet is really there? (2 Dec 2026)

This is the study behind Lowtide's headline number. I ran it on 2 Dec 2026, read-only: I signed no transaction and sent
none. Every figure below is measured.

**In short:** the typical (median) wallet was **26.5% real**. Across all 40 wallets together, **$1.00 on screen would
have paid 34¢** if sold.

## Question

Wallet apps show one number: each token's market price times the amount held. How much of that number would a holder
actually get if they sold everything right now?

## Method

1. **Wallets.** I took the 30 newest Solana pools (memecoins launched in the last few hours) and, for each, the buyers
   in its latest trades from the CoinGecko on-chain API (`pools/{pool}/trades`): 2,364 buyer wallets. I dropped the 59
   wallets seen buying in 2 or more of those pools as bot-like, then picked up to 3 random buyers per pool, round-robin
   across pools, until I had 48 wallets. The run stopped at 48 before it reached the last pool, so the 48 come from 29
   of the 30 pools.
2. **Balances.** Solana RPC `getTokenAccountsByOwner` (jsonParsed), once for the SPL Token program and once for
   Token-2022.
3. **On screen.** CoinGecko on-chain token data for all 1,247 mints held: price x balance.
4. **If sold now.** A live Jupiter quote (`lite-api.jup.ag/swap/v1/quote`) for each token's whole balance into wrapped
   SOL (50 bps slippage), quotes only, valued at the CoinGecko SOL price at run time ($72.15). No route means a sale
   gets 0.
5. **% real** = if sold now / on screen x 100, per wallet.

40 of the 48 wallets held tokens with a CoinGecko price; the other 8 held none, so they have no % real. 254 tokens had a
route, 81 had none, and 66 held tokens had no CoinGecko price (not counted on screen).

## Results (the 40 wallets)

| % real per wallet | Min | Q1 | Median | Q3 | Max |
| --- | --- | --- | --- | --- | --- |
| | 0.00% | 0.07% | **26.5%** | 99.9% | 121.5% |

- **All 40 together:** $9,901 on screen, $3,321 if sold now: **33.5%** real, so $1.00 on screen was 34¢.
- **The $6,580 gap:** 72% ($4,743) was the price slipping on tokens that do have buyers (mostly thin pools where a sale
  of the whole bag gets close to nothing); 28% ($1,837) was tokens with no route at all.
- **Per wallet:** on screen median $93.29 (max $1,737); if sold now median $0.06 (max $844).
- A wallet over 100% means its quotes paid more than the CoinGecko price; I did not look into why. Lowtide shows such a
  result as "≈100" with a note (the screen price lags the pools).
- **Clean-up is a small extra:** of 1,652 token accounts in the 48 wallets, 1,251 were empty. Closing empty accounts
  alone would return nothing for the median wallet; also closing the accounts of dead tokens (burning them first) would
  return a median of 0.0061 SOL of rent.

## The data in this repo

[`research/wallet-study-2dec/`](../research/wallet-study-2dec/) holds `tokens.csv`, one row per token held by the 40
wallets with a priced token (wallets numbered W01 to W40, no addresses), and `analyze.py`. Run
`python3 analyze.py` in that folder: it prints the 40 wallets, the totals ($9,901 and $3,321, 33.5% real), the median
wallet (26.5% real) and the gap split ($4,743 and $1,837). The quartiles, the per-wallet figures and the 254 / 81 / 66
token counts come from the same file.

The raw run data (wallet addresses, the trades, the token accounts and their rent) is not in the repo, so the sampling
counts (2,364 buyers, 59 bot-like, 1,247 mints) and the clean-up figures can't be recomputed from it.

## Limits

- 48 wallets on one day, from buyers in pools launched in the last few hours: memecoin-heavy and recent. Buyers in the
  latest trades are active now; long-dormant wallets are not represented. Dropping wallets seen in 2 or more pools
  removes most bots, and some heavy traders too.
- Reserves and 24 h volumes are a point in time; tokens only hours old can change fast.
- For the study I quoted into wrapped SOL; the app quotes into USDC. Both are live Jupiter quotes for the whole amount.

How the app turns this into a number for any wallet: [Data flow](ARCHITECTURE.md#data-flow) and the app's "How we
calculate" page (`/how`).
