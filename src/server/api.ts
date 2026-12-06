import "@tanstack/react-start/server-only";
/**
 * The data API. Each call checks its input against the contracts, applies the per-IP limits, asks the engine and
 * answers either the payload (200) or a contract-valid `{ error }` with the status from API_ERROR_STATUS.
 *
 * The same functions back the HTTP routes (src/routes/api/**) and the server functions page loaders call
 * (src/server/fns.ts), so both give the same answers.
 */
import {
  API_ERROR_STATUS,
  RoundTripRequest,
  SnapshotId,
  SolanaAddress,
  WalletAddress,
  type ApiError,
  type MarketLists,
  type RoundTripCheck,
  type TokenDetail,
  type TokenInfo,
  type WalletReport,
} from "@/contracts";
import { getEngine, marketListsFor, type Engine } from "@/engine/engine";
import { apiError, json } from "./http";
import { API_LIMITS, clientIp, IpRateLimiter } from "./rate-limit";

export type ApiResult<T> = { ok: true; value: T } | { ok: false; status: number; error: ApiError };

export const NOT_A_SOLANA_ADDRESS = "That is not a Solana address. Check it and paste again.";
export const TOO_MANY = "Too many requests from this connection. Try again in a few seconds.";

const fail = (error: ApiError): ApiResult<never> => ({ ok: false, status: API_ERROR_STATUS[error.code], error });

export type ApiDeps = { engine: () => Engine; requests: IpRateLimiter; work: IpRateLimiter };

let shared: ApiDeps | null = null;
/** The process-wide engine and per-IP limits. The Blink's action routes take from the same buckets (src/server/actions.ts). */
export function apiDeps(): ApiDeps {
  shared ??= {
    engine: getEngine,
    requests: new IpRateLimiter(API_LIMITS.requests),
    work: new IpRateLimiter(API_LIMITS.work),
  };
  return shared;
}
const deps = apiDeps;

/**
 * Takes a request token, and a work token when the answer would start upstream calls. The data API and the Blink's
 * check both admit through here.
 */
export function admit(
  d: Pick<ApiDeps, "requests" | "work">,
  ip: string,
  startsWork: () => boolean,
): ApiResult<never> | null {
  const wait = d.requests.take(ip) || (startsWork() ? d.work.take(ip) : 0);
  return wait ? fail({ code: "rate_limited", message: TOO_MANY, retryAfterSec: wait }) : null;
}

const fromEngine = <T>(r: { ok: true; value: T } | { ok: false; error: ApiError }): ApiResult<T> =>
  r.ok ? r : fail(r.error);

const badSnapshot = (snapshot: string | null): ApiResult<never> | null =>
  snapshot !== null && !SnapshotId.safeParse(snapshot).success
    ? fail({
        code: "invalid_request",
        message: "That snapshot id is not one of ours.",
        issues: [{ path: "snapshot", message: "snapshot id looks like snap_<id>" }],
      })
    : null;

/**
 * WalletReport for an address or the example basket. The first answer comes back within about 2 s of the request
 * (once balances and prices are read); if quotes are still on their way it is partial (`progress.complete: false`,
 * rows `checking`). Ask again with `snapshot=<snapshotId>` after `progress.pollAfterMs` to get the same snapshot with
 * more rows filled in.
 */
export async function walletResult(
  address: string,
  snapshot: string | null,
  ip: string,
  d: ApiDeps = deps(),
): Promise<ApiResult<WalletReport>> {
  if (!WalletAddress.safeParse(address).success)
    return fail({ code: "invalid_address", message: NOT_A_SOLANA_ADDRESS, field: "address" });
  const bad = badSnapshot(snapshot);
  if (bad) return bad;
  const engine = d.engine();
  const limited = admit(d, ip, () => engine.startsWork({ kind: "wallet", address, snapshotId: snapshot }));
  if (limited) return limited;
  return fromEngine(await engine.wallet(address, { snapshotId: snapshot }));
}

/**
 * TokenDetail for one token held by a wallet (or the example basket). The wallet address is required. With
 * `snapshot` (the report's snapshotId) the page comes from that same snapshot while it is kept, so the token page
 * shows the same balances, prices and quotes as the report; an unknown or expired id gets a fresh snapshot.
 */
