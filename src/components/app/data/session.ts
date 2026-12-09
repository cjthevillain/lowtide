/**
 * What this tab knows about the person using it: the wallet in view, the wallet they connected (if any) and the
 * checks they ran. Kept in memory only, never written to the device or sent anywhere ("We never store an address you
 * paste"). A reload starts fresh.
 */
import { useSyncExternalStore } from "react";
import { useParams } from "@tanstack/react-router";
import { isWalletAddress, type WalletReport } from "@/contracts/client";
import type { SortKey } from "./report";

export type HistoryPoint = { snapshotId: string; at: string; onScreenUsd: number; ifSoldNowUsd: number };

type Session = {
  /** The wallet (or example basket) last opened in this tab. */
  walletInView: string | null;
  /** The wallet connected through a wallet app. Connecting reads the address only. */
  connected: { address: string; walletName: string } | null;
  /** The checks run in this tab, per address, oldest first. One point per snapshot. */
  history: Record<string, HistoryPoint[]>;
};

let state: Session = { walletInView: null, connected: null, history: {} };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
const SERVER: Session = { walletInView: null, connected: null, history: {} };

export function useSession<T>(select: (s: Session) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => select(state),
    () => select(SERVER),
  );
}

/** The wallet in view right now, outside React (a submit handler). */
export const walletInViewNow = (): string | null => state.walletInView;

export function setWalletInView(address: string) {
  if (state.walletInView === address) return;
  state = { ...state, walletInView: address };
  emit();
}

/**
 * The wallet the app chrome points at (the Wallet tab and the sidebar's wallet): the URL's address when it is a wallet
 * address, else the last wallet opened in this tab, else null. A link with a bad address shows its error page and never
 * becomes a link target.
 */
export function useAddressInView(): string | null {
  const params = useParams({ strict: false }) as { address?: string };
  const inView = useSession((s) => s.walletInView);
  if (params.address && isWalletAddress(params.address)) return params.address;
  return inView && isWalletAddress(inView) ? inView : null;
}

/** A wallet in view that turned out not to be one (a token mint): the Wallet tab stops pointing at it. */
export function forgetWalletInView(address: string) {
  if (state.walletInView !== address) return;
  state = { ...state, walletInView: null };
  emit();
}

export function setConnected(c: Session["connected"]) {
  state = { ...state, connected: c };
  emit();
}

/** Add a report to this tab's history (once per snapshot). Only known totals make a point. */
export function recordCheck(report: WalletReport) {
  const { onScreenUsd, ifSoldNowUsd } = report.totals;
  if (onScreenUsd.value === null || ifSoldNowUsd.value === null) return;
  const list = state.history[report.address] ?? [];
  if (list.some((p) => p.snapshotId === report.snapshotId)) return;
  const point = {
    snapshotId: report.snapshotId,
    at: report.snapshotAt,
    onScreenUsd: onScreenUsd.value,
    ifSoldNowUsd: ifSoldNowUsd.value,
  };
  state = {
    ...state,
    history: { ...state.history, [report.address]: [...list, point].sort((a, b) => a.at.localeCompare(b.at)) },
  };
  emit();
}

const NO_HISTORY: HistoryPoint[] = [];
export function useHistory(address: string): HistoryPoint[] {
  return useSession((s) => s.history[address] ?? NO_HISTORY);
}

// ---------------------------------------------------------------- the holdings table's sort

/** How the desktop holdings table is sorted. The token page steps through the tokens (‹ ›) in the same order. */
export type TableSort = { key: SortKey; dir: "asc" | "desc" };
let tableSort: TableSort = { key: "pctReal", dir: "asc" };
const sortListeners = new Set<() => void>();
const DEFAULT_SORT: TableSort = tableSort;

export function useTableSort(): TableSort {
  return useSyncExternalStore(
    (f) => {
      sortListeners.add(f);
      return () => sortListeners.delete(f);
    },
    () => tableSort,
    () => DEFAULT_SORT,
  );
}

export function setTableSort(next: TableSort) {
  tableSort = next;
  sortListeners.forEach((f) => f());
}

// ---------------------------------------------------------------- the wallet's scroll position

/**
 * Where the wallet page was scrolled when the person left it, per address, so "All holdings" on a token page goes
 * back to the same place. In memory only.
 */
const walletScroll = new Map<string, number>();
const restoreOnce = new Set<string>();

export function saveWalletScroll(address: string, y: number) {
  walletScroll.set(address, y);
}

/** Ask the wallet page to return to its saved position the next time it shows its report. */
export function restoreWalletScrollNext(address: string) {
  restoreOnce.add(address);
}

/** The position to return to, once (the top when the wallet was never scrolled in this tab), or null when not asked. */
export function takeWalletScroll(address: string): number | null {
  if (!restoreOnce.delete(address)) return null;
  return walletScroll.get(address) ?? 0;
}

// ---------------------------------------------------------------- "Where the gap comes from": By token or History

/** The view the person picked in the gap card; null until they pick (then the default depends on the checks). */
export type GapView = "token" | "history";
let gapView: GapView | null = null;
const gapListeners = new Set<() => void>();

export function useGapViewPick(): GapView | null {
  return useSyncExternalStore(
    (f) => {
      gapListeners.add(f);
      return () => gapListeners.delete(f);
    },
    () => gapView,
    () => null,
  );
}

/** The person's pick holds for the session (this tab, in memory). */
export function setGapView(v: GapView) {
  gapView = v;
  gapListeners.forEach((f) => f());
}

/** History needs two checks to be worth a switch: with fewer the card shows By token only. */
export const HISTORY_MIN_CHECKS = 2;

/**
 * By token while the wallet has fewer than 3 checks in this tab, History from 3 on, unless the person picked. With
 * fewer than 2 checks there is no switch, so By token whatever was picked before.
 */
export function gapViewOf(pick: GapView | null, checks: number): GapView {
  if (checks < HISTORY_MIN_CHECKS) return "token";
  return pick ?? (checks >= 3 ? "history" : "token");
}
