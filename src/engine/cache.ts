/**
 * A small TTL cache with request coalescing.
 *  - `fresh(key)`: a value younger than its TTL.
 *  - `lastGood(key, maxAgeMs)`: the last value we read, if younger than maxAgeMs (served, marked as cached, when the
 *    source is failing: the caching plan allows up to 10x the refresh target).
 *  - `coalesce(key, fn)`: one in-flight promise per key, so concurrent visitors asking for the same thing share one
 *    upstream call.
 * Bounded: the oldest entries go first once `maxEntries` is reached.
 */
export type Entry<V> = { value: V; at: number };

export class TtlCache<V> {
  private readonly map = new Map<string, Entry<V>>();
  private readonly inflight = new Map<string, Promise<V>>();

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

  /** Fresh value, or one shared call that fills the cache when `keep(value)` says the value is worth keeping. */
  async getOrLoad(
    key: string,
    load: () => Promise<V>,
    keep: (v: V) => boolean = () => true,
  ): Promise<{ value: V; at: number; cached: boolean }> {
    const hit = this.fresh(key);
    if (hit) return { ...hit, cached: true };
    const value = await this.coalesce(key, async () => {
      const v = await load();
      if (keep(v)) this.set(key, v);
      return v;
    });
    const e = this.map.get(key);
    return { value, at: e && e.value === value ? e.at : this.now(), cached: false };
  }
}
