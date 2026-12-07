import "@tanstack/react-start/server-only";
import pkg from "../../package.json";
import { Health, type SourceHealth } from "@/contracts";
import { getEngine } from "@/engine/engine";
import { json } from "./http";
import { API_LIMITS, clientIp, IpRateLimiter } from "./rate-limit";

/** Commit SHA from the usual build/deploy env vars, or null when unknown. */
function commit(): string | null {
  const c = process.env.SOURCE_COMMIT || process.env.GIT_COMMIT || process.env.COMMIT_SHA || "";
  return c.trim() ? c.trim() : null;
}

/** Live health per source, from the calls the engine made recently ("unknown" until the first call). */
export function currentSourceHealth(): SourceHealth[] {
  return getEngine().health();
}

const probes = new IpRateLimiter(API_LIMITS.work);

/**
 * GET /api/health: 200 while the process runs (container healthcheck). No keys, no paths, no upstream calls. It says
 * which CoinGecko plan is in use ("pro", "demo" or "none") and whether the key is missing, rejected or ok, never the
 * key or any part of it.
 * GET /api/health?probe=1 first makes one light call to each source (cached, and limited per IP).
 */
export async function healthResponse(request?: Request): Promise<Response> {
  let sources = currentSourceHealth();
  if (request && new URL(request.url).searchParams.get("probe") === "1" && probes.take(clientIp(request)) === 0) {
    sources = await getEngine().probe();
  }
  const body = Health.parse({
    ok: true,
    name: "lowtide",
    version: pkg.version,
    commit: commit(),
    uptimeSec: Math.round(process.uptime()),
    coingeckoPlan: getEngine().coingeckoPlan(),
    coingeckoKey: getEngine().coingeckoKey(),
    sources,
  });
  return json(body);
}