export async function tokenResult(
  mint: string,
  address: string | null,
  ip: string,
  d: ApiDeps = deps(),
  snapshot: string | null = null,
): Promise<ApiResult<TokenDetail>> {
  if (!SolanaAddress.safeParse(mint).success)
    return fail({ code: "invalid_address", message: NOT_A_SOLANA_ADDRESS, field: "mint" });
  if (address === null || address === "") {
    return fail({
      code: "invalid_request",
      message: "Give the wallet address too (?address=).",
      issues: [{ path: "address", message: "required" }],
    });
  }
  if (!WalletAddress.safeParse(address).success)
    return fail({ code: "invalid_address", message: NOT_A_SOLANA_ADDRESS, field: "address" });
  const bad = badSnapshot(snapshot);
  if (bad) return bad;
  const engine = d.engine();
  const limited = admit(d, ip, () => engine.startsWork({ kind: "token", address, mint, snapshotId: snapshot }));
  if (limited) return limited;
  return fromEngine(await engine.token(mint, address, { snapshotId: snapshot }));
}

/** RoundTripCheck: X USDC in, sold straight back, both quoted now, "if the price stays the same". */
export async function checkResult(
  mint: string | null,
  usd: string | number | null,
  ip: string,
  d: ApiDeps = deps(),
): Promise<ApiResult<RoundTripCheck>> {
  const parsed = RoundTripRequest.safeParse({ mint: mint ?? undefined, usd: usd ?? undefined });
  if (!parsed.success) {
    return fail({
      code: "invalid_request",
      message: "Give a token address and an amount in USD.",
      issues: parsed.error.issues
        .slice(0, 20)
        .map((i) => ({ path: i.path.join(".") || "(query)", message: i.message })),
    });
  }
  const amount = Math.round(parsed.data.usd * 100) / 100;
  if (amount < 1)
    return fail({
      code: "invalid_request",
      message: "Pick an amount of at least $1.",
      issues: [{ path: "usd", message: "at least 1" }],
    });
  const engine = d.engine();
  const limited = admit(d, ip, () => engine.startsWork({ kind: "check", mint: parsed.data.mint, usd: amount }));
  if (limited) return limited;
  return fromEngine(await engine.check(parsed.data.mint, amount));
}

/**
 * TokenInfo for "Check before you buy": paste a token address, get its name, symbol, logo, CoinGecko price and a short
 * pool summary. No quotes (that is checkResult). 404 when the address is not a token or has no name anywhere.
 */
export async function tokenInfoResult(
  mint: string | null,
  ip: string,
  d: ApiDeps = deps(),
): Promise<ApiResult<TokenInfo>> {
  if (!mint || !SolanaAddress.safeParse(mint).success)
    return fail({ code: "invalid_address", message: NOT_A_SOLANA_ADDRESS, field: "mint" });
  const engine = d.engine();
  const limited = admit(d, ip, () => engine.startsWork({ kind: "token_info", mint }));
  if (limited) return limited;
  return fromEngine(await engine.tokenInfo(mint));
}

/**
 * MarketLists for Check's starting screen: CoinGecko's Solana trending and new pools (rows only, no quotes). Each
 * list is cached 60 s on the server; a list CoinGecko could not give is Unknown, never sample rows.
 */
export async function marketListsResult(ip: string, d: ApiDeps = deps()): Promise<ApiResult<MarketLists>> {
  const engine = d.engine();
  const limited = admit(d, ip, () => engine.startsWork({ kind: "market_lists" }));
  if (limited) return limited;
  return fromEngine(await marketListsFor(engine));
}

export function toResponse<T>(r: ApiResult<T>): Response {
  return r.ok ? json(r.value) : apiError(r.error);
}

/** GET /api/wallet/$address[?snapshot=snap_...] -> WalletReport */
export async function getWallet(address: string, request: Request): Promise<Response> {
  const url = new URL(request.url);
  return toResponse(await walletResult(address, url.searchParams.get("snapshot"), clientIp(request)));
}

/** GET /api/token/$mint?address=<wallet or example-basket>[&snapshot=snap_...] -> TokenDetail */
export async function getToken(mint: string, request: Request): Promise<Response> {
  const url = new URL(request.url);
  return toResponse(
    await tokenResult(
      mint,
      url.searchParams.get("address"),
      clientIp(request),
      undefined,
      url.searchParams.get("snapshot"),
    ),
  );
}

/** GET /api/check?mint=<mint>&usd=<amount> -> RoundTripCheck */
export async function getCheck(request: Request): Promise<Response> {
  const url = new URL(request.url);
  return toResponse(await checkResult(url.searchParams.get("mint"), url.searchParams.get("usd"), clientIp(request)));
}

/** GET /api/token-info/$mint -> TokenInfo */
export async function getTokenInfo(mint: string, request: Request): Promise<Response> {
  return toResponse(await tokenInfoResult(mint, clientIp(request)));
}

/** GET /api/market-lists -> MarketLists */
export async function getMarketLists(request: Request): Promise<Response> {
  return toResponse(await marketListsResult(clientIp(request)));
}
