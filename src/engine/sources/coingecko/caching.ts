/**
 * How CoinGecko answers are cached. Batch endpoints are cached per token, so a token read for one wallet is free for
 * the next; when a call fails, a value up to STALE_FACTOR x its refresh target old is served instead and the source
 * health says so.
 */
import type { TtlCache } from "../../cache";
import type { EngineContext } from "../../context";
import type { CallErr, CallResult } from "../../upstream";

/** Value or a marker per key: the token is not listed, or the call failed. */
export type Lookup<V> =
  { kind: "ok"; value: V } | { kind: "not_listed"; at: number } | { kind: "error"; error: CallErr };

const STALE_FACTOR = 10;

/** A failed call serves a value up to STALE_FACTOR x its refresh target old, and the source health says so. */
export function staleFallback(ctx: EngineContext, ttl: number) {
  return { maxAgeMs: ttl * STALE_FACTOR, served: (at: number) => ctx.health.coingecko.servedCached(at) };
}

/**
 * Shared batching: per-key cache, misses fetched in batches of `size` (each batch coalesced), keys the answer does
 * not mention cached as not listed. On failure, values up to STALE_FACTOR x TTL old are served and marked.
 */
export async function batched<V>(
  ctx: EngineContext,
  cache: TtlCache<V | null>,
  ttl: number,
  keys: string[],
  size: number,
  fetchBatch: (batch: string[]) => Promise<CallResult<Map<string, V>>>,
): Promise<Map<string, Lookup<V>>> {
  const out = new Map<string, Lookup<V>>();
  const missing: string[] = [];
  for (const k of new Set(keys)) {
    const hit = cache.fresh(k);
    if (hit) out.set(k, hit.value === null ? { kind: "not_listed", at: hit.at } : { kind: "ok", value: hit.value });
    else missing.push(k);
  }
  const batches: string[][] = [];
  for (let i = 0; i < missing.length; i += size) batches.push(missing.slice(i, i + size));
  await Promise.all(
    batches.map(async (batch) => {
      let err: CallErr | null = null;
      try {
        await cache.coalesce(`batch:${batch.join(",")}`, async () => {
          const r = await fetchBatch(batch);
          if (!r.ok) throw r;
          for (const k of batch) cache.set(k, r.value.get(k) ?? null, r.at);
          return null;
        });
      } catch (e) {
        err = e as CallErr;
      }
      for (const k of batch) out.set(k, settled(ctx, cache, ttl, k, err));
    }),
  );
  return out;
}

/** One key of a batch once its call has settled: the cached value (stale when the call failed) or the error. */
function settled<V>(
  ctx: EngineContext,
  cache: TtlCache<V | null>,
  ttl: number,
  k: string,
  err: CallErr | null,
): Lookup<V> {
  const e = err ? cache.lastGood(k, ttl * STALE_FACTOR) : (cache.fresh(k) ?? cache.lastGood(k, ttl));
  if (e) {
    if (err) ctx.health.coingecko.servedCached(e.at);
    return e.value === null ? { kind: "not_listed", at: e.at } : { kind: "ok", value: e.value };
  }
  return {
    kind: "error",
    error: err ?? {
      ok: false,
      error: "bad_response",
      message: "CoinGecko left this token out.",
      at: ctx.now(),
      status: null,
      retryAfterMs: null,
    },
  };
}
