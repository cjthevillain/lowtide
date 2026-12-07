import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiErrorBody, Health, MarketLists } from "@/contracts";
import { TEST_WALLET } from "@/contracts/test-factory";
import { createEngine } from "@/engine/engine";
import {
  checkResult,
  getCheck,
  getToken,
  getTokenInfo,
  getWallet,
  marketListsResult,
  toResponse,
  tokenInfoResult,
  tokenResult,
  walletResult,
  type ApiDeps,
  type ApiResult,
} from "./api";
import { healthResponse as health } from "./health";
import { API_LIMITS, clientIp, IpRateLimiter } from "./rate-limit";

const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
const body = async (r: Response) => ApiErrorBody.parse(await r.json());
const req = (url: string, headers: Record<string, string> = {}) => new Request(`http://x${url}`, { headers });

/** An engine with live data switched off, and generous limits unless a test says otherwise. */
function offline(limits: Partial<Pick<ApiDeps, "requests" | "work">> = {}): ApiDeps {
  const engine = createEngine({ config: { offline: true } });
  return {
    engine: () => engine,
    requests: new IpRateLimiter({ capacity: 1000, refillPerSec: 1 }),
    work: new IpRateLimiter({ capacity: 1000, refillPerSec: 1 }),
    ...limits,
  };
}

describe("input checks (same as the stubs had)", () => {
  it("wallet: 400 for a bad address or snapshot id", async () => {
    const bad = await getWallet("not-an-address", req("/api/wallet/not-an-address"));
    expect(bad.status).toBe(400);
    expect((await body(bad)).error).toMatchObject({ code: "invalid_address", field: "address" });
    expect(bad.headers.get("cache-control")).toBe("no-store");
    const snap = await walletResult(TEST_WALLET, "not a snapshot", "192.0.2.1", offline());
    expect(snap).toMatchObject({ ok: false, status: 400, error: { code: "invalid_request" } });
  });

  it("token: checks the mint, and needs the wallet address", async () => {
    expect((await getToken("nope", req("/api/token/nope"))).status).toBe(400);
    expect((await getToken(JUP, req(`/api/token/${JUP}?address=nope`))).status).toBe(400);
    const missing = await tokenResult(JUP, null, "192.0.2.1", offline());
    expect(missing).toMatchObject({
      ok: false,
      status: 400,
      error: { code: "invalid_request", issues: [{ path: "address" }] },
    });
  });

  it("token: ?snapshot= must be one of our ids (the report the page came from)", async () => {
    const bad = await getToken(JUP, req(`/api/token/${JUP}?address=example-basket&snapshot=nope`));
    expect(bad.status).toBe(400);
    expect((await body(bad)).error).toMatchObject({ code: "invalid_request", issues: [{ path: "snapshot" }] });
    // A well-formed id that is not cached (here: live data off) falls back to a fresh snapshot, so the answer is the
    // route's usual one.
    expect(await tokenResult(JUP, "example-basket", "192.0.2.1", offline(), "snap_notcached1")).toMatchObject({
      ok: false,
      status: 503,
    });
  });

  it("check: needs a mint and an amount from $1", async () => {
    const missing = await getCheck(req("/api/check"));
    expect(missing.status).toBe(400);
    expect((await body(missing)).error.code).toBe("invalid_request");
    expect((await getCheck(req(`/api/check?mint=${JUP}&usd=-5`))).status).toBe(400);
    expect(await checkResult(JUP, "0.5", "192.0.2.1", offline())).toMatchObject({ ok: false, status: 400 });
  });

  it("token info: 400 for anything but a Solana address", async () => {
    const bad = await getTokenInfo("nope", req("/api/token-info/nope"));
    expect(bad.status).toBe(400);
    expect((await body(bad)).error).toMatchObject({ code: "invalid_address", field: "mint" });
    expect(await tokenInfoResult(null, "192.0.2.1", offline())).toMatchObject({ ok: false, status: 400 });
  });
});

describe("with live data off, every data route is a contract-valid 503 (never a report of zeros)", () => {
  it("wallet, example basket, token, check and token info", async () => {
    const d = offline();
    const results: ApiResult<unknown>[] = [
      await walletResult(TEST_WALLET, null, "192.0.2.1", d),
      await walletResult("example-basket", null, "192.0.2.1", d),
      await tokenResult(JUP, "example-basket", "192.0.2.1", d),
      await checkResult(JUP, "500", "192.0.2.1", d),
      await tokenInfoResult(JUP, "192.0.2.1", d),
    ];
    for (const r of results) {
      expect(r).toMatchObject({ ok: false, status: 503, error: { code: "upstream_unavailable" } });
      const resp = toResponse(r);
      expect(resp.status).toBe(503);
      expect(ApiErrorBody.safeParse(await resp.json()).success).toBe(true);
    }
  });
});

