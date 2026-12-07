/**
 * Turns a snapshot into the WalletReport contract: one row per token (holding.ts), the totals and fees
 * (report-totals.ts), freshness, source health and the cleanup card. Called for the first answer and for every poll;
 * the snapshot decides the numbers, this file only puts them together. The result is parsed against the contract
 * before it is served (see engine.ts).
 */
import {
  ATTRIBUTION,
  CLEANUP_ACCOUNTS_MAX,
  type Holding,
  type SharePayload,
  type SourceHealth,
  type Usd,
  type WalletReport,
} from "@/contracts";
import { WSOL_MINT } from "@/contracts/constants";
import { sharePctOf } from "@/contracts/rules";
import { EXAMPLE_LABEL } from "./example-basket";
import { checkedHoldingOf, type ContractIssues } from "./holding-check";
import { totalsOf } from "./report-totals";
import type { WalletSnapshot } from "./snapshot";
import { freshnessOf, iso } from "./sourced";

/** The rent back in USD at SOL's CoinGecko price, when that price is known (else nothing: the screen keeps SOL). */
function reclaimUsdOf(
  snap: Pick<WalletSnapshot, "quoteCurrency">,
  lamports: bigint,
  at: number,
): { reclaimableUsd?: Usd } {
  const sol = snap.quoteCurrency.get(WSOL_MINT);
  if (!sol || !Number.isFinite(sol.usd)) return {};
  return {
    reclaimableUsd: {
      value: (Number(lamports) / 1e9) * sol.usd,
      source: "lowtide",
      from: ["solana_rpc", "coingecko"],
      at: iso(Math.max(at, sol.at)),
    },
  };
}

const gapOf = (h: Holding) =>
  h.onScreenUsd.value !== null && h.sellNowUsd.value !== null ? h.onScreenUsd.value - h.sellNowUsd.value : null;

/** Biggest gap first; rows without a known gap after them, biggest on screen first. */
function byGap(a: Holding, b: Holding): number {
  const ga = gapOf(a);
  const gb = gapOf(b);
  if (ga !== null && gb !== null) return gb - ga;
  if (ga !== null) return -1;
  if (gb !== null) return 1;
  return (b.onScreenUsd.value ?? -1) - (a.onScreenUsd.value ?? -1);
}

/**
 * The whole report for the snapshot as it stands now. Each row is checked against the contract first (a row that
 * fails is Not available, and `onInvalidRow` hears why); the totals are worked out from the rows that pass.
 */
export function walletReportOf(
  snap: WalletSnapshot,
  sourceHealth: SourceHealth[],
  now: number,
  onInvalidRow: (issues: ContractIssues) => void,
): WalletReport {
  const holdings = snap.rows.map((r) => checkedHoldingOf(snap, r, onInvalidRow)).sort(byGap);
  const pending = snap.rows.some((r) => r.plan === "quote" && !r.done);
  const quoteTimes = quoteTimesOf(snap, holdings);
  const lastQuote = quoteTimes.at(-1) ?? null;
  const toQuote = snap.rows.filter((r) => r.plan === "quote");
  const report: WalletReport = {
    kind: "wallet_report",
    schemaVersion: 1,
    snapshotId: snap.id,
    snapshotAt: iso(snap.holdingsAt || snap.createdAt),
    quotedFrom: quoteTimes[0] ?? null,
    quotedTo: lastQuote,
    address: snap.address as WalletReport["address"],
    example: snap.example ? { label: EXAMPLE_LABEL, recordedAt: null } : null,
    progress: {
      complete: !pending,
      rowsDone: toQuote.filter((r) => r.done).length,
      rowsToQuote: toQuote.length,
      pollAfterMs: pending ? 1000 : null,
      lastQuoteAt: lastAnswerAt(snap),
    },
    freshness: freshnessOfReport(snap, quoteTimes, now),
    sourceHealth,
    totals: totalsOf(snap, holdings, pending, lastQuote ?? iso(snap.createdAt)),
    holdings,
    cleanup: cleanupOf(snap),
    unpricedAccounts: snap.example
      ? { value: null, reason: "not_applicable" }
      : {
          value: snap.unpricedAccounts,
          source: "lowtide",
          from: ["solana_rpc", "coingecko"],
          at: iso(snap.holdingsAt),
        },
    attribution: { ...ATTRIBUTION },
    share: null,
  };
  report.share = sharePayloadOf(report);
  return report;
}

