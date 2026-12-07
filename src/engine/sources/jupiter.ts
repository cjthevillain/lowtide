/**
 * Jupiter sell quotes: GET {JUPITER_BASE_URL}/swap/v1/quote, ExactIn, keyless lite-api by default.
 *
 * Three different answers, kept apart:
 *  route     a route came back; outAmount is what the swap pays (pool fees, price impact and, for Token-2022
 *            tokens, the transfer fee already netted out; see docs/ARCHITECTURE.md)
 *  no_route  Jupiter answered and found nobody to trade with (NO_ROUTES_FOUND, TOKEN_NOT_TRADABLE): a real 0
 *  error     the call failed (429, timeout, 5xx, a malformed answer): we do not know
 *
 * Quotes are reused for 10 s per (input, output, raw amount) (QUOTE_CACHE_SEC, inside the 40 s refresh target), and
 * identical requests share one call. All quotes go through one process-wide queue ordered by priority (the row's
 * on-screen value), so the biggest holdings come first.
 *
 * A caller with a Budget (the watcher) first passes its own share limiter, then the shared queue at the budget's lower
 * priority. It rides along on a visitor's identical call in flight, but a visitor never waits behind a budgeted call:
 * budgeted calls are in flight under their own key, and every answer fills the same cache.
 */
import { FRESHNESS_TTL_SEC, QUOTE_CACHE_SEC, QUOTE_SLIPPAGE_BPS } from "@/contracts/rules";
import { parseRaw } from "../amounts";
import { TtlCache } from "../cache";
import type { Budget, EngineContext } from "../context";
import { callUpstream, type Accept, type CallErr } from "../upstream";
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
/** A route came back: what the sale pays. */
export type RouteQuote = {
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
};
/** Jupiter answered and found nobody to trade with. */
export type NoRouteQuote = { kind: "no_route"; at: number; inMint: string; inAmount: bigint; code: string };
/** The call failed: we do not know. */
export type QuoteFailed = {
  kind: "error";
  at: number;
  error: CallErr["error"];
  message: string;
  retryAfterMs: number | null;
};
export type QuoteResult = RouteQuote | NoRouteQuote | QuoteFailed;
/** Jupiter's answer as read from the body; the call stamps its time. */
type QuoteAnswer = Omit<RouteQuote, "at"> | Omit<NoRouteQuote, "at">;
/** What a quote asks for: sell `amount` raw units of `inMint` for `outMint`. */
type Asked = { inMint: string; outMint: string; amount: bigint };
export type QuoteOptions = { priority?: number; deadline?: number; tag?: string; budget?: Budget | null };

/** Jupiter's TOKEN_NOT_TRADABLE is its own answer (it does not trade the token at all); its other no-route codes are not. */
export const noRouteReasonOf = (code: string): "no_route" | "not_tradable" =>
  code === "TOKEN_NOT_TRADABLE" ? "not_tradable" : "no_route";

/** Quotes are reused for what is left of their refresh target once a snapshot has been shown (see QUOTE_CACHE_SEC)... */
const QUOTE_TTL = QUOTE_CACHE_SEC * 1000;
/** ...but a rate-limited call still falls back on a quote up to STALE_FACTOR x the target old, not x the shorter reuse. */
const QUOTE_TARGET = FRESHNESS_TTL_SEC.jupiter * 1000;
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

  async quote(inMint: string, outMint: string, amount: bigint, opts: QuoteOptions = {}): Promise<QuoteResult> {
    const key = `${inMint}:${outMint}:${amount}`;
    const hit = this.cache.fresh(key);
    if (hit) return hit.value;
    const budget = opts.budget ?? null;
    if (budget) {
      const visitor = this.cache.running(key);
      if (visitor) return visitor;
    }
    return this.cache.coalesce(budget ? `${budget.name}:${key}` : key, () =>
      this.ask(key, { inMint, outMint, amount }, opts),
    );
  }

  /** One call for a quote; a rate-limited one may fall back to the last quote for the same amount. */
  private async ask(key: string, asked: Asked, opts: QuoteOptions): Promise<QuoteResult> {
    const { ctx } = this;
    const lim = ctx.limiters.jupiter;
    const budget = opts.budget ?? null;
    const { inMint, outMint, amount } = asked;
    const r = await callUpstream<QuoteAnswer>(ctx, {
      source: "jupiter",
      url: `${ctx.config.jupiterBase}/swap/v1/quote?inputMint=${inMint}&outputMint=${outMint}&amount=${amount}&slippageBps=${QUOTE_SLIPPAGE_BPS}`,
      init: { headers: { accept: "application/json" } },
      limiters: budget ? [budget.jupiter, lim] : [lim],
      priority: budget ? budget.priority : opts.priority,
      deadline: opts.deadline,
      tag: budget ? `${budget.name}:${opts.tag ?? ""}` : opts.tag,
      timeoutMs: 8_000,
      onHeaders: (h, now) => this.pauseNearLimit(h, now),
      accept: (status, body) => answerOf(asked, status, body),
    });
    if (r.ok) {
      const v: QuoteResult = { ...r.value, at: r.at };
      this.cache.set(key, v, r.at);
      return v;
    }
    // A rate-limited quote may fall back to the last one we read for the same amount (marked as cached).
    const old = r.error === "rate_limited" ? this.cache.lastGood(key, QUOTE_TARGET * STALE_FACTOR) : null;
    if (old) {
      ctx.health.jupiter.servedCached(old.at);
      return old.value;
    }
    return { kind: "error", at: r.at, error: r.error, message: r.message, retryAfterMs: r.retryAfterMs };
  }

  /** Pause the queue until Jupiter's window resets when it has RESERVE calls or fewer left. */
  private pauseNearLimit(h: Headers, now: number): void {
    const remaining = Number(h.get("x-ratelimit-remaining"));
    const reset = Number(h.get("x-ratelimit-reset"));
    if (!(Number.isFinite(remaining) && remaining <= RESERVE && Number.isFinite(reset) && reset > 1e9)) return;
    const until = reset * 1000 + 100;
    if (until > now) {
      this.ctx.limiters.jupiter.pause(until);
      this.ctx.health.jupiter.waitingFor(until);
    }
  }
}

/** What Jupiter's answer means: a route for exactly what was asked, no route (its no-route codes), or a failure. */
function answerOf(asked: Asked, status: number, body: unknown): ReturnType<Accept<QuoteAnswer>> {
  const { inMint, amount } = asked;
  if (status === 200) {
    const p = JupQuote.safeParse(body);
    if (!p.success)
      return { ok: false, error: "bad_response", message: "Jupiter sent a quote in an unexpected shape." };
    return routeOf(asked, p.data);
  }
  const e = JupError.safeParse(body);
  if (status === 400 && e.success && e.data.errorCode && JUP_NO_ROUTE_CODES.has(e.data.errorCode))
    return { ok: true, value: { kind: "no_route", inMint, inAmount: amount, code: e.data.errorCode } };
  return {
    ok: false,
    error: "http_error",
    message: `Jupiter answered ${status}${e.success && e.data.errorCode ? ` (${e.data.errorCode})` : ""}.`,
  };
}

function routeOf(asked: Asked, q: JupQuote): ReturnType<Accept<QuoteAnswer>> {
  const { inMint, outMint, amount } = asked;
  if (q.inputMint !== inMint || q.outputMint !== outMint || q.inAmount !== amount.toString())
    return { ok: false, error: "bad_response", message: "Jupiter quoted something other than what we asked." };
  return {
    ok: true,
    value: {
      kind: "route",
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
    },
  };
}
