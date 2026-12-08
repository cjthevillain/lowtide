/**
 * TEST DATA for the "Where this data came from" sheet: each source state (live, recent, out of date, slow and rate
 * limited with a cached value, partly down, down, the example basket, Check before and after a check), made from the
 * payloads in app-data.ts with their read times and source health changed. Test inputs, not market data.
 */
import type { MarketLists, RoundTripCheck, SourceHealth, TokenInfo, WalletReport } from "../../src/contracts";
import { EXAMPLE_LABEL } from "../../src/engine/example-basket";
import { exampleReport, marketLists, roundTrip, shiftTimes, staleReport, tokenInfo, walletReport } from "./app-data";

type Source = "coingecko" | "jupiter" | "solana_rpc";

export const isoAgo = (sec: number) => new Date(Date.now() - sec * 1000).toISOString();

/** Set when each source was last read, in seconds before now. */
export function readAgo<T extends { freshness: Partial<Record<Source, { fetchedAt: string | null }>> }>(
  p: T,
  ages: Partial<Record<Source, number>>,
): T {
  for (const [source, sec] of Object.entries(ages) as [Source, number][]) {
    const f = p.freshness[source];
    if (f) f.fetchedAt = isoAgo(sec);
  }
  return p;
}

const health = (
  source: Source,
  status: SourceHealth["status"],
  message: string,
  extra: Partial<SourceHealth> = {},
): SourceHealth => ({
  source,
  status,
  checkedAt: isoAgo(1),
  lastOkAt: isoAgo(120),
  message,
  rateLimited: false,
  showingCachedFrom: null,
  ...extra,
});

/** Every source read a few seconds ago. */
export const liveReport = (): WalletReport => walletReport(5);

/**
 * Jupiter last read 50 s ago: past its 40 s target, so Recent (the label's amber dot and Refresh). The snapshot is 35 s
 * old, past the server's snapshot time: younger, a refresh couldn't bring anything newer and it would still read Live.
 */
export const recentReport = (): WalletReport => readAgo(walletReport(35), { jupiter: 50 });

/** Checked ten minutes ago: every source out of date. */
export const outOfDateReport = (): WalletReport => staleReport();

/** CoinGecko slow and rate limited: the prices on screen are the last ones, read two minutes ago. */
export function coingeckoSlowReport(): WalletReport {
  const r = readAgo(walletReport(5), { coingecko: 120 });
  r.sourceHealth = [
    health("coingecko", "slow", "Prices are slow right now", { rateLimited: true, showingCachedFrom: isoAgo(120) }),
  ];
  return r;
}

/** Jupiter partly down: some sell quotes failed. */
export function degradedReport(): WalletReport {
  const r = walletReport(5);
  r.sourceHealth = [health("jupiter", "degraded", "Some sell quotes failed just now", { lastOkAt: isoAgo(7) })];
  return r;
}

/** Jupiter down: the sell quotes on screen are the last ones, from a minute ago. */
export function downReport(): WalletReport {
  const r = readAgo(walletReport(5), { jupiter: 60 });
  r.sourceHealth = [
    health("jupiter", "down", "Sell quotes are down right now", {
      lastOkAt: isoAgo(60),
      showingCachedFrom: isoAgo(60),
    }),
  ];
  return r;
}

/** The example basket as the server sends it now: live reads, fixed example amounts, no balances read. */
export function liveExample(): WalletReport {
  const base = exampleReport();
  const r = shiftTimes(base, base.snapshotAt, 5);
  r.example = { label: EXAMPLE_LABEL, recordedAt: null };
  r.sourceHealth = [];
  return readAgo(r, { coingecko: 12, jupiter: 8, solana_rpc: 10 });
}

/** The example basket with CoinGecko slow and Jupiter down at once (both problem lines at once). */
export function troubledExample(): WalletReport {
  const r = readAgo(liveExample(), { coingecko: 120, jupiter: 60 });
  r.sourceHealth = [
    health("coingecko", "slow", "Prices are slow right now", { rateLimited: true, showingCachedFrom: isoAgo(120) }),
    health("jupiter", "down", "Sell quotes are down right now", {
      lastOkAt: isoAgo(60),
      showingCachedFrom: isoAgo(60),
    }),
  ];
  return r;
}

/** Check's starting screen: CoinGecko's lists, read 24 s ago. */
export function liveLists(): MarketLists {
  const m = marketLists();
  return shiftTimes(m, m.at, 24);
}

/** Check's lists on a local run whose CoinGecko key is not set (`missing`) or was turned down (`rejected`). */
export function keyProblemLists(keyStatus: "missing" | "rejected"): MarketLists {
  const m = liveLists();
  const line =
    keyStatus === "missing"
      ? "No API key is set, so prices can’t load."
      : "CoinGecko didn’t accept the API key, so prices can’t load.";
  m.sourceHealth = [health("coingecko", "down", line, { keyStatus, lastOkAt: null })];
  return m;
}

/** A pasted token's info, read 10 s ago. */
export function liveInfo(symbol = "DELIA"): TokenInfo {
  const i = tokenInfo(symbol);
  return readAgo(shiftTimes(i, i.at, 10), { coingecko: 10, solana_rpc: 10 });
}

/** A round trip quoted 6 s ago. */
export function liveRoundTrip(usd = 500): RoundTripCheck {
  const rt = roundTrip(usd);
  return shiftTimes(rt, rt.snapshotAt, 6);
}
