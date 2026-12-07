/**
 * Server functions for page loaders: the same answers as the HTTP API (src/server/api.ts), without the page calling
 * its own HTTP endpoint during server rendering. Each returns an ApiResult:
 *
 *   { ok: true, value }              the payload (WalletReport, TokenDetail, RoundTripCheck, TokenInfo)
 *   { ok: false, status, error }     the same ApiError and status the HTTP route would answer
 *
 * A partial wallet report (`progress.complete: false`) is polled with the same function and `snapshot` set to its
 * `snapshotId`, after `progress.pollAfterMs`.
 *
 * The engine is imported inside each handler, so none of it reaches the browser bundle.
 */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

async function ip(): Promise<string> {
  const { clientIp } = await import("./rate-limit");
  return clientIp(getRequest());
}

/** fetchWalletReport({ data: { address, snapshot? } }) */
export const fetchWalletReport = createServerFn({ method: "GET" })
  .validator((d: { address: string; snapshot?: string | null }) => ({
    address: str(obj(d).address) ?? "",
    snapshot: str(obj(d).snapshot),
  }))
  .handler(async ({ data }) => {
    const { walletResult } = await import("./api");
    return walletResult(data.address, data.snapshot, await ip());
  });

/** fetchTokenDetail({ data: { mint, address, snapshot? } }): with `snapshot`, the page comes from that report's snapshot */
export const fetchTokenDetail = createServerFn({ method: "GET" })
  .validator((d: { mint: string; address: string; snapshot?: string | null }) => ({
    mint: str(obj(d).mint) ?? "",
    address: str(obj(d).address),
    snapshot: str(obj(d).snapshot),
  }))
  .handler(async ({ data }) => {
    const { tokenResult } = await import("./api");
    return tokenResult(data.mint, data.address, await ip(), undefined, data.snapshot);
  });

/** fetchRoundTrip({ data: { mint, usd } }) */
export const fetchRoundTrip = createServerFn({ method: "GET" })
  .validator((d: { mint: string; usd: number }) => {
    const o = obj(d);
    return { mint: str(o.mint), usd: typeof o.usd === "number" || typeof o.usd === "string" ? o.usd : null };
  })
  .handler(async ({ data }) => {
    const { checkResult } = await import("./api");
    return checkResult(data.mint, data.usd, await ip());
  });

/** fetchTokenInfo({ data: { mint } }): name, price and pools for "Check before you buy" */
export const fetchTokenInfo = createServerFn({ method: "GET" })
  .validator((d: { mint: string }) => ({ mint: str(obj(d).mint) }))
  .handler(async ({ data }) => {
    const { tokenInfoResult } = await import("./api");
    return tokenInfoResult(data.mint, await ip());
  });

/**
 * fetchShareFacts({ data: { pct, query } }): a share link's facts as the server trusts them. The biggest leak comes
 * back only when its signature checks out; anything else gives the plain facts (never an error).
 */
export const fetchShareFacts = createServerFn({ method: "GET" })
  .validator((d: { pct: number; query: Record<string, unknown> }) => {
    const o = obj(d);
    const q = obj(o.query);
    const pick = (k: string) => (typeof q[k] === "string" || typeof q[k] === "number" ? q[k] : undefined);
    return {
      pct: typeof o.pct === "number" && Number.isInteger(o.pct) && o.pct >= 0 && o.pct <= 100 ? o.pct : 0,
      query: Object.fromEntries(["example", "about", "t", "g", "k", "r", "s"].map((k) => [k, pick(k)])),
    };
  })
  .handler(async ({ data }) => {
    const { trustedShareFacts } = await import("./share-facts");
    return trustedShareFacts(data.pct, data.query);
  });

/**
 * fetchLandingFeatures(): the facts for the landing's "What it does" cards, from the server's cached example answers,
 * else the dated snapshot. Never waits on a source (see landing-features.ts).
 */
export const fetchLandingFeatures = createServerFn({ method: "GET" }).handler(async () => {
  const { landingFeatures } = await import("./landing-features");
  return landingFeatures();
});
