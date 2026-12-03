/**
 * Everything the engine needs from the outside world, in one object so tests can swap any part: the fetch transport,
 * the clock, sleep, randomness, the config, and the process-wide limiters and health trackers.
 *
 * Measured limits (2 Dec 2026, from response headers and a careful ramp; see docs/ARCHITECTURE.md):
 *  - Jupiter lite-api: 100 quotes per 10 s window per IP (x-ratelimit-remaining / x-ratelimit-reset), about 15 ms
 *    per quote. We use 90 per 10 s, 8 at a time, and pause when the header says the window is nearly spent.
 *  - Public Solana RPC: per-method limits per 10 s (sliding): getTokenAccountsByOwner 10, getMultipleAccounts 50,
 *    getRecentPrioritizationFees 20, getLatestBlockhash 100, getBalance and getEpochInfo 150; 429s carry
 *    Retry-After: 10. getTokenLargestAccounts is refused (limit 0), so the engine never calls it.
 *  - CoinGecko Pro (Analyst plan): about 500 calls a minute; tokens/multi takes 50 addresses, simple token price 100.
 */
import type { ExternalSource } from '@/contracts/client';
import { createHealthBoard, type HealthBoard } from './health';
import { RateLimiter, realClock, type Clock } from './limiter';
import type { FetchLike, UpstreamDeps } from './upstream';

export const PUBLIC_RPC_URL = 'https://api.mainnet-beta.solana.com';
export const DEFAULT_JUPITER_BASE = 'https://lite-api.jup.ag';
export const COINGECKO_BASE = 'https://pro-api.coingecko.com/api/v3';

export type EngineConfig = {
  rpcUrl: string;
  jupiterBase: string;
  /** Server-only. Never logged, never sent anywhere but the CoinGecko header. */
  coingeckoKey: string | null;
  offline: boolean;
};

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): EngineConfig {
  const trimmed = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
  return {
    rpcUrl: trimmed(env.SOLANA_RPC_URL) ?? PUBLIC_RPC_URL,
    jupiterBase: (trimmed(env.JUPITER_BASE_URL) ?? DEFAULT_JUPITER_BASE).replace(/\/+$/, ''),
    coingeckoKey: trimmed(env.COINGECKO_PRO_API_KEY),
    offline: env.LOWTIDE_OFFLINE === '1',
  };
}

/** Per-method RPC budgets per 10 s on the public endpoint, with a margin under the measured limit. */
const PUBLIC_RPC_METHOD_LIMITS: Record<string, number> = {
  getTokenAccountsByOwner: 9,
  getMultipleAccounts: 45,
  getRecentPrioritizationFees: 18,
  getLatestBlockhash: 90,
  getFeeForMessage: 90,
  getBalance: 130,
  getEpochInfo: 130,
};

export type Limiters = {
  jupiter: RateLimiter;
  coingecko: RateLimiter;
  rpcGlobal: RateLimiter;
  rpcMethod: (method: string) => RateLimiter;
};

/**
 * The measured free limits per 10 s (2 Dec 2026, see the header above and docs/ARCHITECTURE.md). The engine's own
 * budgets sit under these; a Budget (below) is a share of them.
 */
export const MEASURED_PER_10S = {
  jupiter: 100,
  /** About 500 calls a minute on the current CoinGecko plan. */
  coingecko: 83,
  rpc: { getTokenAccountsByOwner: 10, getMultipleAccounts: 50, getRecentPrioritizationFees: 20, getLatestBlockhash: 100, getFeeForMessage: 100, getBalance: 150, getEpochInfo: 150 } as Record<string, number>,
} as const;

/**
 * Limiters a caller puts IN FRONT of the shared ones, so that caller never uses more than a share of a source: the
 * watcher runs every one of its calls through a Budget of WATCH_SHARE_PCT of the measured limits. Its calls still pass
 * the shared limiters too (the engine's total stays under its own budgets), at a priority below every visitor's.
 */
export type Budget = { name: string; priority: number; jupiter: RateLimiter; coingecko: RateLimiter; rpcMethod: (method: string) => RateLimiter };

export function createBudget(name: string, sharePct: number, clock: Clock, opts: { publicRpc: boolean; priority?: number }): Budget {
  const share = (perWindow: number) => Math.max(1, Math.floor((perWindow * sharePct) / 100));
  const methods = new Map<string, RateLimiter>();
  return {
    name,
    priority: opts.priority ?? -1,
    jupiter: new RateLimiter({ maxConcurrent: 2, maxPerWindow: share(MEASURED_PER_10S.jupiter), windowMs: 10_000 }, clock),
    coingecko: new RateLimiter({ maxConcurrent: 2, maxPerWindow: share(MEASURED_PER_10S.coingecko), windowMs: 10_000 }, clock),
    rpcMethod: (m) => {
      let l = methods.get(m);
      if (!l) {
        // A dedicated endpoint starts at 4x the public limits in the engine; the share follows the same base.
        const base = (MEASURED_PER_10S.rpc[m] ?? 40) * (opts.publicRpc ? 1 : 4);
        l = new RateLimiter({ maxConcurrent: 2, maxPerWindow: share(base), windowMs: 10_000 }, clock);
        methods.set(m, l);
      }
      return l;
    },
  };
}

export type EngineContext = UpstreamDeps & {
  config: EngineConfig;
  clock: Clock;
  limiters: Limiters;
  health: HealthBoard;
};

export type ContextOverrides = Partial<Pick<EngineContext, 'fetch' | 'now' | 'sleep' | 'random'>> & { config?: Partial<EngineConfig>; clock?: Clock };

export function createContext(overrides: ContextOverrides = {}): EngineContext {
  const config = { ...configFromEnv(), ...overrides.config };
  // One time line for everything: deadlines are set from `now` and checked by the limiters' clock.
  const clock = overrides.clock ?? (overrides.now ? { now: overrides.now, setTimer: realClock.setTimer } : realClock);
  const now = overrides.now ?? clock.now;
  const publicRpc = config.rpcUrl === PUBLIC_RPC_URL;
  const methods = new Map<string, RateLimiter>();
  const rpcMethod = (m: string) => {
    let l = methods.get(m);
    if (!l) {
      // A dedicated endpoint has its own (unknown) limits: start 4x higher and let its 429s steer us.
      const base = PUBLIC_RPC_METHOD_LIMITS[m] ?? 40;
      l = new RateLimiter({ maxConcurrent: 6, maxPerWindow: publicRpc ? base : base * 4, windowMs: 10_000 }, clock);
      methods.set(m, l);
    }
    return l;
  };
  return {
    config,
    clock,
    fetch: overrides.fetch ?? ((url, init) => fetch(url, init)),
    now,
    sleep: overrides.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    random: overrides.random ?? Math.random,
    offline: config.offline,
    health: createHealthBoard(now, config.offline),
    limiters: {
      jupiter: new RateLimiter({ maxConcurrent: 8, maxPerWindow: 90, windowMs: 10_000 }, clock),
      coingecko: new RateLimiter({ maxConcurrent: 6, maxPerWindow: 80, windowMs: 10_000 }, clock),
      rpcGlobal: new RateLimiter({ maxConcurrent: 12, maxPerWindow: publicRpc ? 200 : 400, windowMs: 10_000 }, clock),
      rpcMethod,
    },
  };
}

export type { ExternalSource, FetchLike };
