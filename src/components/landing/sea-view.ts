/**
 * What the Sea glass landing's live blocks show, worked out from the one example-basket snapshot (live.tsx). Pure
 * functions, so they are unit-tested. An unknown value stays null here and the page prints "Not available", never 0.
 */
import {
  EXIT_DOOR_LABEL,
  STATUS_LABEL,
  pctRealRaw,
  type Holding,
  type StatusPill,
  type TokenRef,
  type WalletReport,
} from "@/contracts/client";
import { listRows } from "@/components/app/data/report";
import { usdWords } from "@/lib/format";
import { wholePct } from "./pct";

export type SeaTone = "up" | "warn" | "down" | "neutral";

/** Pill colours on the landing. Unlike the app, "Dead" is red here (the design's down colours). */
export const SEA_TONE: Record<StatusPill, SeaTone> = {
  sells_in_full: "up",
  price_slips: "warn",
  no_buyers: "down",
  dead: "down",
  lookalike: "down",
  unavailable: "neutral",
  checking: "neutral",
  not_checked: "neutral",
};

/** Statuses whose pill leads with the % real ("91% · Price slips"). The others show their word alone ("Checking"). */
const WITH_PCT = new Set<StatusPill>(["sells_in_full", "price_slips", "no_buyers", "dead"]);

/** One status pill: the status, its % real when known, and "≈" when the quote beat the screen price. */
export type PillFacts = { status: StatusPill; pct: number | null; about: boolean };

export function pillOf(h: Holding): PillFacts {
  const p = h.pctReal;
  return { status: h.status, pct: p.value, about: "priceLag" in p ? p.priceLag : false };
}

/** "91% · Price slips", "≈100% · Sells in full", "Checking". Every pill has its word. */
export function pillText(p: PillFacts): string {
  const word = STATUS_LABEL[p.status];
  if (!WITH_PCT.has(p.status) || p.pct === null) return word;
  return `${p.about ? "≈" : ""}${wholePct(p.pct)}% · ${word}`;
}

/** Worst news first: the order the peek lists rows in. */
const ORDER: StatusPill[] = [
  "dead",
  "no_buyers",
  "lookalike",
  "price_slips",
  "unavailable",
  "checking",
  "not_checked",
  "sells_in_full",
];

const bySymbol = (a: Holding, b: Holding) =>
  a.token.symbol.localeCompare(b.token.symbol, "en", { sensitivity: "base" });

/** Worst status first, then the lowest % real, then the bigger bag. */
export function worstFirst(rows: Holding[]): Holding[] {
  return [...rows].sort(
    (a, b) =>
      ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
      (a.pctReal.value ?? 101) - (b.pctReal.value ?? 101) ||
      (b.onScreenUsd.value ?? 0) - (a.onScreenUsd.value ?? 0),
  );
}

/** A peek row: one token, or the last few tokens of the same status together ("Bonk, JUP, SOL"). */
export type PeekRow = {
  key: string;
  tokens: TokenRef[];
  name: string;
  screen: number | null;
  sold: number | null;
  pill: PillFacts;
};

const sumKnown = (xs: (number | null)[]) =>
  xs.some((x) => x === null) ? null : xs.reduce<number>((s, x) => s + (x ?? 0), 0);

function single(h: Holding): PeekRow {
  return {
    key: h.token.mint,
    tokens: [h.token],
    name: h.token.symbol,
    screen: h.onScreenUsd.value,
    sold: h.sellNowUsd.value,
    pill: pillOf(h),
  };
}

function group(status: StatusPill, rows: Holding[]): PeekRow {
  const sorted = [...rows].sort(bySymbol);
  const screen = sumKnown(sorted.map((h) => h.onScreenUsd.value));
  const sold = sumKnown(sorted.map((h) => h.sellNowUsd.value));
  const raw = screen !== null && sold !== null ? pctRealRaw(sold, screen) : null;
  return {
    key: sorted.map((h) => h.token.mint).join("+"),
    tokens: sorted.map((h) => h.token),
    name: sorted.map((h) => h.token.symbol).join(", "),
    screen,
    sold,
    pill: { status, pct: raw === null ? null : Math.min(100, raw), about: raw !== null && raw > 100 },
  };
}

/**
 * The hero peek's rows (at most `slots`): the worst rows one by one, and when the rest share one status, those
 * together in the last row. Otherwise the first `slots` rows.
 */
