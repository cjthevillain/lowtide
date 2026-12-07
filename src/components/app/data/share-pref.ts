/**
 * The Share sheet's "Name the biggest leak" switch: on by default, and "off" is remembered on this device
 * (localStorage["lowtide:share-leak"] = "off"). Where storage is blocked (private mode) it holds for this tab only.
 */
import { useSyncExternalStore } from "react";

export const SHARE_LEAK_KEY = "lowtide:share-leak";

let offInTab: boolean | null = null;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};

function readOn(): boolean {
  if (offInTab !== null) return !offInTab;
  try {
    return localStorage.getItem(SHARE_LEAK_KEY) !== "off";
  } catch {
    return true;
  }
}

/** Turn the leak line on or off; "off" is kept on this device, "on" clears it. */
export function setShareLeakOn(on: boolean): void {
  offInTab = !on;
  try {
    if (on) localStorage.removeItem(SHARE_LEAK_KEY);
    else localStorage.setItem(SHARE_LEAK_KEY, "off");
  } catch {
    /* private mode: this tab only */
  }
  listeners.forEach((f) => f());
}

/** The switch's state: true (on) on the server and until this device says "off". */
export const useShareLeakOn = (): boolean => useSyncExternalStore(subscribe, readOn, () => true);
