/**
 * The first-visit guide's state, kept apart from the guide itself so the wallet page can decide whether to show it
 * without loading its code (returning visitors never load it):
 *  - Seen: localStorage["lowtide:guide"] = "done", set on Skip, close, Esc and Got it. Where storage is blocked
 *    (private mode) it shows again on the next visit, but not again in the same tab.
 *  - Asked for again: "Show the 3-step guide" in the wallet menu and "Show me on a wallet" on How ask for it on one
 *    wallet. The ask waits in this tab's memory (never in the URL) until that wallet's page takes it.
 *  - Ready: only over a report that is on screen in full (On screen, If sold now and % real all have values), never
 *    over the loading shapes, an error or "Still checking".
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import type { WalletReport } from "@/contracts/client";

export const GUIDE_KEY = "lowtide:guide";

let closedInTab = false;

/** True once the guide was closed on this device (or in this tab, where storage is blocked). */
export function guideDone(): boolean {
  if (closedInTab) return true;
  try {
    return localStorage.getItem(GUIDE_KEY) === "done";
  } catch {
    return false;
  }
}

/** Skip, close, Esc or Got it: the guide does not come back by itself. */
export function markGuideDone(): void {
  closedInTab = true;
  try {
    localStorage.setItem(GUIDE_KEY, "done");
  } catch {
    /* private mode: it shows again next visit */
  }
}

type Ask = { address: string; n: number };
let ask: Ask | null = null;
let asks = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

/** Start the guide at step 1 on this wallet's page (the caller takes the person there). */
export function askForGuide(address: string): void {
  ask = { address, n: ++asks };
  emit();
}

/** A page took ask number `n`: it is used up (a later ask stays). */
function dropAsk(n: number): void {
  if (ask?.n !== n) return;
  ask = null;
  emit();
}

function useAsk(): Ask | null {
  return useSyncExternalStore(
    subscribe,
    () => ask,
    () => null,
  );
}

/** The report is on screen in full: every quote is in, On screen, If sold now and % real have values, no error. */
export function guideCanShow(report: WalletReport | null, failed: boolean): boolean {
  if (!report || failed || !report.progress.complete || !report.holdings.length) return false;
  const t = report.totals;
  return t.onScreenUsd.value !== null && t.ifSoldNowUsd.value !== null && t.pctReal.value !== null;
}

/**
 * The wallet page's guide slot. `run` numbers each showing, as the guide's key: an ask while it is open starts it
 * again at step 1. `open` stays false until the report is ready, so the guide's code loads only when it will show.
 * The report is never there during hydration (the data store answers the server's empty state then), so the first
 * check of the device's storage runs in the browser only.
 */
export function useGuide(address: string, report: WalletReport | null, failed: boolean) {
  const ready = guideCanShow(report, failed);
  const asked = useAsk();
  const [run, setRun] = useState(0);
  const [taken, setTaken] = useState(0);
  const [checked, setChecked] = useState(false);
  // Opened by itself on a first visit (no click or key led to it), rather than asked for.
  const [auto, setAuto] = useState(false);
  // Asked for from the wallet menu or How: from step 1, seen or not.
  if (asked && asked.address === address && asked.n !== taken) {
    setTaken(asked.n);
    setAuto(false);
    setRun((r) => r + 1);
  }
  // The first report on screen on this device.
  if (ready && !checked) {
    setChecked(true);
    if (!guideDone()) {
      setAuto(true);
      setRun((r) => r || 1);
    }
  }
  // The ask is used up once this page has taken it.
  useEffect(() => dropAsk(taken), [taken]);
  return {
    open: ready && run > 0,
    run,
    auto,
    close: () => {
      markGuideDone();
      setRun(0);
    },
  };
}
