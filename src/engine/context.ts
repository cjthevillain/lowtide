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
 *  - CoinGecko Demo (the free plan, from CoinGecko's docs, 4 Dec 2026; no Demo key was used): 100 calls a minute,
 *    every answer counted (4xx and 5xx too), 10,000 calls a month; simple token price, tokens/multi and pools/multi
 *    take 30 addresses each. See COINGECKO_PLANS below.
 */
import type { ExternalSource } from "@/contracts/client";
import { createHealthBoard, type HealthBoard } from "./health";
import { RateLimiter, realClock, type Clock, type LimiterOptions } from "./limiter";
import type { FetchLike, UpstreamDeps } from "./upstream";

export const PUBLIC_RPC_URL = "https://api.mainnet-beta.solana.com";
export const DEFAULT_JUPITER_BASE = "https://lite-api.jup.ag";
export const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";
export const COINGECKO_DEMO_BASE = "https://api.coingecko.com/api/v3";

/** The CoinGecko plan a key is for: a paid plan (Pro API) or the free Demo plan. */
export type CoinGeckoPlan = "pro" | "demo";

/**
 * What changes with the plan, from CoinGecko's docs (docs.coingecko.com, 4 Dec 2026): the root URL, the key's header,
 * how many addresses the multi-address endpoints take, and the call rate.
 *  - Pro: the numbers this app was built and measured with (unchanged; pools/multi stays at 30 here, under Pro's 50).
 *  - Demo: 30 addresses per call on all three; 100 calls a minute counting every answer, so the shared limiter lets 90
 *    start in any 60 s and queues the rest (a wallet check waits for its turn instead of meeting a 429).
 */
export const COINGECKO_PLANS = {
  pro: {
    base: COINGECKO_PRO_BASE,
    header: "x-cg-pro-api-key",
    batch: { tokenPrice: 100, tokensMulti: 50, poolsMulti: 30 },
    limiter: { maxConcurrent: 6, maxPerWindow: 80, windowMs: 10_000 },
  },
  demo: {
    base: COINGECKO_DEMO_BASE,
    header: "x-cg-demo-api-key",
    batch: { tokenPrice: 30, tokensMulti: 30, poolsMulti: 30 },
    limiter: { maxConcurrent: 6, maxPerWindow: 90, windowMs: 60_000 },
  },
} as const satisfies Record<
  CoinGeckoPlan,
  {
    base: string;
    header: string;
    batch: Record<"tokenPrice" | "tokensMulti" | "poolsMulti", number>;
    limiter: LimiterOptions;
  }
>;

export type EngineConfig = {
  rpcUrl: string;
  jupiterBase: string;
  /** Server-only. Never logged, never sent anywhere but the CoinGecko header. */
  coingeckoKey: string | null;
  /** Which plan the key is for (COINGECKO_PRO_API_KEY or COINGECKO_DEMO_API_KEY). Without a key it means nothing. */
  coingeckoPlan: CoinGeckoPlan;
  offline: boolean;
};

/**
 * The CoinGecko key and plan from the environment: the Pro key when it is set (the Demo key is then ignored), else the
 * Demo key, else none (every data answer is then a 503, as before).
 */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): EngineConfig {
  const trimmed = (v: string | undefined) => (v && v.trim() ? v.trim() : null);
  const pro = trimmed(env.COINGECKO_PRO_API_KEY);
  const demo = trimmed(env.COINGECKO_DEMO_API_KEY);
  return {
    rpcUrl: trimmed(env.SOLANA_RPC_URL) ?? PUBLIC_RPC_URL,
    jupiterBase: (trimmed(env.JUPITER_BASE_URL) ?? DEFAULT_JUPITER_BASE).replace(/\/+$/, ""),
    coingeckoKey: pro ?? demo,
    coingeckoPlan: pro || !demo ? "pro" : "demo",
    offline: env.LOWTIDE_OFFLINE === "1",
  };
}

/** The plan in use, for /api/health: "pro", "demo", or "none" without a key. Never the key or any part of it. */
export function coingeckoPlanOf(config: Pick<EngineConfig, "coingeckoKey" | "coingeckoPlan">): CoinGeckoPlan | "none" {
  return config.coingeckoKey ? config.coingeckoPlan : "none";
}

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
export const MEASURED_PER_10S: { jupiter: number; coingecko: number; rpc: Readonly<Record<string, number>> } = {
  jupiter: 100,
  /** About 500 calls a minute on the current CoinGecko plan (Pro). The Demo plan's 100 a minute is DEMO_PER_MINUTE. */
  coingecko: 83,
  rpc: {
    getTokenAccountsByOwner: 10,
    getMultipleAccounts: 50,
    getRecentPrioritizationFees: 20,
    getLatestBlockhash: 100,
    getFeeForMessage: 100,
    getBalance: 150,
    getEpochInfo: 150,
  },
};

/** An RPC method with no measured limit is given this many calls per 10 s. */
const UNMEASURED_RPC_PER_10S = 40;
/** A dedicated RPC endpoint has its own (unknown) limits: start this many times the public ones, steered by its 429s. */
const DEDICATED_RPC_FACTOR = 4;

