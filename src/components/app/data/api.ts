/**
 * The one client for the data API. Calls the real endpoints (GET /api/wallet, /api/token, /api/check) from the
 * browser and returns the contract payload or a typed error. No zod here (it stays out of the first load): the server
 * parses every payload against the contracts before it answers, so the client checks only the envelope.
 */
import type { ApiError, RoundTripCheck, TokenDetail, WalletReport } from "@/contracts/client";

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

async function getJson<T>(path: string, kind: string, signal?: AbortSignal): Promise<Loaded<T>> {
  let res: Response;
  try {
    res = await fetch(path, { signal, headers: { accept: "application/json" } });
  } catch (e) {
    if (signal?.aborted) throw e;
    return { ok: false, error: { kind: "network" } };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* not JSON: handled below */
  }
  if (res.ok && isObject(body) && body.kind === kind) return { ok: true, data: body as T };
  const error = isObject(body) && isObject(body.error) && typeof body.error.code === "string" ? (body.error as ApiError) : null;
  if (!res.ok && error) return { ok: false, error: { kind: "api", status: res.status, error } };
  return { ok: false, error: { kind: "bad_response", status: res.status } };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const enc = encodeURIComponent;

export const api = {
  /**
   * GET /api/wallet/$address: the wallet report (also the labelled example basket). With `snapshot` it polls a partial
   * report: the same snapshot comes back with more quotes filled in.
   */
  wallet: (address: string, signal?: AbortSignal, snapshot?: string) =>
    getJson<WalletReport>(`/api/wallet/${enc(address)}${snapshot ? `?snapshot=${enc(snapshot)}` : ""}`, "wallet_report", signal),
  /**
   * GET /api/token/$mint?address=: one token inside a wallet report. `snapshot` is the report on screen, so the token
   * page can show the same snapshot (the server ignores it until it reads it; today it reuses the wallet's snapshot
   * for 30 s and starts a new one after that).
   */
  token: (mint: string, address: string, signal?: AbortSignal, snapshot?: string) =>
    getJson<TokenDetail>(`/api/token/${enc(mint)}?address=${enc(address)}${snapshot ? `&snapshot=${enc(snapshot)}` : ""}`, "token_detail", signal),
  /** GET /api/check?mint=&usd=: the round trip for Check before you buy. */
  check: (mint: string, usd: number, signal?: AbortSignal) =>
    getJson<RoundTripCheck>(`/api/check?mint=${enc(mint)}&usd=${enc(String(usd))}`, "round_trip_check", signal),
};

export const keys = {
  wallet: (address: string) => `wallet:${address}`,
  token: (address: string, mint: string) => `token:${address}:${mint}`,
  check: (mint: string, usd: number) => `check:${mint}:${usd}`,
};