/** Every quote's time (rows' answers and failures, and probes back), oldest first. */
function quoteTimesOf(snap: WalletSnapshot, holdings: Holding[]): string[] {
  const quoteTimes = holdings.flatMap((h) =>
    h.quote.kind === "quoted" || h.quote.kind === "no_route" || h.quote.kind === "error" ? [h.quote.at] : [],
  );
  for (const r of snap.rows) if (r.done && r.small && r.plan === "quote") quoteTimes.push(iso(r.small.at));
  return quoteTimes.sort();
}

/** When the newest ANSWER landed (a route or no route; probes included, failed calls not): "Updated Xs ago". */
function lastAnswerAt(snap: WalletSnapshot): string | null {
  const answered = snap.rows.flatMap((r) =>
    r.plan === "quote" && r.done
      ? [r.full, r.small].flatMap((q) => (q && (q.kind === "route" || q.kind === "no_route") ? [q.at] : []))
      : [],
  );
  return answered.length ? iso(Math.max(...answered)) : null;
}

function freshnessOfReport(snap: WalletSnapshot, quoteTimes: string[], now: number): WalletReport["freshness"] {
  const cgTimes = snap.rows.map((r) => r.price.at);
  for (const c of snap.quoteCurrency.values()) cgTimes.push(c.at);
  const jupTimes = quoteTimes.map((t) => Date.parse(t));
  const rpcAt = snap.example
    ? snap.rows.length
      ? Math.max(...snap.rows.map((r) => r.factsAt))
      : null
    : snap.holdingsAt;
  return {
    coingecko: freshnessOf("coingecko", cgTimes.length ? Math.max(...cgTimes) : null, now),
    jupiter: freshnessOf("jupiter", jupTimes.length ? Math.max(...jupTimes) : null, now),
    solana_rpc: freshnessOf("solana_rpc", rpcAt, now),
  };
}

/** The cleanup card: empty accounts to close and the rent they give back. The example basket has none. */
function cleanupOf(snap: WalletSnapshot): WalletReport["cleanup"] {
  const c = snap.cleanup;
  if (!c) return { value: null, reason: "not_applicable", note: "The example basket has no token accounts to close." };
  return {
    emptyAccounts: c.emptyAccounts,
    frozenSkipped: c.frozenSkipped,
    reclaimableLamports: c.reclaimableLamports.toString(),
    source: "solana_rpc",
    at: iso(c.at),
    accounts: c.accounts.slice(0, CLEANUP_ACCOUNTS_MAX).map((a) => ({
      account: a.account,
      mint: a.mint,
      symbol: snap.rowFor(a.mint)?.token.symbol ?? (a.mint === WSOL_MINT ? "SOL" : null),
      tokenProgram: a.program,
      lamports: a.lamports.toString(),
      hasWithheldFees: a.withheld,
    })),
    ...reclaimUsdOf(snap, c.reclaimableLamports, c.at),
  };
}

/**
 * The share card's payload from a report: % real rounded down (100 with the price-lag flag), how many tokens, up to
 * three logos of the biggest rows in the totals, the time and whether it is the example. No amounts, no address.
 * Null while the report is partial or when % real is unknown.
 */
export function sharePayloadOf(r: WalletReport): SharePayload | null {
  const p = r.totals.pctReal;
  if (!r.progress.complete || p.value === null) return null;
  const logos = r.holdings
    .filter((h) => h.inTotals && h.token.logoUrl !== null && h.onScreenUsd.value !== null)
    .sort((a, b) => b.onScreenUsd.value! - a.onScreenUsd.value!)
    .map((h) => h.token.logoUrl!)
    .filter((l, i, all) => all.indexOf(l) === i)
    .slice(0, 3);
  return {
    kind: "share",
    schemaVersion: 1,
    pctReal: sharePctOf(p.value, p.priceLag),
    priceLag: p.priceLag,
    tokenCount: r.holdings.length,
    logos,
    snapshotAt: r.snapshotAt,
    example: r.example !== null,
    attribution: { ...ATTRIBUTION },
  };
}
