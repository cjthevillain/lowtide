/**
 * The one client for the data API. Calls the real endpoints (GET /api/wallet, /api/token, /api/check, /api/token-info) from the
 * browser and returns the contract payload or a typed error. No zod here (it stays out of the first load): the server
 * parses every payload against the contracts before it answers, so the client checks only the envelope.
 */
import type { ApiError, MarketLists, RoundTripCheck, TokenDetail, TokenInfo, WalletReport } from "@/contracts/client";

/** Why a load failed. "No buyers" is never one of these: it is a normal payload. */
export type LoadError =
  /** The API answered with its error envelope (invalid address, rate limited, a source down, not ready yet...). */
  | { kind: "api"; status: number; error: ApiError }
  /** The request never got an answer (offline, DNS, connection reset). */
  | { kind: "network" }
  /** An answer that is neither the payload nor the error envelope. */
  | { kind: "bad_response"; status: number }
  /** A partial wallet report stopped filling in (the polls kept failing, or took longer than we wait). */
  | { kind: "stalled" };

export type Loaded<T> = { ok: true; data: T } | { ok: false; error: LoadError };

/**
 * One JSON request. `accept` says whether a successful answer is the payload (for /api/watch answers, which carry no
 * `kind`); a 202 or 204 with no body is accepted as `null` when `empty` is set. Errors use the ApiError envelope.
 */
export async function requestJson<T>(
  path: string,
  opts: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    signal?: AbortSignal;
    accept: (body: unknown) => boolean;
    empty?: boolean;
    /** The same GET, already sent by the page before the app loaded (see earlyWalletScript). */
    early?: Promise<Response> | null;
  },
): Promise<Loaded<T>> {
  let res: Response;
  try {
    res = await (opts.early ??
      fetch(path, {
        method: opts.method ?? "GET",
        signal: opts.signal,
        headers:
          opts.body === undefined
            ? { accept: "application/json" }
            : { accept: "application/json", "content-type": "application/json" },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      }));
    if (opts.signal?.aborted) throw opts.signal.reason;
  } catch (e) {
    if (opts.signal?.aborted) throw e;
    return { ok: false, error: { kind: "network" } };
  }
  if (opts.empty && res.ok && (res.status === 202 || res.status === 204)) return { ok: true, data: null as T };
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON: handled below */
  }
  if (res.ok && opts.accept(body)) return { ok: true, data: body as T };
  const error =
    isObject(body) && isObject(body.error) && typeof body.error.code === "string" ? (body.error as ApiError) : null;
  if (!res.ok && error) return { ok: false, error: { kind: "api", status: res.status, error } };
  return { ok: false, error: { kind: "bad_response", status: res.status } };
}

const getJson = <T>(path: string, kind: string, signal?: AbortSignal, early?: Promise<Response> | null) =>
  requestJson<T>(path, { signal, early, accept: (b) => isObject(b) && b.kind === kind });

// ---------------------------------------------------------------- the wallet report, asked for by the HTML itself

type Early = { url: string; at: number; res: Promise<Response> };
const EARLY_MAX_AGE_MS = 15_000;

/**
 * An inline script for the wallet page's head: it asks for the wallet report while the app's code is still loading,
 * so the answer is on its way (or here) when the page first needs it. Only for an address that passed the address
 * check (base58, or the example placeholder), so nothing from the URL reaches the script unescaped.
 *
 * It asks once per page. After hydration the router adds a route's inline script again unless it finds the same one
 * on the page, and it compares nonce attributes to decide; browsers blank a script's nonce attribute once it is
 * parsed (nonce hiding), so with the CSP nonce it never finds the server's copy. A copy that runs while the same
 * script is already in the document does nothing.
 */
export function earlyWalletScript(address: string): string {
  const url = JSON.stringify(`/api/wallet/${enc(address)}`);
  const once = `var me=document.currentScript,all=document.scripts;for(var i=0;i<all.length;i++){var s=all[i];if(me&&s!==me&&!s.src&&s.textContent===me.textContent)return}`;
  return `(function(){try{${once}var u=${url},r=fetch(u,{headers:{accept:"application/json"}});r.catch(function(){});window.__ltEarly={url:u,at:Date.now(),res:r}}catch(e){}})()`;
}

/** Take the page's early request for this path, once, if it is fresh. */
function takeEarly(path: string): Promise<Response> | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { __ltEarly?: Early };
  const e = w.__ltEarly;
  if (!e || e.url !== path) return null;
  w.__ltEarly = undefined;
  return Date.now() - e.at <= EARLY_MAX_AGE_MS ? e.res : null;
}

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const enc = encodeURIComponent;

export const api = {
  /**
   * GET /api/wallet/$address: the wallet report (also the labelled example basket). With `snapshot` it polls a partial
   * report: the same snapshot comes back with more quotes filled in.
   */
  wallet: (address: string, signal?: AbortSignal, snapshot?: string) => {
    const path = `/api/wallet/${enc(address)}${snapshot ? `?snapshot=${enc(snapshot)}` : ""}`;
    return getJson<WalletReport>(path, "wallet_report", signal, snapshot ? null : takeEarly(path));
  },
  /**
   * GET /api/token/$mint?address=: one token inside a wallet report. `snapshot` is the report on screen: while the
   * server keeps that snapshot, the token page is served from it, so the panel matches the list beside it. Balances,
   * prices and the full-sale quote are the list's; only the exit door's quotes are asked when the page first opens.
   * The label offers Refresh once the snapshot is 30 s old. Without `snapshot`, the address's fresh one or a new one.
   */
  token: (mint: string, address: string, signal?: AbortSignal, snapshot?: string) =>
    getJson<TokenDetail>(
      `/api/token/${enc(mint)}?address=${enc(address)}${snapshot ? `&snapshot=${enc(snapshot)}` : ""}`,
      "token_detail",
      signal,
    ),
  /** GET /api/check?mint=&usd=: the round trip for Check before you buy. */
  check: (mint: string, usd: number, signal?: AbortSignal) =>
    getJson<RoundTripCheck>(`/api/check?mint=${enc(mint)}&usd=${enc(String(usd))}`, "round_trip_check", signal),
  /** GET /api/token-info/$mint: name, CoinGecko price and pool summary for a pasted token, before any quote. */
  tokenInfo: (mint: string, signal?: AbortSignal) =>
    getJson<TokenInfo>(`/api/token-info/${enc(mint)}`, "token_info", signal),
  /** GET /api/market-lists: CoinGecko's Solana trending and new pools for Check's starting screen (no quotes). */
  marketLists: (signal?: AbortSignal) => getJson<MarketLists>("/api/market-lists", "market_lists", signal),
};

export const keys = {
  wallet: (address: string) => `wallet:${address}`,
  token: (address: string, mint: string) => `token:${address}:${mint}`,
  check: (mint: string, usd: number) => `check:${mint}:${usd}`,
  tokenInfo: (mint: string) => `token-info:${mint}`,
  marketLists: () => "market-lists",
};
