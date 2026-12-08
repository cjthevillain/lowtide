/** What a connect sheet is opened with: shared by the light connect half (connect.ts) and the wallet host. */
export type ConnectOptions = {
  /** Called with the base58 address once a wallet connects. */
  onConnected?: (address: string) => void;
  /** "Paste an address instead" (default: open Check a wallet, in connect.ts). */
  onPasteInstead?: () => void;
};
