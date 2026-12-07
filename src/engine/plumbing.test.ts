import { describe, expect, it } from "vitest";
import { SourceHealth } from "@/contracts";
import { createBudget, createContext, MEASURED_PER_10S, PUBLIC_RPC_URL } from "./context";
import { createHealthBoard, SourceHealthTracker } from "./health";
import { LimiterTimeout, RateLimiter, type Clock } from "./limiter";
import { callUpstream, retryDelayMs, type FetchLike, type UpstreamDeps } from "./upstream";

/** A clock that only moves when told to, firing timers on the way. */
function manualClock(start = 1_000_000) {
  let t = start;
  const timers: { at: number; fn: () => void }[] = [];
  const clock: Clock = { now: () => t, setTimer: (fn, ms) => void timers.push({ at: t + Math.max(0, ms), fn }) };
  const advance = async (ms: number) => {
    const end = t + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > end) break;
      timers.shift();
      t = next.at;
      next.fn();
      await Promise.resolve();
    }
    t = end;
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  return { clock, advance, now: () => t };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("RPC method limits", () => {
  const perWindow = (rpcUrl: string, method: string) =>
    createContext({ config: { rpcUrl } }).limiters.rpcMethod(method).opts.maxPerWindow;

  it("sit 10% under each measured public limit, 4x on a dedicated endpoint, and the watcher's share follows them", () => {
    for (const [method, measured] of Object.entries(MEASURED_PER_10S.rpc)) {
      expect(perWindow(PUBLIC_RPC_URL, method)).toBe(Math.floor(measured * 0.9));
      expect(perWindow("https://rpc.test", method)).toBe(Math.floor(measured * 0.9) * 4);
    }
    expect(perWindow(PUBLIC_RPC_URL, "getTokenAccountsByOwner")).toBe(9);
    expect(perWindow(PUBLIC_RPC_URL, "getSomethingNew")).toBe(40);
    const clock = createContext().clock;
    const watch = createBudget("watch", 15, clock, { publicRpc: true });
    expect(watch.rpcMethod("getMultipleAccounts").opts.maxPerWindow).toBe(7);
    expect(watch.rpcMethod("getMultipleAccounts")).toBe(watch.rpcMethod("getMultipleAccounts"));
  });
});

describe("RateLimiter", () => {
  it("a task that throws at once fails on its own and frees its place for the next", async () => {
    const lim = new RateLimiter({ maxConcurrent: 1, maxPerWindow: 10, windowMs: 1000 }, manualClock().clock);
    const broken = lim.schedule((): Promise<number> => {
      throw new Error("broken task");
    });
    await expect(broken).rejects.toThrow("broken task");
    await expect(lim.schedule(async () => 2)).resolves.toBe(2);
  });

  it("keeps to the window and the concurrency, biggest priority first", async () => {
    const m = manualClock();
    const lim = new RateLimiter({ maxConcurrent: 2, maxPerWindow: 3, windowMs: 10_000 }, m.clock);
    const order: string[] = [];
    const releases: (() => void)[] = [];
    const job = (name: string) => () =>
      new Promise<string>((resolve) => {
        order.push(name);
        releases.push(() => resolve(name));
      });
    const ps = [
      lim.schedule(job("low"), 1),
      lim.schedule(job("a"), 5),
      lim.schedule(job("b"), 5),
      lim.schedule(job("top"), 9),
    ];
    await flush();
    // Two run at once. The first two arrived to an idle limiter, so they started straight away.
    expect(order).toEqual(["low", "a"]);
    releases.shift()!();
    releases.shift()!();
    await flush();
    // Third start in the window: the highest waiting priority goes first.
    expect(order).toEqual(["low", "a", "top"]);
    releases.shift()!();
    await flush();
    expect(order).toHaveLength(3); // window full (3 per 10 s)
    await m.advance(10_001);
    expect(order).toEqual(["low", "a", "top", "b"]);
    releases.shift()!();
    await Promise.all(ps);
  });

  it("drops a waiting task at its deadline and honours a pause", async () => {
    const m = manualClock();
    const lim = new RateLimiter({ maxConcurrent: 1, maxPerWindow: 100, windowMs: 1000 }, m.clock);
    let release!: () => void;
    const first = lim.schedule(() => new Promise<void>((r) => (release = r)));
    const late = lim.schedule(async () => "never", 0, m.now() + 500);
    await m.advance(600);
    await expect(late).rejects.toBeInstanceOf(LimiterTimeout);
    release();
    await first;
    lim.pause(m.now() + 2000);
    let ran = false;
    const after = lim.schedule(async () => {
      ran = true;
    });
    await m.advance(1000);
    expect(ran).toBe(false);
    await m.advance(1001);
    await after;
    expect(ran).toBe(true);
  });

  it("bump moves a tagged task to the front", async () => {
    const m = manualClock();
    const lim = new RateLimiter({ maxConcurrent: 1, maxPerWindow: 100, windowMs: 1000 }, m.clock);
    const order: string[] = [];
    let release!: () => void;
    const blocker = lim.schedule(() => new Promise<void>((r) => (release = r)));
    const a = lim.schedule(async () => void order.push("wallet row"), 10, Infinity, "X");
    const b = lim.schedule(async () => void order.push("token page"), 1, Infinity, "Y");
    lim.bump("Y", 1e15);
    await flush(); // the blocker has started
    release();
    await Promise.all([blocker, a, b]);
    expect(order).toEqual(["token page", "wallet row"]);
  });
});

