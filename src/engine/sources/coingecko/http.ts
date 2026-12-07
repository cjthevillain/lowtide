/**
 * One CoinGecko request. Every endpoint goes through here so the key is set in exactly one place (the plan's key
 * header, never a URL), every call passes the same limiters, and every answer is checked against its zod schema
 * before anything reads it.
 */
import type { z } from "zod";
import { COINGECKO_PLANS, type Budget, type EngineContext } from "../../context";
import { callUpstream, type CallResult } from "../../upstream";

export type CgGetOptions = { deadline?: number; notFoundOk?: boolean; timeoutMs?: number; budget?: Budget | null };

/** The key's plan: root URL, key header, addresses per call (the limiter in ctx.limiters follows it too). */
export function planOf(ctx: EngineContext) {
  return COINGECKO_PLANS[ctx.config.coingeckoPlan];
}

/** GET `path` on the plan's API; a 404 is null when `notFoundOk`, any other non-200 or odd shape is a failure. */
export function cgGet<S extends z.ZodType>(
  ctx: EngineContext,
  path: string,
  schema: S,
  opts: CgGetOptions = {},
): Promise<CallResult<z.infer<S> | null>> {
  const plan = planOf(ctx);
  if (!ctx.config.coingeckoKey && !ctx.offline) {
    ctx.health.coingecko.record(false, 0);
    return Promise.resolve({
      ok: false,
      error: "http_error",
      message: "No CoinGecko key is set on this server.",
      at: ctx.now(),
      status: null,
      retryAfterMs: null,
    });
  }
  return callUpstream(ctx, {
    source: "coingecko",
    url: plan.base + path,
    init: { headers: { accept: "application/json", [plan.header]: ctx.config.coingeckoKey ?? "" } },
    // A budget (the watcher's share) goes first, then the shared limit, at the budget's lower priority.
    limiters: opts.budget ? [opts.budget.coingecko, ctx.limiters.coingecko] : [ctx.limiters.coingecko],
    priority: opts.budget?.priority,
    deadline: opts.deadline,
    timeoutMs: opts.timeoutMs ?? 12_000,
    accept: (status, body) => {
      ctx.health.coingecko.keyAnswered(status, body);
      if (status === 404 && opts.notFoundOk) return { ok: true, value: null };
      if (status !== 200) return { ok: false, error: "http_error", message: `CoinGecko answered ${status}.` };
      const p = schema.safeParse(body);
      return p.success
        ? { ok: true, value: p.data }
        : { ok: false, error: "bad_response", message: "CoinGecko sent an answer in an unexpected shape." };
    },
  });
}
