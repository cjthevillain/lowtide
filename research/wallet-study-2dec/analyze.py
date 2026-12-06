"""Recomputes the 40-wallet study's headline numbers from tokens.csv (2 Dec 2026).

tokens.csv has one row per token held: a random wallet id (W01..W40, not the address), the token's symbol, its
category (routed: Jupiter quoted a sale; no_route: no sale route; frozen: account frozen; no_price: no CoinGecko
price), the CoinGecko price times the amount ("on screen") and the Jupiter sell quote for the whole bag in USD.
Run: python3 analyze.py
"""
import csv
from collections import defaultdict


def quantile(xs, p):
    xs = sorted(xs)
    k = (len(xs) - 1) * p
    f = int(k)
    c = min(f + 1, len(xs) - 1)
    return xs[f] + (xs[c] - xs[f]) * (k - f)


wallets = defaultdict(lambda: {'spot': 0.0, 'sell': 0.0})
gap_no_route = gap_slip = 0.0
with open('tokens.csv', newline='') as f:
    for r in csv.DictReader(f):
        spot, sell = float(r['on_screen_usd']), float(r['if_sold_usd'])
        if r['category'] == 'no_price':
            continue
        w = wallets[r['wallet']]
        w['spot'] += spot
        w['sell'] += sell
        if r['category'] in ('no_route', 'frozen'):
            gap_no_route += spot
        else:
            gap_slip += spot - sell

priced = [w for w in wallets.values() if w['spot'] > 0]
spot = sum(w['spot'] for w in priced)
sell = sum(w['sell'] for w in priced)
print(f'wallets with a priced token: {len(priced)}')
print(f'on screen, all together:     ${spot:,.0f}')
print(f'if sold now, all together:   ${sell:,.0f}  ({sell / spot:.1%} real)')
print(f'median wallet:               {quantile([w["sell"] / w["spot"] * 100 for w in priced], 0.5):.1f}% real')
print(f'gap: price slips ${gap_slip:,.0f} ({gap_slip / (spot - sell):.0%}), no buyers ${gap_no_route:,.0f} ({gap_no_route / (spot - sell):.0%})')
