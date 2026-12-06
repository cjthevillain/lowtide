/**
 * API envelope. A success returns the payload itself (WalletReport, TokenDetail, RoundTripCheck, Health).
 * A failure returns `{ error: ApiError }` with the HTTP status from API_ERROR_STATUS.
 *
 * "No buyers" is NEVER an API error: it is a normal 200 payload whose rows carry `quote.kind = 'no_route'`.
 * A failed source call inside a 200 payload is a row with `quote.kind = 'error'` (shown as "Not available").
 */
import { z } from "zod";
import { ExternalSource, PlainText } from "./primitives";
import { CoinGeckoKeyStatus, SourceHealthList } from "./source-health";

/** HTTP methods an API route can answer (for 405 method_not_allowed). */
export const HttpMethod = z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
export type HttpMethod = z.infer<typeof HttpMethod>;

export const ApiError = z.discriminatedUnion("code", [
  z.object({ code: z.literal("invalid_address"), message: PlainText, field: z.string().min(1) }),
  z.object({
    code: z.literal("invalid_request"),
    message: PlainText,
    issues: z.array(z.object({ path: z.string(), message: z.string().min(1) })).max(20),
  }),
  z.object({ code: z.literal("not_found"), message: PlainText }),
  z.object({ code: z.literal("rate_limited"), message: PlainText, retryAfterSec: z.number().int().positive() }),
  z.object({
    code: z.literal("upstream_unavailable"),
    message: PlainText,
    source: ExternalSource,
    retryAfterSec: z.number().int().positive().nullable(),
    /**
     * CoinGecko only, when the cause is the server's key: none is set (`missing`) or CoinGecko turned it down
     * (`rejected`). Asking again does not help until the key is fixed. Never the key itself. Since 6 Dec.
     */
    keyStatus: z.enum(["missing", "rejected"]).optional(),
  }),
  z.object({ code: z.literal("not_implemented"), message: PlainText, route: z.string().startsWith("/api/") }),
  /**
   * One of our own features cannot serve this right now (not an outside source): `push` when the server has no VAPID
   * keys (POST /api/watch), `watch` when the watcher is full (it checks no more wallets than its share of the limits
   * allows; docs/ARCHITECTURE.md, Watch).
   */
  z.object({
    code: z.literal("service_unavailable"),
    message: PlainText,
    feature: z.enum(["push", "watch"]),
    retryAfterSec: z.number().int().positive().nullable(),
  }),
  /**
   * The path is one of our API routes, but it does not answer this method (since 4 Dec). `allow` lists the methods it
   * does answer, the same list as the response's Allow header.
   */
  z.object({ code: z.literal("method_not_allowed"), message: PlainText, allow: z.array(HttpMethod).min(1) }),
  z.object({ code: z.literal("internal"), message: PlainText, requestId: z.string().nullable() }),
  /**
   * The address asked for as a wallet is not one: `isMint` when it is a token mint (its account belongs to a token
   * program and has a mint's size). The app sends the visitor to Check with that token instead. Since 6 Dec.
   */
  z.object({ code: z.literal("not_a_wallet"), message: PlainText, isMint: z.boolean() }),
  /**
   * The wallet holds more tokens than one report carries: `found` rows (priced tokens, lookalikes, dust and frozen
   * rows) against the report's `limit` (WALLET_HOLDINGS_MAX). Not an outage, and asking again gives the same answer.
   * Since 6 Dec.
   */
  z.object({
    code: z.literal("too_many_accounts"),
    message: PlainText,
    limit: z.number().int().positive(),
    found: z.number().int().positive(),
  }),
]);
export type ApiError = z.infer<typeof ApiError>;
export type ApiErrorCode = ApiError["code"];

export const ApiErrorBody = z.object({ error: ApiError });
export type ApiErrorBody = z.infer<typeof ApiErrorBody>;

export const API_ERROR_STATUS: Record<ApiErrorCode, number> = {
  invalid_address: 400,
  invalid_request: 400,
  not_found: 404,
  rate_limited: 429,
  upstream_unavailable: 503,
  not_implemented: 501,
  service_unavailable: 503,
  method_not_allowed: 405,
  internal: 500,
  too_many_accounts: 422,
  not_a_wallet: 422,
};

/** GET /api/health: always 200 while the process runs; per-source health says what works. */
export const Health = z.object({
  ok: z.literal(true),
  name: z.literal("lowtide"),
  version: z.string().min(1),
  commit: z.string().nullable(),
  uptimeSec: z.number().int().nonnegative(),
  /** Which CoinGecko plan the server's key is for: "pro", "demo", or "none" (no key). Never the key itself. */
  coingeckoPlan: z.enum(["pro", "demo", "none"]),
  /**
   * Whether that key is `missing`, `rejected` by CoinGecko (401 or 403) or `ok`, the same as the CoinGecko entry in
   * `sources`. Left out while a key is set but no call has said yet. Never the key itself. Since 6 Dec.
   */
  coingeckoKey: CoinGeckoKeyStatus.optional(),
  sources: SourceHealthList,
});
export type Health = z.infer<typeof Health>;
