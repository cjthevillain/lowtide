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

/** TRUSTED_PROXY_HOPS: how many proxies in front of the server append to X-Forwarded-For (default 1, 0 trusts none). */
export function trustedProxyHops(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.TRUSTED_PROXY_HOPS?.trim();
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 0 && n <= 10 ? n : 1;
}

/** The eight 16-bit groups of an IPv6 address, or null when it is not one. Accepts "::" and a dotted IPv4 tail. */
function ipv6Groups(ip: string): number[] | null {
  let s = ip.replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (!s.includes(":")) return null;
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (v4) {
    const b = v4.slice(1).map(Number);
    if (b.some((x) => x > 255)) return null;
    s = `${s.slice(0, v4.index)}${((b[0]! << 8) | b[1]!).toString(16)}:${((b[2]! << 8) | b[3]!).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const part = (h: string) => (h ? h.split(":") : []);
  const head = part(halves[0]!);
  const tail = halves.length === 2 ? part(halves[1]!) : [];
  const fill = 8 - head.length - tail.length;
  if (halves.length === 2 ? fill < 1 : fill !== 0) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? fill : 0).fill("0"), ...tail];
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

/**
 * The limit key for an address: an IPv4 address as is (also when written IPv4-mapped, "::ffff:203.0.113.5"), and an
 * IPv6 address as its /64 network, because one IPv6 client usually holds a whole /64 and could rotate through it.
 */
export function limitKey(ip: string): string {
  const groups = ipv6Groups(ip);
  if (!groups) return ip;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff)
    return [groups[6]! >> 8, groups[6]! & 255, groups[7]! >> 8, groups[7]! & 255].join(".");
  return `${groups
    .slice(0, 4)
    .map((g) => g.toString(16))
    .join(":")}::/64`;
}

/**
 * The client, as a limit key (see limitKey). The socket address is used as is when it is public: no proxy sits in
 * front. When it is private or loopback, the server is behind TRUSTED_PROXY_HOPS proxies that each append the address
 * they saw to X-Forwarded-For, so the client is that many entries from the end (earlier entries are whatever the
 * client sent); with no X-Forwarded-For, X-Real-IP. A request without a socket address (a runtime that does not pass
 * it on) is treated the same way, as having come through the proxies. With TRUSTED_PROXY_HOPS=0 no header is
 * trusted: the key is the socket address, or "unknown" without one.
 */
export function clientIp(request: Request, hops: number = trustedProxyHops()): string {
  const r = request as Request & { ip?: string; context?: { clientAddress?: string } };
  const direct = (r.context?.clientAddress || r.ip || "").trim().slice(0, 64);
  if (direct && (hops === 0 || !isPrivateIp(direct))) return limitKey(direct);
  if (hops === 0) return "unknown";
  const forwarded = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const viaProxy = forwarded.length
    ? forwarded[Math.max(0, forwarded.length - hops)]
    : request.headers.get("x-real-ip")?.trim();
  return limitKey((viaProxy || direct || "unknown").slice(0, 64));
}
