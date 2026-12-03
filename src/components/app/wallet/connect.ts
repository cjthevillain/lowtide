/**
 * The light half of wallet connect: it holds no wallet code. The first tap on a connect button loads the wallet
 * host (wallet-adapter, Wallet Standard wallets, Mobile Wallet Adapter on Android) as a separate chunk, so the
 * first-load budget holds. Connecting reads the address only; nothing is signed.
 */
import { useSyncExternalStore } from "react";
import { setConnected } from "../data/session";

export type ConnectOptions = {
  /** Called with the base58 address once a wallet connects. */
  onConnected?: (address: string) => void;
  /** "Paste an address instead". */
  onPasteInstead?: () => void;
};

type Host = typeof import("./host");

let loading = false;
let loadError = false;
let hostPromise: Promise<Host> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

function loadHost(): Promise<Host> {
  hostPromise ??= import("./host").catch((e) => {
    hostPromise = null;
    throw e;
  });
  return hostPromise;
}

/** Open the connect sheet (loads the wallet code on the first call). Resolves true once it is open, false if the code failed to load. */
export function openConnect(opts: ConnectOptions = {}): Promise<boolean> {
  loading = true;
  loadError = false;
  emit();
  return loadHost().then(
    (host) => {
      loading = false;
      emit();
      host.openConnectSheet(opts);
      return true;
    },
    () => {
      loading = false;
      loadError = true;
      emit();
      return false;
    },
  );
}

/** Forget the connected wallet in this tab (and tell the wallet, if its code is loaded). */
export function disconnectWallet(): void {
  setConnected(null);
  hostPromise?.then((h) => h.disconnect()).catch(() => {});
}

export function useConnectState(): { loading: boolean; failed: boolean } {
  const l = useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => (loading ? 1 : 0) + (loadError ? 2 : 0),
    () => 0,
  );
  return { loading: (l & 1) === 1, failed: (l & 2) === 2 };
}
