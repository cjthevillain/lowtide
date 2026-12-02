/**
 * Live health per outside source, from the calls the engine actually made (no extra traffic). Every payload carries
 * a copy, and GET /api/health shows the same thing.
 *
 *  unknown   no call yet (cold start), or live data is switched off
 *  ok        recent calls answered, quickly
 *  slow      answering, but slowly, or we are serving a cached value or waiting out a rate limit
 *  degraded  some recent calls failed (for example rate limits)
 *  down      every recent call failed
 */
import type { ExternalSource, SourceHealth, SourceStatus } from '@/contracts/client';
import { SOURCE_NOUN } from '@/contracts/labels';

const WINDOW_MS = 120_000;
/** A source answering slower than this (median over the window) counts as slow. */
const SLOW_MS: Record<ExternalSource, number> = { coingecko: 2500, jupiter: 2500, solana_rpc: 2500 };

type Event = { at: number; ok: boolean; ms: number; rateLimited: boolean };

export class SourceHealthTracker {
  private events: Event[] = [];
  private lastOkAt: number | null = null;
  private checkedAt: number | null = null;
  private cachedFrom: number | null = null;
  private waitingUntil = 0;

  constructor(
    readonly source: ExternalSource,
    private readonly now: () => number,
    private readonly offline = false,
  ) {}

  record(ok: boolean, ms: number, rateLimited = false): void {
    const at = this.now();
    this.checkedAt = at;
    if (ok) {
      this.lastOkAt = at;
      this.cachedFrom = null;
    }
    this.events.push({ at, ok, ms, rateLimited });
    this.prune(at);
  }

  /** We answered with a cached value read at `readAt` because the source failed. */
  servedCached(readAt: number): void {
    if (this.cachedFrom === null || readAt < this.cachedFrom) this.cachedFrom = readAt;
  }

  /** We are holding calls back until `untilMs` (a rate-limit pause). */
  waitingFor(untilMs: number): void {
    this.waitingUntil = Math.max(this.waitingUntil, untilMs);
  }

  private prune(now: number) {
    const from = now - WINDOW_MS;
    while (this.events.length && this.events[0]!.at < from) this.events.shift();
  }

  snapshot(): SourceHealth {
    const now = this.now();
    this.prune(now);
    const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString());
    const noun = SOURCE_NOUN[this.source];
    const base = { source: this.source, checkedAt: iso(this.checkedAt), lastOkAt: iso(this.lastOkAt), showingCachedFrom: iso(this.cachedFrom) };
    const rateLimited = this.events.some((e) => e.rateLimited) || now < this.waitingUntil;
    const make = (status: SourceStatus, message: string | null): SourceHealth => ({ ...base, status, message, rateLimited });

    if (this.offline) return make('unknown', 'Live data is off on this server.');
    if (!this.events.length) return this.checkedAt === null ? make('unknown', 'Not checked yet.') : this.quiet(make);
    const fails = this.events.filter((e) => !e.ok).length;
    const oks = this.events.length - fails;
    if (fails && !oks) return make('down', `${noun} are down right now. Numbers that need them say Not available.`);
    if (fails) {
      return make('degraded', rateLimited ? `${noun} are busy right now. Some numbers say Not available.` : `${noun} are partly down. Some numbers say Not available.`);
    }
    const times = this.events.map((e) => e.ms).sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)]!;
    if (this.cachedFrom !== null) return make('slow', `${noun} are slow right now. Some numbers are from a little earlier.`);
    if (median > SLOW_MS[this.source] || now < this.waitingUntil) return make('slow', `${noun} are slow right now.`);
    return make('ok', null);
  }

  /** No call in the window: report the last known state as ok when the last call was fine. */
  private quiet(make: (s: SourceStatus, m: string | null) => SourceHealth): SourceHealth {
    if (this.lastOkAt !== null && this.lastOkAt === this.checkedAt) return make('ok', null);
    return make('unknown', 'Not checked lately.');
  }
}

export type HealthBoard = Record<ExternalSource, SourceHealthTracker>;

export function createHealthBoard(now: () => number, offline: boolean): HealthBoard {
  return {
    coingecko: new SourceHealthTracker('coingecko', now, offline),
    jupiter: new SourceHealthTracker('jupiter', now, offline),
    solana_rpc: new SourceHealthTracker('solana_rpc', now, offline),
  };
}

export const healthList = (b: HealthBoard): SourceHealth[] => [b.coingecko.snapshot(), b.jupiter.snapshot(), b.solana_rpc.snapshot()];
