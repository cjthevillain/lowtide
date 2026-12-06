import { describe, expect, it } from "vitest";
import { clientIp, IpRateLimiter, limitKey, trustedProxyHops } from "./rate-limit";

// TEST DATA: documentation address ranges (RFC 5737, RFC 3849).
const req = (headers: Record<string, string> = {}, ip?: string) =>
  Object.assign(new Request("http://lowtide.test/api/wallet/x", { headers }), ip === undefined ? {} : { ip });

describe("limit keys", () => {
  it("keeps an IPv4 address, unwraps an IPv4-mapped one, and cuts IPv6 to its /64", () => {
    expect(limitKey("203.0.113.5")).toBe("203.0.113.5");
    expect(limitKey("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(limitKey("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(limitKey("2001:0DB8:0001:0002::1")).toBe("2001:db8:1:2::/64");
    expect(limitKey("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(limitKey("[2001:db8:1:2::9]")).toBe("2001:db8:1:2::/64");
    expect(limitKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(limitKey("unknown")).toBe("unknown");
    expect(limitKey("2001:db8:::1")).toBe("2001:db8:::1"); // not an address: kept as given
  });

  it("two addresses in one IPv6 /64 share a bucket; another /64 has its own", () => {
    const b = new IpRateLimiter({ capacity: 1, refillPerSec: 0.1 }, () => 0);
    expect(b.take(clientIp(req({}, "2001:db8:1:2::a")))).toBe(0);
    expect(b.take(clientIp(req({}, "2001:db8:1:2:ffff:ffff:ffff:ffff")))).toBeGreaterThan(0);
    expect(b.take(clientIp(req({}, "2001:db8:1:3::a")))).toBe(0);
  });
});

describe("the client behind proxies", () => {
  const chain = { "x-forwarded-for": "198.51.100.66, 203.0.113.7, 192.0.2.10" };

  it("TRUSTED_PROXY_HOPS: whole numbers 0 to 10, default 1", () => {
    expect(trustedProxyHops({} as NodeJS.ProcessEnv)).toBe(1);
    expect(trustedProxyHops({ TRUSTED_PROXY_HOPS: "2" } as NodeJS.ProcessEnv)).toBe(2);
    expect(trustedProxyHops({ TRUSTED_PROXY_HOPS: "0" } as NodeJS.ProcessEnv)).toBe(0);
    expect(trustedProxyHops({ TRUSTED_PROXY_HOPS: "two" } as NodeJS.ProcessEnv)).toBe(1);
    expect(trustedProxyHops({ TRUSTED_PROXY_HOPS: "" } as NodeJS.ProcessEnv)).toBe(1);
  });

  it("the hop count picks the entry that many from the end; earlier entries are the client's own", () => {
    expect(clientIp(req(chain, "10.0.0.3"), 1)).toBe("192.0.2.10");
    expect(clientIp(req(chain, "10.0.0.3"), 2)).toBe("203.0.113.7");
    expect(clientIp(req(chain, "10.0.0.3"), 3)).toBe("198.51.100.66");
    // Fewer entries than hops: the first one, which a trusted proxy wrote.
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.7" }, "10.0.0.3"), 2)).toBe("203.0.113.7");
  });

  it("a public socket address is the client, whatever the headers say", () => {
    expect(clientIp(req(chain, "203.0.113.9"), 2)).toBe("203.0.113.9");
  });

  it("with 0 hops no header is trusted: the socket address, private or not", () => {
    expect(clientIp(req(chain, "10.0.0.3"), 0)).toBe("10.0.0.3");
    expect(clientIp(req({ "x-real-ip": "203.0.113.7" }, "127.0.0.1"), 0)).toBe("127.0.0.1");
  });

  it("without a socket address the request counts as come through the proxies; with 0 hops it is one shared key", () => {
    expect(clientIp(req(chain), 1)).toBe("192.0.2.10");
    expect(clientIp(req({ "x-real-ip": "203.0.113.7" }), 1)).toBe("203.0.113.7");
    expect(clientIp(req(), 1)).toBe("unknown");
    expect(clientIp(req(chain), 0)).toBe("unknown");
  });

  it("a forwarded IPv6 client is keyed by its /64", () => {
    expect(clientIp(req({ "x-forwarded-for": "2001:db8:1:2::77" }, "10.0.0.3"), 1)).toBe("2001:db8:1:2::/64");
  });
});
