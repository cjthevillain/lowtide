/**
 * One way to call an outside source: rate limiter turn, timeout, JSON, a zod-checked answer, health bookkeeping and
 * 429 backoff. A call never throws: it returns `{ ok: true, value }` or `{ ok: false, error }` with a SourceErrorCode,
 * so a failure can never turn into a number (and never into "no buyers").
 *
 * 429 handling: honour Retry-After (seconds), or a rate-limit reset header when the source sends one; without either,
 * back off 1 s, 2 s, then 4 s plus jitter. At most 3 retries, and never past the caller's deadline. The limiter is
 * paused for everybody meanwhile, so one visitor's 429 slows the whole queue instead of multiplying the 429s.
 */
import type { ExternalSource, SourceErrorCode } from "@/contracts/client";
import type { SourceHealthTracker } from "./health";
import { LimiterTimeout, type RateLimiter } from "./limiter";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type CallOk<T> = { ok: true; value: T; at: number; ms: number };
export type CallErr = {
  ok: false;
  error: SourceErrorCode;
  message: string;
  at: number;
  status: number | null;
  retryAfterMs: number | null;
};
export type CallResult<T> = CallOk<T> | CallErr;

/** How a response maps to an answer. Return `ok: false` for answers that are failures (schema drift, error bodies). */
export type Accept<T> = (
  status: number,
  body: unknown,
) => { ok: true; value: T } | { ok: false; error: SourceErrorCode; message: string };

export type CallSpec<T> = {
  source: ExternalSource;
  url: string;
  init?: RequestInit;
  accept: Accept<T>;
  /** Limiters to pass, outermost first (for the RPC: the method's own limit, then the endpoint's). */
  limiters: RateLimiter[];
  priority?: number;
  /** Absolute time (ms) after which the call is not worth making any more. */
  deadline?: number;
  tag?: string;
  timeoutMs?: number;
  /** Read rate-limit headers on every response (Jupiter sends remaining and reset). */
  onHeaders?: (h: Headers, now: number) => void;
};

export type UpstreamDeps = {
  fetch: FetchLike;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  offline: boolean;
  health: Record<ExternalSource, SourceHealthTracker>;
};

const MAX_RETRIES = 3;
const OFFLINE_MESSAGE = "Live data is off on this server.";

/** Milliseconds to wait after a 429, from Retry-After or a reset header, else exponential backoff with jitter. */
export function retryDelayMs(h: Headers, attempt: number, now: number, random: () => number): number {
  const ra = h.get("retry-after");
  if (ra) {
    const secs = Number(ra);
    if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, 60_000);
    const date = Date.parse(ra);
    if (Number.isFinite(date)) return Math.min(Math.max(0, date - now), 60_000);
  }
  const reset = Number(h.get("x-ratelimit-reset"));
  if (Number.isFinite(reset) && reset > 1e9) return Math.min(Math.max(0, reset * 1000 - now) + 100, 60_000);
  return 1000 * 2 ** (attempt - 1) + Math.floor(random() * 250);
}

export async function callUpstream<T>(deps: UpstreamDeps, spec: CallSpec<T>): Promise<CallResult<T>> {
  const health = deps.health[spec.source];
  const fail = (
    error: SourceErrorCode,
    message: string,
    status: number | null = null,
    retryAfterMs: number | null = null,
  ): CallErr => ({ ok: false, error, message, at: deps.now(), status, retryAfterMs });
  if (deps.offline) return fail("network", OFFLINE_MESSAGE);
  const deadline = spec.deadline ?? Infinity;
  // One quick retry after a network failure or a 5xx, when there is time for it.
  const retryOnce = async (attempt: number, now: number) => {
    if (attempt !== 1 || now + 500 >= deadline) return false;
    await deps.sleep(300 + Math.floor(deps.random() * 200));
    return true;
  };

  for (let attempt = 1; ; attempt++) {
    const sent = await send(deps, spec, deadline);
    if (sent.kind === "limiter_timeout") return fail("timeout", "We waited too long for a turn with this source.");
    if (sent.kind === "failed") {
      health.record(false, sent.ms);
      if (await retryOnce(attempt, deps.now())) continue;
      return sent.timedOut
        ? fail("timeout", "The source did not answer in time.")
        : fail("network", "The source could not be reached.");
    }
    const { res } = sent;
    const now = deps.now();
    const ms = now - sent.started;
    spec.onHeaders?.(res.headers, now);
    const body = bodyOf(sent.text);
    if (res.status === 429 || isRpc429(body)) {
      health.record(false, ms, true);
      const wait = retryDelayMs(res.headers, attempt, now, deps.random);
      for (const lim of spec.limiters) lim.pause(now + wait);
      health.waitingFor(now + wait);
      if (attempt <= MAX_RETRIES && now + wait < deadline) {
        await deps.sleep(wait);
        continue;
      }
      return fail("rate_limited", "The source said too many requests.", 429, wait);
    }
    if (res.status >= 500) {
      health.record(false, ms);
      if (await retryOnce(attempt, now)) continue;
      return fail("http_error", `The source answered ${res.status}.`, res.status);
    }
    const answer = spec.accept(res.status, body);
    health.record(answer.ok, ms);
    if (!answer.ok) return fail(answer.error, answer.message, res.status);
    return { ok: true, value: answer.value, at: now, ms };
  }
}

type Sent =
  | { kind: "answered"; res: Response; text: string; started: number }
  | { kind: "limiter_timeout" }
  | { kind: "failed"; ms: number; timedOut: boolean };

/** One request through every limiter, outermost first, with its own timeout. */
async function send<T>(deps: UpstreamDeps, spec: CallSpec<T>, deadline: number): Promise<Sent> {
  let started = 0;
  try {
    const run = async () => {
      started = deps.now();
      const r = await deps.fetch(spec.url, { ...spec.init, signal: AbortSignal.timeout(spec.timeoutMs ?? 10_000) });
      const t = await r.text();
      return { r, t };
    };
    const through = spec.limiters.reduceRight<() => Promise<{ r: Response; t: string }>>(
      (inner, lim) => () => lim.schedule(inner, spec.priority ?? 0, deadline, spec.tag),
      run,
    );
    const out = await through();
    return { kind: "answered", res: out.r, text: out.t, started };
  } catch (e) {
    const ms = started ? deps.now() - started : 0;
    if (e instanceof LimiterTimeout) return { kind: "limiter_timeout" };
    const name = (e as Error)?.name;
    return { kind: "failed", ms, timedOut: name === "TimeoutError" || name === "AbortError" };
  }
}

/** The body as JSON when it parses, else the text itself (null when empty). */
function bodyOf(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

/** A JSON-RPC 429 can come back as an error object too. */
const isRpc429 = (body: unknown) =>
  !!body && typeof body === "object" && (body as { error?: { code?: number } }).error?.code === 429;
