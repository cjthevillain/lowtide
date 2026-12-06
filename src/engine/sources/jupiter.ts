/**
 * Jupiter sell quotes: GET {JUPITER_BASE_URL}/swap/v1/quote, ExactIn, keyless lite-api by default.
 *
 * Three different answers, kept apart:
 *  route     a route came back; outAmount is what the swap pays (pool fees, price impact and, for Token-2022
 *            tokens, the transfer fee already netted out; see docs/ARCHITECTURE.md)
 *  no_route  Jupiter answered and found nobody to trade with (NO_ROUTES_FOUND, TOKEN_NOT_TRADABLE): a real 0
 *  error     the call failed (429, timeout, 5xx, a malformed answer): we do not know
 *
 * Quotes are cached for 20 s per (input, output, raw amount), and identical requests share one call. All quotes go
 * through one process-wide queue ordered by priority (the row's on-screen value), so the biggest holdings come first.
 *
 * A caller with a Budget (the watcher) first passes its own share limiter, then the shared queue at the budget's lower
 * priority. It rides along on a visitor's identical call in flight, but a visitor never waits behind a budgeted call:
 * budgeted calls are in flight under their own key, and every answer fills the same cache.
 */
import { FRESHNESS_TTL_SEC, QUOTE_SLIPPAGE_BPS } from "@/contracts/rules";
import { parseRaw } from "../amounts";
import { TtlCache } from "../cache";
import type { Budget, EngineContext } from "../context";
import { callUpstream, type CallErr } from "../upstream";
import { JUP_NO_ROUTE_CODES, JupError, JupQuote } from "./schemas";

export type RouteLeg = {
  ammKey: string;
  label: string | null;
  inputMint: string;
  outputMint: string;
  inAmount: bigint;
  outAmount: bigint;
  percent: number | null;
};
export type QuoteResult =
  | {
      kind: "route";
      at: number;
      inMint: string;
      outMint: string;
      inAmount: bigint;
      outAmount: bigint;
      /** Jupiter's otherAmountThreshold: the least the swap would accept at the quote's slippage. */
      minOut: bigint | null;
      legs: RouteLeg[];
      priceImpactPct: number | null;
      slippageBps: number;
    }
  | { kind: "no_route"; at: number; inMint: string; inAmount: bigint; code: string }
  | { kind: "error"; at: number; error: CallErr["error"]; message: string; retryAfterMs: number | null };

/** Jupiter's TOKEN_NOT_TRADABLE is its own answer (it does not trade the token at all); its other no-route codes are not. */
export const noRouteReasonOf = (code: string): "no_route" | "not_tradable" =>
  code === "TOKEN_NOT_TRADABLE" ? "not_tradable" : "no_route";

const QUOTE_TTL = FRESHNESS_TTL_SEC.jupiter * 1000;
const STALE_FACTOR = 10;
/** Pause the queue when the window has this few calls left. */
const RESERVE = 3;

export class Jupiter {
  private readonly cache: TtlCache<QuoteResult>;

  constructor(private readonly ctx: EngineContext) {
    this.cache = new TtlCache(QUOTE_TTL, ctx.now, 20_000);
  }

  /** Bring every waiting quote tagged `tag` to the front (the token page asks for its own token first). */
  bump(tag: string, priority: number): void {
    this.ctx.limiters.jupiter.bump(tag, priority);
  }

