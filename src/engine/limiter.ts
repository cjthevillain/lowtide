/**
 * A process-wide rate limiter for one upstream (or one upstream method):
 *  - at most `maxConcurrent` calls at once,
 *  - at most `maxPerWindow` call starts in any sliding `windowMs`,
 *  - `pause(untilMs)` stops new starts (a 429 with Retry-After, or a "remaining: 0" header),
 *  - a priority queue: higher priority starts first (the engine uses the row's on-screen USD value, so the biggest
 *    holdings are quoted first), first come first served within a priority,
 *  - a deadline per task: a task still waiting at its deadline is dropped with LimiterTimeout instead of running late.
 */
export class LimiterTimeout extends Error {
  constructor() {
    super("waited too long for a turn");
    this.name = "LimiterTimeout";
  }
}

export type LimiterOptions = { maxConcurrent: number; maxPerWindow: number; windowMs: number };
export type Clock = { now: () => number; setTimer: (fn: () => void, ms: number) => void };

export const realClock: Clock = {
  now: () => Date.now(),
  setTimer: (fn, ms) => {
    const t = setTimeout(fn, Math.max(0, ms));
    (t as { unref?: () => void }).unref?.();
  },
};

type Task = { priority: number; seq: number; deadline: number; tag?: string; start: () => void; drop: () => void };

export class RateLimiter {
  private queue: Task[] = [];
  private active = 0;
  private starts: number[] = [];
  private pausedUntil = 0;
  private seq = 0;
  private timerAt = Infinity;

  constructor(
    readonly opts: LimiterOptions,
    private readonly clock: Clock = realClock,
  ) {}

  /** Calls started in the current window (for health and tests). */
  get startedInWindow(): number {
    this.prune(this.clock.now());
    return this.starts.length;
  }

  get waiting(): number {
    return this.queue.length;
  }

  schedule<T>(fn: () => Promise<T>, priority = 0, deadline = Infinity, tag?: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const task: Task = {
        priority,
        seq: this.seq++,
        deadline,
        tag,
        start: () => {
          this.active++;
          // Through a promise, so a task that throws before it returns one still frees its place.
          Promise.resolve()
            .then(fn)
            .then(resolve, reject)
            .finally(() => {
              this.active--;
              this.pump();
            });
        },
        drop: () => reject(new LimiterTimeout()),
      };
      this.insert(task);
      this.pump();
    });
  }

  /** Raise the priority of every waiting task with this tag (the token page asks for its own row first). */
  bump(tag: string, priority: number): void {
    let moved = false;
    for (const t of this.queue) {
      if (t.tag === tag && t.priority < priority) {
        t.priority = priority;
        moved = true;
      }
    }
    if (moved) this.queue.sort((a, b) => b.priority - a.priority || a.seq - b.seq);
  }

  /** Start nothing new before `untilMs`. */
  pause(untilMs: number): void {
    if (untilMs > this.pausedUntil) this.pausedUntil = untilMs;
    this.arm(untilMs);
  }

  get pausedUntilMs(): number {
    return this.pausedUntil;
  }

  private insert(t: Task) {
    // Sorted by priority (high first), then arrival.
    let i = this.queue.length;
    while (
      i > 0 &&
      (this.queue[i - 1]!.priority < t.priority ||
        (this.queue[i - 1]!.priority === t.priority && this.queue[i - 1]!.seq > t.seq))
    )
      i--;
    this.queue.splice(i, 0, t);
  }

  private prune(now: number) {
    const from = now - this.opts.windowMs;
    while (this.starts.length && this.starts[0]! <= from) this.starts.shift();
  }

  private arm(at: number) {
    if (at >= this.timerAt) return;
    this.timerAt = at;
    this.clock.setTimer(() => {
      this.timerAt = Infinity;
      this.pump();
    }, at - this.clock.now());
  }

  private pump() {
    for (;;) {
      const now = this.clock.now();
      // Drop tasks past their deadline wherever they sit in the queue.
      if (this.queue.some((t) => t.deadline <= now)) {
        const expired = this.queue.filter((t) => t.deadline <= now);
        this.queue = this.queue.filter((t) => t.deadline > now);
        for (const t of expired) t.drop();
      }
      if (!this.queue.length) return;
      // Whatever holds the queue back, wake up for the nearest deadline among those waiting.
      const soonest = Math.min(...this.queue.map((t) => t.deadline));
      if (Number.isFinite(soonest)) this.arm(soonest);
      if (this.active >= this.opts.maxConcurrent) return;
      if (now < this.pausedUntil) return this.arm(this.pausedUntil);
      this.prune(now);
      if (this.starts.length >= this.opts.maxPerWindow) return this.arm(this.starts[0]! + this.opts.windowMs + 1);
      const next = this.queue.shift()!;
      this.starts.push(now);
      next.start();
    }
  }
}
