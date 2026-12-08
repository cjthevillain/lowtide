/**
 * "Check a wallet": the paste-an-address dialog, opened from the landing and from every app page (the connect sheet's
 * "Paste an address instead", the footer, the sidebar, the Wallet tab with no wallet in view, "Check another wallet").
 * This module is the light half every opener imports: the open state and openCheckWallet(). The dialog itself
 * (start/CheckWalletDialog.tsx) loads on the first opening, or earlier when a connect sheet opens; the root mounts it
 * (start/CheckWalletMount.tsx). It holds no wallet-adapter code.
 */
import { useSyncExternalStore, type MouseEvent } from "react";
import { preloadable } from "./ui/lazy";
import { closeSheetsForSwap, sheetOpen } from "./ui/sheet-swap";

let open = false;
const listeners = new Set<() => void>();
const set = (next: boolean) => {
  if (open === next) return;
  open = next;
  listeners.forEach((f) => f());
};

export const CheckWalletDialog = preloadable(() => import("./start/CheckWalletDialog").then((m) => m.default));

/** Start loading the dialog's code, so a later opening shows it at once. */
export function preloadCheckWallet(): void {
  void CheckWalletDialog.preload().catch(() => {});
}

/**
 * Open Check a wallet. Its code loads first (when it is not there yet), then any open sheet gives way to it, so the
 * connect sheet's "Paste an address instead" reads as one sheet changing its content.
 */
export function openCheckWallet(): void {
  if (open) return;
  // The connect sheet closes itself as its button calls this, before the code below has loaded: ask now.
  const swap = sheetOpen();
  CheckWalletDialog.preload().then(
    () => {
      closeSheetsForSwap(swap);
      set(true);
    },
    // Offline before its code ever loaded: nothing opens, and the next tap tries again.
    () => {},
  );
}

/** A link to /w that opens Check a wallet in place on a plain click; a click for a new tab or window still follows it. */
export function onCheckWalletClick(e: MouseEvent<HTMLAnchorElement>): void {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  openCheckWallet();
}

export function closeCheckWallet(): void {
  set(false);
}

export function useCheckWalletOpen(): boolean {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => open,
    () => false,
  );
}
