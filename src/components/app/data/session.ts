/**
 * What this tab knows about the person using it: the wallet in view, the wallet they connected (if any) and the
 * checks they ran. Kept in memory only, never written to the device or sent anywhere ("We never store an address you
 * paste"). A reload starts fresh.
 */
import { useSyncExternalStore } from "react";
import type { WalletReport } from "@/contracts/client";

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

export function setWalletInView(address: string) {
  if (state.walletInView === address) return;
  state = { ...state, walletInView: address };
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
  const point = { snapshotId: report.snapshotId, at: report.snapshotAt, onScreenUsd: onScreenUsd.value, ifSoldNowUsd: ifSoldNowUsd.value };
  state = { ...state, history: { ...state.history, [report.address]: [...list, point].sort((a, b) => a.at.localeCompare(b.at)) } };
  emit();
}

const NO_HISTORY: HistoryPoint[] = [];
export function useHistory(address: string): HistoryPoint[] {
  return useSession((s) => s.history[address] ?? NO_HISTORY);
}