/** The engine's own per-method RPC budget per 10 s on the public endpoint: 10% under the measured limit. */
const publicRpcMethodLimit = (method: string): number => {
  const measured = MEASURED_PER_10S.rpc[method];
  return measured === undefined ? UNMEASURED_RPC_PER_10S : Math.floor(measured * 0.9);
};

/** One RPC limiter per method, made on first use, with `perWindow(method)` starts in any 10 s. */
function perMethodLimiters(
  clock: Clock,
  maxConcurrent: number,
  perWindow: (method: string) => number,
): (method: string) => RateLimiter {
  const made = new Map<string, RateLimiter>();
  return (method) => {
    let l = made.get(method);
    if (!l) {
      l = new RateLimiter({ maxConcurrent, maxPerWindow: perWindow(method), windowMs: 10_000 }, clock);
      made.set(method, l);
    }
    return l;
  };
}

/**
 * Limiters a caller puts IN FRONT of the shared ones, so that caller never uses more than a share of a source: the
 * watcher runs every one of its calls through a Budget of WATCH_SHARE_PCT of the measured limits. Its calls still pass
 * the shared limiters too (the engine's total stays under its own budgets), at a priority below every visitor's.
 */
export type Budget = {
  name: string;
  priority: number;
  jupiter: RateLimiter;
  coingecko: RateLimiter;
  rpcMethod: (method: string) => RateLimiter;
};

/** CoinGecko's Demo plan: 100 calls a minute (docs.coingecko.com, Errors & Rate Limits). */
export const DEMO_PER_MINUTE = 100;

export function createBudget(
  name: string,
  sharePct: number,
  clock: Clock,
  opts: { publicRpc: boolean; priority?: number; coingeckoPlan?: CoinGeckoPlan },
): Budget {
  const share = (perWindow: number) => Math.max(1, Math.floor((perWindow * sharePct) / 100));
  const rpcFactor = opts.publicRpc ? 1 : DEDICATED_RPC_FACTOR;
  return {
    name,
    priority: opts.priority ?? -1,
    jupiter: new RateLimiter(
      { maxConcurrent: 2, maxPerWindow: share(MEASURED_PER_10S.jupiter), windowMs: 10_000 },
      clock,
    ),
    // The same share of the plan's own limit: per 10 s on Pro, per minute on Demo.
    coingecko: new RateLimiter(
      opts.coingeckoPlan === "demo"
        ? { maxConcurrent: 2, maxPerWindow: share(DEMO_PER_MINUTE), windowMs: 60_000 }
        : { maxConcurrent: 2, maxPerWindow: share(MEASURED_PER_10S.coingecko), windowMs: 10_000 },
      clock,
    ),
    // A dedicated endpoint starts above the public limits in the engine; the share follows the same base.
    rpcMethod: perMethodLimiters(clock, 2, (m) =>
      share((MEASURED_PER_10S.rpc[m] ?? UNMEASURED_RPC_PER_10S) * rpcFactor),
    ),
  };
}

export type EngineContext = UpstreamDeps & {
  config: EngineConfig;
  clock: Clock;
  limiters: Limiters;
  health: HealthBoard;
};

export type ContextOverrides = Partial<Pick<EngineContext, "fetch" | "now" | "sleep" | "random">> & {
  config?: Partial<EngineConfig>;
  clock?: Clock;
};

export function createContext(overrides: ContextOverrides = {}): EngineContext {
  const config = { ...configFromEnv(), ...overrides.config };
  // A key passed in without its plan is a Pro key, as it always was (the recording scripts and the tests pass one).
  if (overrides.config?.coingeckoKey !== undefined && overrides.config.coingeckoPlan === undefined)
    config.coingeckoPlan = "pro";
  // One time line for everything: deadlines are set from `now` and checked by the limiters' clock.
  const clock = overrides.clock ?? (overrides.now ? { now: overrides.now, setTimer: realClock.setTimer } : realClock);
  const now = overrides.now ?? clock.now;
  const publicRpc = config.rpcUrl === PUBLIC_RPC_URL;
  const rpcFactor = publicRpc ? 1 : DEDICATED_RPC_FACTOR;
  const rpcMethod = perMethodLimiters(clock, 6, (m) => publicRpcMethodLimit(m) * rpcFactor);
  return {
    config,
    clock,
    fetch: overrides.fetch ?? ((url, init) => fetch(url, init)),
    now,
    sleep: overrides.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    random: overrides.random ?? Math.random,
    offline: config.offline,
    health: createHealthBoard(now, config.offline, !!config.coingeckoKey),
    limiters: {
      jupiter: new RateLimiter({ maxConcurrent: 8, maxPerWindow: 90, windowMs: 10_000 }, clock),
      // One limiter for every CoinGecko call, at the plan's rate (see COINGECKO_PLANS).
      coingecko: new RateLimiter(COINGECKO_PLANS[config.coingeckoPlan].limiter, clock),
      rpcGlobal: new RateLimiter({ maxConcurrent: 12, maxPerWindow: publicRpc ? 200 : 400, windowMs: 10_000 }, clock),
      rpcMethod,
    },
  };
}

export type { ExternalSource, FetchLike };
