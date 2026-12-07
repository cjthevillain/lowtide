/**
 * The facts behind a wallet's "What we see" lines that take arithmetic over the rows. The app words them; working
 * them out here means every screen, and the golden run, see the same numbers.
 */
import type { Holding, Insight } from "@/contracts";
import { CHANGE_24H_MISSING_MAX_SHARE, CHANGE_24H_MOVERS_MIN_PCT } from "@/contracts/rules";
import type { Src } from "./report-totals";

/** Every insight the rows support, each kind once. */
export function insightsOf(holdings: Holding[], at: string, amountSrc: Src): Insight[] {
  const change = change24hOf(holdings, at, amountSrc);
  return change ? [change] : [];
}

/**
 * The tokens' on-screen move over 24 hours, from each row's 24h change with the same amounts: the value 24 hours ago
 * is now / (1 + change). Only rows in the totals with a known change count; when the rows without one hold more than
 * CHANGE_24H_MISSING_MAX_SHARE of the on-screen value there is no figure. The movers are the one or two rows that move
 * it most in its own direction, named when together they make up at least CHANGE_24H_MOVERS_MIN_PCT of that move.
 */
export function change24hOf(holdings: Holding[], at: string, amountSrc: Src): Insight | null {
  const parts: { mint: string; move: number; before: number }[] = [];
  let screen = 0;
  let missing = 0;
  for (const h of holdings) {
    const now = h.onScreenUsd.value;
    if (!h.inTotals || now === null) continue;
    screen += now;
    const c = h.change24hPct.value;
    if (c === null || !(1 + c / 100 > 0)) {
      missing += now;
      continue;
    }
    const before = now / (1 + c / 100);
    parts.push({ mint: h.token.mint, move: now - before, before });
  }
  if (!parts.length || (screen > 0 && missing / screen > CHANGE_24H_MISSING_MAX_SHARE)) return null;
  const before = parts.reduce((a, p) => a + p.before, 0);
  if (!(before > 0)) return null;
  const pct = (parts.reduce((a, p) => a + p.move, 0) / before) * 100;
  const down = pct < 0;
  const same = parts
    .filter((p) => (down ? p.move < 0 : p.move > 0))
    .sort((a, b) => Math.abs(b.move) - Math.abs(a.move));
  const sameTotal = same.reduce((a, p) => a + Math.abs(p.move), 0);
  const named = same.slice(0, 2);
  const sharePct =
    named.length && sameTotal > 0
      ? Math.floor((named.reduce((a, p) => a + Math.abs(p.move), 0) / sameTotal) * 100 + 1e-9)
      : 0;
  return {
    kind: "change_24h",
    pct,
    movers:
      sharePct >= CHANGE_24H_MOVERS_MIN_PCT
        ? { mints: named.map((p) => p.mint) as [string, ...string[]], sharePct }
        : null,
    source: "lowtide",
    from: [amountSrc, "coingecko"],
    at,
  };
}
