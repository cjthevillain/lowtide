/**
 * The figures behind "the tide goes out", as the engine sent them.
 *
 * A complete report: on screen, if sold now and the two parts of the gap, as the summary prints them (moneyShown).
 * While quotes are still coming in, the number is a running tide: the engine's running rows (partialTotals), where
 * the rows still checking count at their screen price until their quote lands, each row rounded first.
 */
import type { Holding, WalletReport } from "@/contracts/client";
import { moneyShown, toCents } from "@/lib/format";
import {
  gapRowName,
  gapRows,
  gapTone,
  groupWords,
  lossOf,
  statusWords,
  wholeShares,
  type GapRow,
} from "../data/insights";
import { isQuotePending, listRows } from "../data/report";
import { heroChars, heroStep } from "../ui/hero-size";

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

export function tideTarget(report: WalletReport): TideTarget {
  const t = report.totals;
  const done = report.progress.rowsDone;
  const total = report.progress.rowsToQuote;
  if (report.progress.complete) {
    const shown = moneyShown(t, report.holdings);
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
  const running = report.partialTotals;
  const shown = moneyShown(t, report.holdings);
  // The engine's running rows (partialTotalsOf), each rounded first as at the end, so the screen total never moves
  // by a cent when the last quote lands.
  const counted = report.holdings.filter((h) => h.onScreenUsd.value !== null && (h.inTotals || isQuotePending(h)));
  const sumCents = (pick: (h: Holding) => number) => counted.reduce((a, h) => a + toCents(pick(h)), 0) / 100;
  const known = running?.onScreenUsd.value != null && running.ifSoldNowUsd.value != null;
  const screen = known ? sumCents((h) => h.onScreenUsd.value!) : null;
  const sold = known ? sumCents((h) => (h.inTotals ? h.sellNowUsd.value! : h.onScreenUsd.value!)) : null;
  const pct = running?.pctReal.value ?? null;
  return {
    available: screen !== null && sold !== null && pct !== null && screen > 0,
    complete: false,
    done,
    total,
    priceLag: running !== null && running.pctReal.value !== null && running.pctReal.priceLag,
    fig: {
      screen: cents(screen ?? 0),
      sold: cents(sold ?? 0),
      slips: shown.priceSlips ?? 0,
      noBuyers: shown.noBuyers ?? 0,
      pct: pct === null ? 0 : Math.max(0, Math.min(100, pct)),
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
  return heroStep(heroChars(values));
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
      name: gapRowName(g),
    };
    if (checking) {
      return {
        ...base,
        checking,
        reason: CHECKING_WORDS,
        tone: "neutral",
        lossUsd: 0,
        kind: "zero",
        sharePct: null,
        fillPct: 0,
      };
    }
    const c = lossCents[i]!;
    const words = merged ? groupWords(g, c) : null;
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