describe("per-IP limits", () => {
  it("answers 429 with Retry-After once the bucket is empty", async () => {
    const d = offline({ requests: new IpRateLimiter({ capacity: 2, refillPerSec: 0.5 }) });
    await walletResult(TEST_WALLET, null, "192.0.2.9", d);
    await walletResult(TEST_WALLET, null, "192.0.2.9", d);
    const third = await walletResult(TEST_WALLET, null, "192.0.2.9", d);
    expect(third).toMatchObject({ ok: false, status: 429, error: { code: "rate_limited", retryAfterSec: 2 } });
    expect(toResponse(third).headers.get("retry-after")).toBe("2");
    // Another visitor is not affected.
    expect(await walletResult(TEST_WALLET, null, "192.0.2.8", d)).toMatchObject({ status: 503 });
  });

  it("the work bucket only counts calls that start upstream work", async () => {
    // Live data on, but every call fails fast: each new round trip would go out, so each costs work.
    const engine = createEngine({
      fetch: async () => new Response("{}", { status: 404 }),
      config: { offline: false, coingeckoKey: "k" },
    });
    const d: ApiDeps = {
      engine: () => engine,
      requests: new IpRateLimiter({ capacity: 100, refillPerSec: 1 }),
      work: new IpRateLimiter({ capacity: 1, refillPerSec: 0.01 }),
    };
    expect((await checkResult(JUP, "100", "192.0.2.7", d)).ok).toBe(false);
    expect(await checkResult(JUP, "200", "192.0.2.7", d)).toMatchObject({ status: 429 });
    // Input errors cost no work.
    expect(await checkResult(JUP, "-1", "192.0.2.7", d)).toMatchObject({ status: 400 });
    // With live data off nothing goes out, so nothing counts as work.
    const off = offline({ work: new IpRateLimiter({ capacity: 1, refillPerSec: 0.01 }) });
    for (let i = 0; i < 3; i++)
      expect(await checkResult(JUP, String(100 + i), "192.0.2.7", off)).toMatchObject({ status: 503 });
  });

  it("refills over time", () => {
    let t = 0;
    const b = new IpRateLimiter({ capacity: 1, refillPerSec: 1 }, () => t);
    expect(b.take("a")).toBe(0);
    expect(b.take("a")).toBe(1);
    t += 1000;
    expect(b.take("a")).toBe(0);
    expect(API_LIMITS.work.capacity).toBeGreaterThan(0);
  });

  it("finds the client IP behind a proxy, and does not trust headers from a public peer", () => {
    const behind = Object.assign(req("/", { "x-forwarded-for": "192.0.2.6, 203.0.113.7" }), { ip: "10.0.0.3" });
    expect(clientIp(behind)).toBe("203.0.113.7");
    const real = Object.assign(req("/", { "x-real-ip": "198.51.100.4" }), { ip: "127.0.0.1" });
    expect(clientIp(real)).toBe("198.51.100.4");
    const direct = Object.assign(req("/", { "x-forwarded-for": "192.0.2.6" }), { ip: "203.0.113.9" });
    expect(clientIp(direct)).toBe("203.0.113.9");
    expect(clientIp(req("/"))).toBe("unknown");
  });
});

describe("health", () => {
  it("200 with every source listed and no secrets", async () => {
    const r = await health(req("/api/health"));
    expect(r.status).toBe(200);
    const text = await r.text();
    const h = Health.parse(JSON.parse(text));
    expect(h.sources.map((s) => s.source).sort()).toEqual(["coingecko", "jupiter", "solana_rpc"]);
    expect(text).not.toMatch(/CG-|api[_-]?key/i);
  });

  describe("the CoinGecko plan in use", () => {
    // Made-up keys, built here so no key-shaped text sits in the repository.
    const PRO = ["CG", "Pk3yQz7Wx2Lm9Ty4Rv8Nb1Hs"].join("-");
    const DEMO = ["CG", "Dk3yJq5Zc8Uw2Ep6Ma9Xf3Gt"].join("-");
    const freshEngine = () => delete (globalThis as Record<symbol, unknown>)[Symbol.for("lowtide.engine")];
    afterEach(() => {
      vi.unstubAllEnvs();
      freshEngine();
    });

    it.each([
      ["Pro only", PRO, "", "pro"],
      ["Demo only", "", DEMO, "demo"],
      ["both (Pro wins)", PRO, DEMO, "pro"],
      ["neither", "", "", "none"],
    ])('%s: says "%s", never the key or any part of it', async (_, pro, demo, plan) => {
      vi.stubEnv("COINGECKO_PRO_API_KEY", pro);
      vi.stubEnv("COINGECKO_DEMO_API_KEY", demo);
      freshEngine();
      const text = await (await health(req("/api/health"))).text();
      expect(Health.parse(JSON.parse(text)).coingeckoPlan).toBe(plan);
      // Not the key, and not any 6 characters of it in a row.
      for (const key of [PRO, DEMO])
        for (let i = 0; i + 6 <= key.length; i++) expect(text).not.toContain(key.slice(i, i + 6));
      expect(text).not.toMatch(/CG-|api[_-]?key/i);
    });
  });
});

describe("market lists (Check’s starting screen)", () => {
  it("with CoinGecko out of reach, both lists are Unknown in a contract-valid answer (the screen says Not available right now)", async () => {
    const r = await marketListsResult("192.0.2.1", offline());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const lists = MarketLists.parse(r.value);
    expect(lists.trending).toMatchObject({ value: null, source: "coingecko" });
    expect(lists.new).toMatchObject({ value: null, source: "coingecko" });
    expect(lists.attribution.text).toBe("Powered by CoinGecko API");
  });
});
