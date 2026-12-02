/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional public RPC the browser may use for wallet connect. Never a key: VITE_* values reach the browser. */
  readonly VITE_SOLANA_RPC_URL?: string;
  /** Public site URL used in share links. */
  readonly VITE_SITE_URL?: string;
}
