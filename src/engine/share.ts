/**
 * The share payload of a report (WalletReport.share): the % real a card may show and, when one token is most of the
 * gap, the biggest leak, signed. Percentages and at most one public token symbol: no amounts, no address.
 */
import {
  ATTRIBUTION,
  gapGroups,
  type LeakCandidate,
  leakFactsOf,
  type SharePayload,
  sharePctOf,
  type WalletReport,
} from "@/contracts";
import { shareSecret, signLeak } from "./share-sign";

/**
 * The share card's payload from a report: % real rounded down (100 with the price-lag flag), how many tokens, the time,
 * whether it is the example, and the biggest leak (percentages and at most one symbol, signed with SHARE_SECRET; null
 * without one). No amounts, no address. Null while the report is partial or when % real is unknown.
 */
export function sharePayloadOf(r: WalletReport, secret: string | null = shareSecret()): SharePayload | null {
  const p = r.totals.pctReal;
  if (!r.progress.complete || p.value === null) return null;
  const pctReal = sharePctOf(p.value, p.priceLag);
  const example = r.example !== null;
  return {
    kind: "share",
    schemaVersion: 1,
    pctReal,
    priceLag: p.priceLag,
    tokenCount: r.holdings.length,
    snapshotAt: r.snapshotAt,
    example,
    attribution: { ...ATTRIBUTION },
    leak: secret ? signedLeakOf(r, { pct: pctReal, example, about: p.priceLag }, secret) : null,
  };
}

/** The top row of "Where the gap comes from" (the same rows the wallet shows), as the leak rule reads it. */
export function topGapRow(r: WalletReport): LeakCandidate | null {
  const { groups, shares } = gapGroups(r);
  const g = groups[0];
  if (!g?.length) return null;
  const h = g[0]!;
  return {
    merged: g.length > 1,
    sharePct: shares[0] ?? null,
    status: h.status,
    symbol: h.token.symbol,
    tokenPctReal: h.pctReal.value,
  };
}

function signedLeakOf(
  r: WalletReport,
  f: { pct: number; example: boolean; about: boolean },
  secret: string,
): SharePayload["leak"] {
  const leak = leakFactsOf({ pctReal: f.pct, priceLag: f.about, top: topGapRow(r) });
  return leak ? { ...leak, sig: signLeak(secret, f, leak) } : null;
}
