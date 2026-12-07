import { describe, expect, it } from "vitest";
import { TtlCache } from "./cache";

type Down = { ok: false; why: string };

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

describe("TtlCache", () => {
  it("serves fresh values, keeps the last good one, and shares one call per key", async () => {
    let now = 0;
    const c = new TtlCache<number>(1000, () => now, 2);
    c.set("a", 1);
    expect(c.fresh("a")?.value).toBe(1);
    now = 1500;
    expect(c.fresh("a")).toBeNull();
    expect(c.lastGood("a", 10_000)?.value).toBe(1);
    let calls = 0;
    const load = async () => {
      calls++;
      await flush();
      return 7;
    };
    const [x, y] = await Promise.all([c.coalesce("k", load), c.coalesce("k", load)]);
    expect([x, y, calls]).toEqual([7, 7, 1]);
    c.set("b", 2);
    c.set("c", 3);
    expect(c.size).toBe(2); // bounded: the oldest went
    expect(c.lastGood("a", 1e9)).toBeNull();
  });
});

describe("cachedCall", () => {
  const setup = () => {
    let t = 1_000;
    const cache = new TtlCache<string, Down>(100, () => t);
    let loads = 0;
    let answer: { ok: true; value: string; at?: number } | Down = { ok: true, value: "a" };
    const load = async () => {
      loads++;
      return answer;
    };
    return {
      cache,
      load,
      loads: () => loads,
      answer: (a: typeof answer) => (answer = a),
      at: (ms: number) => (t = ms),
    };
  };

  it("serves a fresh value without a call, and callers that arrive together share one call", async () => {
    const s = setup();
    const [a, b] = await Promise.all([s.cache.cachedCall("k", s.load), s.cache.cachedCall("k", s.load)]);
    expect(a).toEqual({ ok: true, value: "a", at: 1_000, ms: 0 });
    expect(b).toEqual(a);
    expect(await s.cache.cachedCall("k", s.load)).toEqual(a);
    expect(s.loads()).toBe(1);
  });

  it("a failed call serves the last value while it is young enough, and says so; older, the failure comes back", async () => {
    const s = setup();
    await s.cache.cachedCall("k", s.load);
    s.answer({ ok: false, why: "down" });
    const served: number[] = [];
    const stale = { maxAgeMs: 1_000, served: (at: number) => served.push(at) };
    s.at(1_500);
    expect(await s.cache.cachedCall("k", s.load, stale)).toEqual({ ok: true, value: "a", at: 1_000, ms: 0 });
    expect(served).toEqual([1_000]);
    s.at(2_500);
    expect(await s.cache.cachedCall("k", s.load, stale)).toEqual({ ok: false, why: "down" });
    expect(await s.cache.cachedCall("k", s.load)).toEqual({ ok: false, why: "down" });
  });

  it("keeps a good answer at the time it was read, and never keeps a failure", async () => {
    const s = setup();
    s.answer({ ok: false, why: "down" });
    expect(await s.cache.cachedCall("k", s.load)).toEqual({ ok: false, why: "down" });
    expect(s.cache.fresh("k")).toBeNull();
    s.answer({ ok: true, value: "b", at: 950 });
    await s.cache.cachedCall("k", s.load);
    expect(s.cache.fresh("k")).toEqual({ value: "b", at: 950 });
  });
});
