/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Optional public RPC the browser may use for wallet connect. Never a key: VITE_* values reach the browser. */
  readonly VITE_SOLANA_RPC_URL?: string;
  /** Public site URL used in share links. */
  readonly VITE_SITE_URL?: string;
  /** "1" shows the final hand-off button on the review sheets (off in production; sending is not built yet). */
  readonly VITE_LOWTIDE_SELL?: string;
}