  async quote(
    inMint: string,
    outMint: string,
    amount: bigint,
    opts: { priority?: number; deadline?: number; tag?: string; budget?: Budget | null } = {},
  ): Promise<QuoteResult> {
    const key = `${inMint}:${outMint}:${amount}`;
    const hit = this.cache.fresh(key);
    if (hit) return hit.value;
    const { ctx } = this;
    const lim = ctx.limiters.jupiter;
    const budget = opts.budget ?? null;
    if (budget) {
      const visitor = this.cache.running(key);
      if (visitor) return visitor;
    }
    const result = await this.cache.coalesce(budget ? `${budget.name}:${key}` : key, async () => {
      const url = `${ctx.config.jupiterBase}/swap/v1/quote?inputMint=${inMint}&outputMint=${outMint}&amount=${amount}&slippageBps=${QUOTE_SLIPPAGE_BPS}`;
      const r = await callUpstream(ctx, {
        source: "jupiter",
        url,
        init: { headers: { accept: "application/json" } },
        limiters: budget ? [budget.jupiter, lim] : [lim],
        priority: budget ? budget.priority : opts.priority,
        deadline: opts.deadline,
        tag: budget ? `${budget.name}:${opts.tag ?? ""}` : opts.tag,
        timeoutMs: 8_000,
        onHeaders: (h, now) => {
          const remaining = Number(h.get("x-ratelimit-remaining"));
          const reset = Number(h.get("x-ratelimit-reset"));
          if (Number.isFinite(remaining) && remaining <= RESERVE && Number.isFinite(reset) && reset > 1e9) {
            const until = reset * 1000 + 100;
            if (until > now) {
              lim.pause(until);
              ctx.health.jupiter.waitingFor(until);
            }
          }
        },
        accept: (status, body) => {
          if (status === 200) {
            const p = JupQuote.safeParse(body);
            if (!p.success)
              return { ok: false, error: "bad_response", message: "Jupiter sent a quote in an unexpected shape." };
            const q = p.data;
            if (q.inputMint !== inMint || q.outputMint !== outMint || q.inAmount !== amount.toString()) {
              return {
                ok: false,
                error: "bad_response",
                message: "Jupiter quoted something other than what we asked.",
              };
            }
            return {
              ok: true,
              value: {
                kind: "route",
                at: 0,
                inMint,
                outMint,
                inAmount: amount,
                outAmount: parseRaw(q.outAmount),
                minOut: q.otherAmountThreshold !== undefined ? parseRaw(q.otherAmountThreshold) : null,
                legs: q.routePlan.map((l) => ({
                  ammKey: l.swapInfo.ammKey,
                  label: l.swapInfo.label ?? null,
                  inputMint: l.swapInfo.inputMint,
                  outputMint: l.swapInfo.outputMint,
                  inAmount: parseRaw(l.swapInfo.inAmount),
                  outAmount: parseRaw(l.swapInfo.outAmount),
                  percent: typeof l.percent === "number" && l.percent > 0 && l.percent <= 100 ? l.percent : null,
                })),
                priceImpactPct: q.priceImpactPct,
                slippageBps: q.slippageBps,
              } as QuoteResult,
            };
          }
          const e = JupError.safeParse(body);
          if (status === 400 && e.success && e.data.errorCode && JUP_NO_ROUTE_CODES.has(e.data.errorCode)) {
            return {
              ok: true,
              value: { kind: "no_route", at: 0, inMint, inAmount: amount, code: e.data.errorCode } as QuoteResult,
            };
          }
          return {
            ok: false,
            error: "http_error",
            message: `Jupiter answered ${status}${e.success && e.data.errorCode ? ` (${e.data.errorCode})` : ""}.`,
          };
        },
      });
      if (r.ok) {
        const v = { ...r.value, at: r.at } as QuoteResult;
        this.cache.set(key, v, r.at);
        return v;
      }
      // A rate-limited quote may fall back to the last one we read for the same amount (marked as cached).
      const old = r.error === "rate_limited" ? this.cache.lastGood(key, QUOTE_TTL * STALE_FACTOR) : null;
      if (old) {
        ctx.health.jupiter.servedCached(old.at);
        return old.value;
      }
      return {
        kind: "error",
        at: r.at,
        error: r.error,
        message: r.message,
        retryAfterMs: r.retryAfterMs,
      } as QuoteResult;
    });
    return result;
  }
}
