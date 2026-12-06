/**
 * The figures behind "the tide goes out", from the wallet report alone (no new numbers from the engine).
 *
 * A complete report: on screen, if sold now and the two parts of the gap, as the summary prints them (moneyShown).
 * While quotes are still coming in, the number is a running tide: the rows still checking count at their screen price,
 * so running = if sold now (of the rows quoted) + their on-screen value, and the screen total = on screen (of the rows
 * quoted) + the same. Their difference is the gap so far. Rows left out of the totals for good never count.
 */
import type { Holding, WalletReport } from "@/contracts/client";
import { moneyShown, splitUsd, toCents } from "@/lib/format";
import { gapRows, gapTone, groupWords, lossOf, statusWords, wholeShares, type GapRow } from "../data/insights";
import { isQuotePending, listRows } from "../data/report";

/** What the summary draws: on screen, the hero, the parts of the gap, and the Vessel's level. */
export type Figures = { screen: number; sold: number; slips: number; noBuyers: number; pct: number };

export type TideTarget = {
  /** The figures are known (a screen total above 0 and, once complete, an If sold now and a % real). */
  available: boolean;
  fig: Figures;
  complete: boolean;
  /** Rows quoted so far, and rows to quote. */
  done: number;
  total: number;
  /** A quote beat the screen price (the number reads "≈100"). */
  priceLag: boolean;
};

const cents = (n: number) => toCents(n) / 100;

/** The rows still waiting for their quote that count at their screen price while the report fills in. */
function checkingRows(report: WalletReport): Holding[] {
  return listRows(report).filter((h) => isQuotePending(h) && h.onScreenUsd.value !== null);
}

export function tideTarget(report: WalletReport): TideTarget {
  const t = report.totals;
  const done = report.progress.rowsDone;
  const total = report.progress.rowsToQuote;
  if (report.progress.complete) {
    const shown = moneyShown(t);
    const pct = t.pctReal.value;
    const available = shown.onScreen !== null && shown.ifSoldNow !== null && pct !== null && shown.onScreen > 0;
    return {
      available,
      complete: true,
      done,
      total,
      priceLag: pct !== null && t.pctReal.priceLag,
      fig: {
        screen: shown.onScreen ?? 0,
        sold: shown.ifSoldNow ?? 0,
        slips: shown.priceSlips ?? 0,
        noBuyers: shown.noBuyers ?? 0,
        pct: pct === null ? 0 : Math.max(0, Math.min(100, pct)),
      },
    };
  }
  const waiting = checkingRows(report).reduce((a, h) => a + h.onScreenUsd.value!, 0);
  const shown = moneyShown(t);
  const screen = cents((shown.onScreen ?? 0) + waiting);
  const sold = cents((shown.ifSoldNow ?? 0) + waiting);
  return {
    available: screen > 0,
    complete: false,
    done,
    total,
    priceLag: sold > screen,
    fig: {
      screen,
      sold,
      slips: shown.priceSlips ?? 0,
      noBuyers: shown.noBuyers ?? 0,
      pct: screen > 0 ? Math.max(0, Math.min(100, (sold / screen) * 100)) : 0,
    },
  };
}

/** Where the tide starts: the screen value, nothing lost yet, the Vessel full. */
export function onScreenStart(target: TideTarget): Figures {
  return { screen: target.fig.screen, sold: target.fig.screen, slips: 0, noBuyers: 0, pct: 100 };
}

/**
 * The hero's size, from the widest of the numbers it will show (so it never changes mid-drain): 13 characters or
 * fewer is Display, 14 to 15 is 44 px, more is 36 px. Undefined means Display.
 */
export function heroSize(values: number[]): number | undefined {
  const chars = Math.max(0, ...values.map((v) => {
    const s = splitUsd(v);
    return s.whole.length + s.decimals.length;
  }));
  return chars <= 13 ? undefined : chars <= 15 ? 44 : 36;
}

/** A row of "Where the gap comes from", or a slot whose quote is still on its way. */
export type TideRow = GapRow & { checking: boolean };

const OWN = 3;
export const CHECKING_WORDS = "At screen price for now";

/**
 * The gap card's rows. Complete: the card's rows as always (gapRows). While quotes come in: one slot per row to quote,
 * at most four (the top three and the merged row), fixed from the first frame so the card never changes height. Quoted
 * rows come first, biggest loss first; rows still checking follow, biggest on screen first. The merged row is still
 * checking while any of its tokens is.
 */
export function tideRows(report: WalletReport): TideRow[] {
  if (report.progress.complete) {
    const { rows, anyLoss } = gapRows(report);
    return anyLoss ? rows.map((r) => ({ ...r, checking: false })) : [];
  }
  const quoted = report.holdings
    .filter((h) => h.inTotals && h.onScreenUsd.value !== null && h.sellNowUsd.value !== null)
    .map((h, i) => ({ h, i, loss: toCents(lossOf(h)) }))
    .sort((a, b) => b.loss - a.loss || (b.h.onScreenUsd.value ?? 0) - (a.h.onScreenUsd.value ?? 0) || a.i - b.i)
    .map((x) => x.h);
  const pending = listRows(report)
    .filter(isQuotePending)
    .map((h, i) => ({ h, i }))
    .sort((a, b) => (b.h.onScreenUsd.value ?? 0) - (a.h.onScreenUsd.value ?? 0) || a.i - b.i)
    .map((x) => x.h);
  const all = [...quoted, ...pending];
  const own = all.length <= OWN + 1 ? all : all.slice(0, OWN);
  const rest = all.slice(own.length);
  const groups: Holding[][] = [...own.map((h) => [h]), ...(rest.length ? [rest] : [])];
  // Shares of the gap so far: what the quoted rows lose (the merged row's quoted tokens count, though it shows Checking).
  const lossCents = groups.map((g) => g.filter((h) => !isQuotePending(h)).reduce((a, h) => a + toCents(lossOf(h)), 0));
  const lost = lossCents.map((c) => Math.max(0, c));
  const shares = wholeShares(lost);
  const top = Math.max(0, ...lost);
  return groups.map((g, i): TideRow => {
    const merged = g.length > 1;
    const checking = g.some(isQuotePending);
    const base = {
      key: merged ? "rest" : g[0]!.token.mint,
      tokens: g,
      merged,
      name: g.map((h) => h.token.name).join(", "),
    };
    if (checking) {
      return { ...base, checking, reason: CHECKING_WORDS, tone: "neutral", lossUsd: 0, kind: "zero", sharePct: null, fillPct: 0 };
    }
    const c = lossCents[i]!;
    const words = merged ? groupWords(g) : null;
    const h = g[0]!;
    return {
      ...base,
      checking,
      reason: words ? words.reason : statusWords(h.status),
      tone: words ? words.tone : gapTone(h.status),
      lossUsd: c / 100,
      kind: c > 0 ? "loss" : c < 0 ? "gain" : "zero",
      sharePct: c > 0 ? shares[i]! : null,
      fillPct: c > 0 && top > 0 ? (c / top) * 100 : 0,
    };
  });
}