function deps(fetch: FetchLike, over: Partial<UpstreamDeps> = {}): UpstreamDeps & { slept: number[] } {
  let t = 5_000_000;
  const slept: number[] = [];
  return {
    fetch,
    now: () => t,
    sleep: async (ms) => {
      slept.push(ms);
      t += ms;
    },
    random: () => 0,
    offline: false,
    health: createHealthBoard(() => t, false),
    slept,
    ...over,
  };
}
const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
const accept = (status: number, body: unknown) =>
  status === 200 && body && typeof body === "object" && "n" in body
    ? ({ ok: true, value: (body as { n: number }).n } as const)
    : ({ ok: false, error: "bad_response", message: "unexpected shape" } as const);

describe("callUpstream", () => {
  it("backs off on 429 using Retry-After, then succeeds", async () => {
    const answers = [json(429, {}, { "retry-after": "2" }), json(200, { n: 1 })];
    const d = deps(async () => answers.shift()!);
    const r = await callUpstream(d, { source: "jupiter", url: "https://x", accept, limiters: [] });
    expect(r).toMatchObject({ ok: true, value: 1 });
    expect(d.slept).toEqual([2000]);
  });

  it("without Retry-After: 1 s, 2 s, 4 s, then gives up as rate_limited (never a value)", async () => {
    const d = deps(async () => json(429, {}));
    const r = await callUpstream(d, { source: "coingecko", url: "https://x", accept, limiters: [] });
    expect(r).toMatchObject({ ok: false, error: "rate_limited", status: 429 });
    expect(d.slept).toEqual([1000, 2000, 4000]);
    const h = d.health.coingecko.snapshot();
    expect(h.rateLimited).toBe(true);
    expect(h.status).toBe("down");
    expect(SourceHealth.safeParse(h).success).toBe(true);
  });

  it("treats a JSON-RPC 429 error body as a rate limit, and stops at the deadline", async () => {
    const d = deps(async () => json(200, { jsonrpc: "2.0", error: { code: 429, message: "Too many requests" } }));
    const r = await callUpstream(d, {
      source: "solana_rpc",
      url: "https://x",
      accept,
      limiters: [],
      deadline: 5_000_000 + 1500,
    });
    expect(r).toMatchObject({ ok: false, error: "rate_limited" });
    expect(d.slept).toEqual([1000]);
  });

  it("retries a 5xx once; schema drift is a source error, not a number", async () => {
    const answers = [json(502, {}), json(200, { n: 3 })];
    const d = deps(async () => answers.shift()!);
    expect(await callUpstream(d, { source: "jupiter", url: "https://x", accept, limiters: [] })).toMatchObject({
      ok: true,
      value: 3,
    });
    const drift = deps(async () => json(200, { price: "one" }));
    expect(await callUpstream(drift, { source: "coingecko", url: "https://x", accept, limiters: [] })).toMatchObject({
      ok: false,
      error: "bad_response",
    });
    expect(drift.health.coingecko.snapshot().status).toBe("down");
  });

  it("network errors and offline mode never reach a value", async () => {
    const d = deps(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await callUpstream(d, { source: "jupiter", url: "https://x", accept, limiters: [] })).toMatchObject({
      ok: false,
      error: "network",
    });
    let called = false;
    const off = deps(
      async () => {
        called = true;
        return json(200, { n: 1 });
      },
      { offline: true },
    );
    expect(await callUpstream(off, { source: "jupiter", url: "https://x", accept, limiters: [] })).toMatchObject({
      ok: false,
      error: "network",
    });
    expect(called).toBe(false);
  });

  it("reads reset headers when there is no Retry-After", () => {
    const h = new Headers({ "x-ratelimit-reset": "1764000010" });
    expect(retryDelayMs(h, 1, 1_764_000_000_000, () => 0)).toBe(10_100);
    expect(retryDelayMs(new Headers({ "retry-after": "3" }), 1, 0, () => 0)).toBe(3000);
    expect(retryDelayMs(new Headers(), 3, 0, () => 0)).toBe(4000);
  });
});

describe("source health", () => {
  it("unknown before any call, ok after quick answers, degraded with some failures, slow when serving cached values", () => {
    let t = 0;
    const h = new SourceHealthTracker("jupiter", () => t);
    expect(h.snapshot()).toMatchObject({ status: "unknown", message: "Not checked yet." });
    h.record(true, 100);
    expect(h.snapshot()).toMatchObject({ status: "ok", message: null });
    h.record(false, 100, true);
    expect(h.snapshot()).toMatchObject({ status: "degraded", rateLimited: true });
    t += 200_000; // the window passes
    h.record(true, 50);
    h.servedCached(t - 30_000);
    const s = h.snapshot();
    expect(s.status).toBe("slow");
    expect(s.showingCachedFrom).toBe(new Date(t - 30_000).toISOString());
    for (const x of [s, new SourceHealthTracker("coingecko", () => t, true).snapshot()])
      expect(SourceHealth.safeParse(x).success).toBe(true);
    expect(new SourceHealthTracker("coingecko", () => t, true).snapshot().message).toBe(
      "Live data is off on this server.",
    );
  });
});
