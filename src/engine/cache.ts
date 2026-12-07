/**
 * A small TTL cache with request coalescing.
 *  - `fresh(key)`: a value younger than its TTL.
 *  - `lastGood(key, maxAgeMs)`: the last value we read, if younger than maxAgeMs (served, marked as cached, when the
 *    source is failing: the caching plan allows up to 10x the refresh target).
 *  - `cachedCall(key, load, stale)`: the one way to read through the cache: fresh, else one shared load, else the
 *    stale fallback.
 *  - `coalesce(key, fn)`: one in-flight promise per key, for callers whose failures are values of their own (quotes)
 *    or that fill many keys at once (batches).
 * Bounded: the oldest entries go first once `maxEntries` is reached.
 */
export type Entry<V> = { value: V; at: number };

/** A value as `cachedCall` gives it: when it was read, and how long the call took (0 from the cache). */
export type Loaded<V> = { ok: true; value: V; at: number; ms: number };

/** `F` is the failure a `cachedCall` load may answer with (never cached). */
export class TtlCache<V, F extends { ok: false } = never> {
  private readonly map = new Map<string, Entry<V>>();
  private readonly inflight = new Map<string, Promise<V>>();
  private readonly loads = new Map<string, Promise<Loaded<V> | F>>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number,
    private readonly maxEntries = 5000,
  ) {}

  fresh(key: string): Entry<V> | null {
    const e = this.map.get(key);
    return e && this.now() - e.at < this.ttlMs ? e : null;
  }

  lastGood(key: string, maxAgeMs: number): Entry<V> | null {
    const e = this.map.get(key);
    return e && this.now() - e.at < maxAgeMs ? e : null;
  }

  set(key: string, value: V, at = this.now()): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { value, at });
    while (this.map.size > this.maxEntries) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  delete(key: string): void {
    this.map.delete(key);
  }

  get size(): number {
    return this.map.size;
  }

  /** The call in flight for `key`, if any (a caller with a lower priority may ride along on it at no cost). */
  running(key: string): Promise<V> | null {
    return this.inflight.get(key) ?? null;
  }

  /** Run `fn` once per key at a time; callers that arrive while it runs get the same promise. */
  coalesce(key: string, fn: () => Promise<V>): Promise<V> {
    const running = this.inflight.get(key);
    if (running) return running;
    const p = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  /**
   * Read through the cache: a fresh value; else one shared `load` (callers that arrive while it runs get the same
   * answer), whose good answer is kept; when it fails, the last value up to `stale.maxAgeMs` old, which `stale.served`
   * hears about. A failure with nothing to fall back on is returned as it came.
   */
  async cachedCall(
    key: string,
    load: () => Promise<{ ok: true; value: V; at?: number; ms?: number } | F>,
    stale?: { maxAgeMs: number; served?: (at: number) => void },
  ): Promise<Loaded<V> | F> {
    const hit = this.fresh(key);
    if (hit) return { ok: true, value: hit.value, at: hit.at, ms: 0 };
    const answer = await this.loadOnce(key, load);
    if (answer.ok || !stale) return answer;
    const old = this.lastGood(key, stale.maxAgeMs);
    if (!old) return answer;
    stale.served?.(old.at);
    return { ok: true, value: old.value, at: old.at, ms: 0 };
  }

  private loadOnce(
    key: string,
    load: () => Promise<{ ok: true; value: V; at?: number; ms?: number } | F>,
  ): Promise<Loaded<V> | F> {
    const running = this.loads.get(key);
    if (running) return running;
    const p = load()
      .then((r): Loaded<V> | F => {
        if (!r.ok) return r;
        const at = r.at ?? this.now();
        this.set(key, r.value, at);
        return { ok: true, value: r.value, at, ms: r.ms ?? 0 };
      })
      .finally(() => this.loads.delete(key));
    this.loads.set(key, p);
    return p;
  }
}
