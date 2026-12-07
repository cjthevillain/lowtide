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

describe("a load that throws", () => {
  it("reaches every caller sharing it, keeps nothing, and the next call loads again", async () => {
    const c = new TtlCache<number>(1000, () => 0);
    let calls = 0;
    const boom = async () => {
      calls++;
      await flush();
      throw new Error("source broke");
    };
    const both = await Promise.allSettled([c.coalesce("k", boom), c.coalesce("k", boom)]);
    expect(both.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(calls).toBe(1);
    expect(c.running("k")).toBeNull();
    expect(c.size).toBe(0);
    expect(await c.coalesce("k", async () => 9)).toBe(9);
  });

  it("in cachedCall: rejects every sharer, leaves the last good value as it was, and frees the key", async () => {
    let now = 1_000;
    const c = new TtlCache<string, Down>(100, () => now);
    await c.cachedCall("k", async () => ({ ok: true, value: "a" }));
    now = 1_500;
    let calls = 0;
    const boom = async (): Promise<{ ok: true; value: string } | Down> => {
      calls++;
      await flush();
      throw new Error("parse failed");
    };
    const stale = { maxAgeMs: 10_000 };
    const both = await Promise.allSettled([c.cachedCall("k", boom, stale), c.cachedCall("k", boom, stale)]);
    expect(both.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(calls).toBe(1);
    expect(c.lastGood("k", 10_000)).toEqual({ value: "a", at: 1_000 });
    expect(await c.cachedCall("k", async () => ({ ok: true, value: "b" }))).toEqual({
      ok: true,
      value: "b",
      at: 1_500,
      ms: 0,
    });
  });
});
