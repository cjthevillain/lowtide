/**
 * Per-IP limits for the data API, so one visitor cannot use up the shared upstream budgets (the public Solana RPC
 * allows about 0.5 new wallets a second for the whole server, Jupiter about 10 quotes a second).
 *
 *  requests  every API call: bursts of 60, then 1 a second
 *  work      calls that start new upstream work (a wallet that is not cached, a token curve not yet taken, a round
 *            trip not cached): bursts of 6, then 1 every 10 seconds. Polls and cached answers cost nothing here.
 */
export type BucketSpec = { capacity: number; refillPerSec: number };

export const API_LIMITS = {
  requests: { capacity: 60, refillPerSec: 1 },
  work: { capacity: 6, refillPerSec: 0.1 },
} as const satisfies Record<string, BucketSpec>;

type Bucket = { tokens: number; at: number };

export class IpRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly spec: BucketSpec,
    private readonly now: () => number = Date.now,
    private readonly maxIps = 20_000,
  ) {}

  /** Takes one token for `ip`. Returns 0 when allowed, else the seconds to wait. */
  take(ip: string): number {
    const now = this.now();
    let b = this.buckets.get(ip);
    if (b) {
      b.tokens = Math.min(this.spec.capacity, b.tokens + ((now - b.at) / 1000) * this.spec.refillPerSec);
      b.at = now;
      // Keep the map in last-used order, so the oldest entries go first when it is full.
      this.buckets.delete(ip);
    } else {
      b = { tokens: this.spec.capacity, at: now };
    }
    this.buckets.set(ip, b);
    if (this.buckets.size > this.maxIps) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return 0;
    }
    return Math.max(1, Math.ceil((1 - b.tokens) / this.spec.refillPerSec));
  }
}

const PRIVATE = [
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^127\./,
  /^169\.254\./,
  /^::1$/,
  /^f[cd][0-9a-f]{2}:/i,
  /^fe80:/i,
  /^::ffff:(10|127|192\.168|172\.(1[6-9]|2\d|3[01]))\./i,
];

export function isPrivateIp(ip: string): boolean {
  return PRIVATE.some((r) => r.test(ip));
}

/**
 * The client's IP. The socket address is used as is when it is public. When it is private or loopback the server sits
 * behind a reverse proxy, so the proxy's view is used: the LAST X-Forwarded-For entry (the one our proxy appended; the
 * earlier ones are whatever the client sent), else X-Real-IP.
 */
export function clientIp(request: Request): string {
  const r = request as Request & { ip?: string; context?: { clientAddress?: string } };
  const direct = (r.context?.clientAddress || r.ip || "").trim();
  if (direct && !isPrivateIp(direct)) return direct;
  const forwarded = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const viaProxy = forwarded?.at(-1) || request.headers.get("x-real-ip")?.trim();
  return (viaProxy || direct || "unknown").slice(0, 64);
}