export function peekRows(r: WalletReport, slots = 4): PeekRow[] {
  const rows = worstFirst(listRows(r));
  if (rows.length <= slots) return rows.map(single);
  const rest = rows.slice(slots - 1);
  const status = rest[0]?.status;
  if (status && rest.every((h) => h.status === status))
    return [...rows.slice(0, slots - 1).map(single), group(status, rest)];
  return rows.slice(0, slots).map(single);
}

/** How it works, step 2: up to two "Price slips" rows, then other rows by name, three in all. */
export function stepRows(r: WalletReport): { key: string; name: string; pill: PillFacts }[] {
  const rows = worstFirst(listRows(r));
  const slips = rows.filter((h) => h.status === "price_slips").slice(0, 2);
  const others = rows
    .filter((h) => !slips.includes(h) && h.status !== "dead" && h.status !== "no_buyers")
    .sort(bySymbol);
  return [...slips, ...others].slice(0, 3).map((h) => ({ key: h.token.mint, name: h.token.symbol, pill: pillOf(h) }));
}

/** The app window's table: the holdings list in the app's own order (biggest gap first). */
export function tableRows(r: WalletReport): Holding[] {
  return listRows(r);
}

/** The bar's three parts, as flex weights (whole dollars, like the design): kept, price slips, no buyers. */
export function barWeights(r: WalletReport): { kept: number; slips: number; noBuyers: number } | null {
  const t = r.totals;
  const screen = t.onScreenUsd.value;
  const kept = t.ifSoldNowUsd.value;
  if (screen === null || kept === null || !(screen > 0)) return null;
  return {
    kept: Math.max(0, Math.min(kept, screen)),
    slips: Math.max(0, t.gap.priceSlipsUsd.value ?? 0),
    noBuyers: Math.max(0, t.gap.noBuyersUsd.value ?? 0),
  };
}

/** The app's "no buyers" alert, word for word (the server's ALERT_TEXT.no_buyers; a unit test keeps them equal). */
export function noBuyersAlert(symbol: string, screenUsd: number | null): string {
  return `${symbol}: no buyers right now. A sale of your whole bag finds no route${screenUsd !== null ? `; on screen it shows ${usdWords(screenUsd)}` : ""}.`;
}

/** The chapter 3 push as designed (example basket at 16:37 UTC, 3 Dec 2026). */
export const EXAMPLE_ALERT =
  "TED: no buyers right now. A sale of your whole bag finds no route; on screen it shows $401.74.";
export const EXAMPLE_ALERT_AT = "2026-12-03T16:37:00.000Z";

/**
 * The chapter 3 push: live when the snapshot has TED with no route and its on-screen value (the alert would say
 * exactly this), else the fixed example. `at` is the time the text is true at.
 */
export function chapterAlert(r: WalletReport | null): { text: string; at: string; live: boolean } {
  const ted = r?.holdings.find((h) => h.token.symbol === "TED");
  if (r && ted && ted.quote.kind === "no_route" && ted.onScreenUsd.value !== null) {
    return { text: noBuyersAlert(ted.token.symbol, ted.onScreenUsd.value), at: r.quotedTo ?? r.snapshotAt, live: true };
  }
  return { text: EXAMPLE_ALERT, at: EXAMPLE_ALERT_AT, live: false };
}

/** The time a snapshot was quoted at: its last quote, else when it was put together. */
export const quotedAt = (r: WalletReport) => r.quotedTo ?? r.snapshotAt;

/** The logo for a symbol from the snapshot (the chapter cards show Delia), when the basket has it. */
export function tokenBySymbol(r: WalletReport | null, symbol: string): TokenRef | null {
  return r?.holdings.find((h) => h.token.symbol === symbol)?.token ?? null;
}

/** Exit door, by kind: "Bonk, JUP, SOL · Whole bag", "DELIA, INFINITE · Part of bag", "TED · None" (rows in the list). */
export function exitDoorRows(
  r: WalletReport,
): { kind: "whole_bag" | "part_of_bag" | "none"; names: string; label: string }[] {
  const rows = listRows(r);
  return (["whole_bag", "part_of_bag", "none"] as const)
    .map((kind) => ({ kind, hs: rows.filter((h) => h.exitDoor.kind === kind).sort(bySymbol) }))
    .filter((g) => g.hs.length > 0)
    .map((g) => ({ kind: g.kind, names: g.hs.map((h) => h.token.symbol).join(", "), label: EXIT_DOOR_LABEL[g.kind] }));
}
