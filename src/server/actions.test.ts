import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ActionErrorBody,
  ActionGetResponse,
  type LeakFacts,
  type SignedLeak,
  ActionPostResponse,
  ActionsJson,
  COINGECKO_ATTRIBUTION_TEXT,
  type WalletReport,
} from "@/contracts";
import { TEST_WALLET, testHolding, testReport } from "@/contracts/test-factory";
import { createEngine, type Engine } from "@/engine/engine";
import { sharePayloadOf } from "@/engine/report";
import { formatUtc } from "@/contracts/format";
import { signLeak } from "@/engine/share-sign";
// @ts-expect-error plain .mjs helper without types
import { COPY } from "../../scripts/ci/copy-rules.mjs";
import { loadEngineRecording, newestEngineRecording, replayEngine } from "../../scripts/fixtures/engine-golden";
import {
  ACTION_ALLOW,
  ACTIONS_JSON,
  ADDRESS_FIELD,
  getActionsJson,
  getCheckAction,
  getShareAction,
  originOf,
  postCheck,
  postReport,
  shareAction,
  type ActionDeps,
} from "./actions";
import { ACTION_HEADERS, actionOptions } from "./actions-http";
import { routeMethods } from "./api-routes";
import { IpRateLimiter } from "./rate-limit";

const O = "http://lowtide.test";
const OTHER = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"; // a token mint: any valid public key will do for the typed field
const copyRules = COPY as [RegExp, string][];

const get = (path: string, headers: Record<string, string> = {}) => new Request(`${O}${path}`, { headers });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${O}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const roomy = () => new IpRateLimiter({ capacity: 1000, refillPerSec: 1 });
/**
 * Deps with a stand-in engine (or a real one) and generous limits unless a test says otherwise. `startsWork`: whether
 * the engine says a check would start upstream calls (true: nothing cached).
 */
function deps(
  wallet: Pick<Engine, "wallet">["wallet"],
  { startsWork = true, ...over }: Partial<ActionDeps> & { startsWork?: boolean } = {},
): ActionDeps {
  return {
    engine: () => ({ wallet, startsWork: () => startsWork }),
    requests: roomy(),
    work: roomy(),
    deadlineMs: 2_000,
    settleMs: 1_500,
    ...over,
  };
}
const answers = (report: WalletReport) => deps(async () => ({ ok: true, value: report }));

function expectActionHeaders(r: Response) {
  for (const [k, v] of Object.entries(ACTION_HEADERS)) expect(r.headers.get(k), k).toBe(v);
  expect(r.headers.get("cache-control")).toBe("no-store");
}
/** Every word a Blink shows: titles, descriptions, labels, field labels, messages. */
function shownText(x: unknown, out: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => shownText(v, out));
  else if (x && typeof x === "object")
    for (const [k, v] of Object.entries(x)) {
      if (typeof v === "string" && ["title", "description", "label", "message", "patternDescription"].includes(k))
        out.push(v);
      else shownText(v, out);
    }
  return out;
}
function expectPlainCopy(x: unknown) {
  const text = shownText(x);
  expect(text.length).toBeGreaterThan(0);
  for (const s of text) for (const [re, why] of copyRules) expect(re.test(s), `${why}: ${s}`).toBe(false);
}
async function nextAction(r: Response) {
  expect(r.status).toBe(200);
  expectActionHeaders(r);
  const body = ActionPostResponse.parse(await r.json());
  if (body.type !== "post") throw new Error("expected a post answer");
  return { body, action: body.links.next.action };
}
async function errorOf(r: Response, status: number) {
  expect(r.status).toBe(status);
  expectActionHeaders(r);
  return ActionErrorBody.parse(await r.json());
}

afterEach(() => vi.restoreAllMocks());

describe("actions.json", () => {
  it("maps share pages, the landing page and the action URLs to the action API, with CORS", async () => {
    const r = getActionsJson();
    expectActionHeaders(r);
    expect(ActionsJson.parse(await r.json())).toEqual(ACTIONS_JSON);
    // Each mapped path is a real route that answers GET (a client maps "/s/72?about=1" to this, keeping the query).
    expect(routeMethods("/api/actions/share/72")).toContain("GET");
    expect(routeMethods("/api/actions/check")).toContain("GET");
  });
});

describe("CORS and OPTIONS", () => {
  it("answer the preflight with the spec headers, on every Blink route, listing what each answers", () => {
    const r = actionOptions(ACTION_ALLOW.check);
    expect(r.status).toBe(200);
    expectActionHeaders(r);
    expect(r.headers.get("allow")).toBe("GET, HEAD, POST, OPTIONS");
    expect(ACTION_HEADERS["access-control-allow-origin"]).toBe("*");
    expect(ACTION_HEADERS["access-control-allow-methods"]).toBe("GET,POST,PUT,OPTIONS");
    expect(ACTION_HEADERS["access-control-allow-headers"]).toBe(
      "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
    );
    expect(ACTION_HEADERS["access-control-expose-headers"]).toBe("X-Action-Version, X-Blockchain-Ids");
    // The Allow lists the route files send match the route tree (the list the server's 405 uses).
    expect(routeMethods("/actions.json")?.toString()).toBe(ACTION_ALLOW.actionsJson.split(", ").toString());
    expect(routeMethods("/api/actions/share/72")?.toString()).toBe(ACTION_ALLOW.share.split(", ").toString());
    expect(routeMethods("/api/actions/check")?.toString()).toBe(ACTION_ALLOW.check.split(", ").toString());
    expect(routeMethods("/api/actions/report")?.toString()).toBe(ACTION_ALLOW.report.split(", ").toString());
  });
});

describe("the origin in links", () => {
  it("is VITE_SITE_URL when set, else the request (through a proxy too), ignoring a host that is not a host", () => {
    expect(originOf(get("/x"), "https://lowtide.example/path", true)).toBe("https://lowtide.example");
    expect(originOf(get("/x"), undefined, false)).toBe(O);
    expect(
      originOf(get("/x", { "x-forwarded-proto": "https", "x-forwarded-host": "lowtide.example" }), undefined, false),
    ).toBe("https://lowtide.example");
    expect(originOf(get("/x", { "x-forwarded-host": 'evil.example/"><' }), undefined, false)).toBe(O);
  });

  it("in production without VITE_SITE_URL: the request's own host over https, never a forwarded host", () => {
    const forwarded = { "x-forwarded-proto": "http", "x-forwarded-host": "evil.example" };
    const at = (url: string) => new Request(url, { headers: forwarded });
    expect(originOf(at("http://lowtide.example/x"), undefined, true)).toBe("https://lowtide.example");
    // A build tried on this machine or a LAN keeps its own scheme.
    expect(originOf(at("http://127.0.0.1:4335/x"), undefined, true)).toBe("http://127.0.0.1:4335");
    expect(originOf(at("http://192.168.1.20:3000/x"), undefined, true)).toBe("http://192.168.1.20:3000");
    expect(originOf(at("http://localhost:3000/x"), "", true)).toBe("http://localhost:3000");
  });
});

describe("action GET: a shared result", () => {
  it('"My wallet is 72% real. What’s yours?", the share card as an absolute icon, the credit, two ways to check', async () => {
    const r = getShareAction("72", get("/api/actions/share/72"));
    expectActionHeaders(r);
    const a = ActionGetResponse.parse(await r.json());
    expect(a.title).toBe("My wallet is 72% real. What’s yours?");
    expect(a.icon).toBe(`${O}/api/og/share-square/72`);
    expect(a.description).toContain(COINGECKO_ATTRIBUTION_TEXT);
    expect(a.links?.actions).toEqual([
      { type: "post", href: `${O}/api/actions/check`, label: "Check my wallet" },
      { type: "post", href: `${O}/api/actions/check?address={address}`, label: "Check", parameters: [ADDRESS_FIELD] },
    ]);
    expect(ADDRESS_FIELD.label).toBe("Any Solana address");
    expectPlainCopy(a);
  });

  it("keeps the share link’s marks: the example basket, and ≈100 only with 100", () => {
    const ex = shareAction("33", new URLSearchParams("example=1"), O);
    expect(ex.title).toBe("This example basket is 33% real. What’s yours?");
    expect(ex.icon).toBe(`${O}/api/og/share-square/33?example=1`);
    const lag = shareAction("100", new URLSearchParams("about=1"), O);
    expect(lag.title).toBe("My wallet is ≈100% real. What’s yours?");
    expect(lag.icon).toBe(`${O}/api/og/share-square/100?about=1`);
    expect(lag.description).toContain("about 100%");
    expect(shareAction("99", new URLSearchParams("about=1&example=yes"), O).icon).toBe(`${O}/api/og/share-square/99`);
    // A link copied from the share page's address bar carries the router's form of "1" ("%221%22"): same facts.
    const copied = shareAction("100", new URLSearchParams("example=%221%22&about=%221%22"), O);
    expect(copied.title).toBe("This example basket is ≈100% real. What’s yours?");
    expect(copied.icon).toBe(`${O}/api/og/share-square/100?example=1&about=1`);
  });

  it("a browser that opens an action URL itself goes to the page it stands for (Blink clients fetch, never navigate)", async () => {
    const nav = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", accept: "text/html" };
    const go = (r: Response) => [r.status, r.headers.get("location")];
    expect(go(getShareAction("72", get("/api/actions/share/72", nav)))).toEqual([302, "/s/72"]);
    expect(go(getShareAction("100", get("/api/actions/share/100?about=1&example=1&x=2", nav)))).toEqual([
      302,
      "/s/100?example=1&about=1",
    ]);
    expect(go(getShareAction("7x", get("/api/actions/share/7x", nav)))).toEqual([302, "/"]);
    expect(go(getCheckAction(get("/api/actions/check", nav)))).toEqual([302, "/"]);
    // A fetch (cors mode, or no fetch metadata at all from a server-side client) gets the action.
    for (const h of [{ "sec-fetch-mode": "cors" }, {}] as Record<string, string>[]) {
      const r = getShareAction("72", get("/api/actions/share/72", h));
      expect(r.status).toBe(200);
      expect(ActionGetResponse.parse(await r.json()).title).toBe("My wallet is 72% real. What’s yours?");
    }
  });

  it("a link with a bad number gets the neutral action, never an error", async () => {
    for (const bad of ["7x", "072", "101", "-1", "", "1e2", "72.5"]) {
      const a = shareAction(bad, new URLSearchParams(), O);
      expect(a.title, bad).toBe("What’s your wallet really worth?");
      expect(a.icon).toBe(`${O}/api/og/site-square`);
      expect(a.links?.actions).toHaveLength(2);
    }
    const r = getCheckAction(get("/api/actions/check"));
    expect(r.status).toBe(200);
    expectPlainCopy(ActionGetResponse.parse(await r.json()));
  });
});

describe("action GET and POST: the biggest leak", () => {
  // Made for this run only.
  const secret = randomBytes(32).toString("hex");
  afterEach(() => vi.unstubAllEnvs());
  const ted: LeakFacts = { symbol: "TED", gapSharePct: 90, status: "dead", tokenPctReal: 0 };
  const signed = (l: LeakFacts = ted, pct = 75, example = true): SignedLeak => ({
    ...l,
    sig: signLeak(secret, { pct, example, about: false }, l),
  });
  const q = (l: SignedLeak) =>
    new URLSearchParams(`example=1${l.symbol ? `&t=${l.symbol}` : ""}&g=${l.gapSharePct}&k=d&r=0&s=${l.sig}`);

  it("a signed leak leads the description; the title stays; the icon is the signed card", () => {
    vi.stubEnv("SHARE_SECRET", secret);
    const l = signed();
    const a = shareAction("75", q(l), O);
    expect(a.title).toBe("This example basket is 75% real. What’s yours?");
    expect(a.description).toMatch(/^TED is 90% of the missing 25%\. This is Lowtide’s example basket/);
    expect(a.icon).toBe(`${O}/api/og/share-square/75?example=1&t=TED&g=90&k=d&r=0&s=${l.sig}`);
    const mine = signed(ted, 75, false);
    const m = shareAction("75", new URLSearchParams(q(mine).toString().replace("example=1&", "")), O);
    expect(m.description).toMatch(
      /^TED is 90% of the missing 25%\. Only percentages and one token were shared: no amounts, no address\./,
    );
    const anon = signed({ ...ted, symbol: null }, 75, false);
    const n = shareAction("75", new URLSearchParams(q(anon).toString().replace("example=1&", "")), O);
    expect(n.description).toMatch(/^One token is 90% of the missing 25%\. Only percentages were shared: no amounts/);
    expectPlainCopy(a);
  });

  it("a forged, broken or unsigned leak is the plain action, never an error", () => {
    vi.stubEnv("SHARE_SECRET", secret);
    const l = signed();
    for (const query of [
      q({ ...l, gapSharePct: 100 }),
      q({ ...l, sig: l.sig.slice(0, 15) }),
      new URLSearchParams(q(l).toString().replace("t=TED", "t=BONK")),
    ]) {
      const a = shareAction("75", query, O);
      expect(a.title).toBe("This example basket is 75% real. What’s yours?");
      expect(a.description).toMatch(/^This is Lowtide’s example basket/);
      expect(a.icon).toBe(`${O}/api/og/share-square/75?example=1`);
    }
    vi.stubEnv("SHARE_SECRET", "");
    expect(shareAction("75", q(l), O).icon).toBe(`${O}/api/og/share-square/75?example=1`);
  });

  it("a browser that opens it goes to the share page with the signed leak kept, a forged one dropped", () => {
    vi.stubEnv("SHARE_SECRET", secret);
    const nav = { "sec-fetch-mode": "navigate" };
    const l = signed();
    const go = (query: URLSearchParams) =>
      getShareAction("75", get(`/api/actions/share/75?${query}`, nav)).headers.get("location");
    expect(go(q(l))).toBe(`/s/75?example=1&t=TED&g=90&k=d&r=0&s=${l.sig}`);
    expect(go(q({ ...l, sig: "0000000000000000" }))).toBe("/s/75?example=1");
  });

  it("a check's result adds the wallet's own leak sentence after what % real means", async () => {
    const report = testReport();
    const own = sharePayloadOf(report, null)!;
    const leak = { symbol: "TST1", gapSharePct: 64, status: "no_buyers" as const, tokenPctReal: 0 };
    report.share = { ...own, leak: { ...leak, sig: "0123456789abcdef" } };
    const d = deps(async () => ({ ok: true, value: report }));
    const { action } = await nextAction(await postCheck(post("/api/actions/check", { account: TEST_WALLET }), d));
    expect(action.description).toContain(
      `How much of its value on screen would really pay out if sold now. TST1 is 64% of the missing ${100 - own.pctReal}%.`,
    );
    expect(action.icon).toBe(`${O}/api/og/share-square/${own.pctReal}?t=TST1&g=64&k=n&r=0&s=0123456789abcdef`);
  });
});

describe("action POST: check a wallet", () => {
  it("checks the connected wallet and answers the result inline: percentage, token count and time only", async () => {
    const report = testReport();
    const share = sharePayloadOf(report)!;
    const seen: string[] = [];
    const d = deps(async (address) => {
      seen.push(address);
      return { ok: true, value: report };
    });
    const { body, action } = await nextAction(await postCheck(post("/api/actions/check", { account: TEST_WALLET }), d));
    expect(seen).toEqual([TEST_WALLET]);
    expect(action.title).toBe(`This wallet is ${share.pctReal}% real`);
    expect(body.message).toBe(`This wallet is ${share.pctReal}% real.`);
    expect(action.description).toContain(`${report.holdings.length} tokens, checked ${formatUtc(share.snapshotAt)}.`);
    expect(action.description).toContain(COINGECKO_ATTRIBUTION_TEXT);
    expect(action.icon).toBe(`${O}/api/og/share-square/${share.pctReal}`);
    expect(action.links?.actions).toEqual([
      { type: "external-link", href: `${O}/api/actions/report?address=${TEST_WALLET}`, label: "Open the full report" },
      { type: "post", href: `${O}/api/actions/check?address={address}`, label: "Check", parameters: [ADDRESS_FIELD] },
    ]);
    // No address, no amounts in anything shown.
    for (const s of shownText(body)) {
      expect(s).not.toContain(TEST_WALLET);
      expect(s).not.toMatch(/\$|USD/);
    }
    expectPlainCopy(body);
  });

  it("a typed address wins over the connected wallet, from the link or from data; an unfilled {address} does not count", async () => {
    const seen: string[] = [];
    const d = deps(async (address) => {
      seen.push(address);
      return { ok: true, value: testReport() };
    });
    await nextAction(await postCheck(post(`/api/actions/check?address=${OTHER}`, { account: TEST_WALLET }), d));
    await nextAction(
      await postCheck(post("/api/actions/check", { account: TEST_WALLET, data: { address: OTHER } }), d),
    );
    await nextAction(await postCheck(post("/api/actions/check?address={address}", { account: TEST_WALLET }), d));
    await nextAction(await postCheck(post("/api/actions/check?address=example-basket", {}), d));
    expect(seen).toEqual([OTHER, OTHER, TEST_WALLET, "example-basket"]);
  });

  it("answers spec-shaped errors for a bad address, no address, a bad body and a body over 8 KB, before any work", async () => {
    const wallet = vi.fn();
    const d = deps(wallet);
    const bad = await errorOf(
      await postCheck(post("/api/actions/check?address=nope", { account: TEST_WALLET }), d),
      400,
    );
    expect(bad.error).toMatchObject({ code: "invalid_address", field: "address" });
    expect(bad.message).toBe("That is not a Solana address. Check it and paste again.");
    expect(
      (await errorOf(await postCheck(post("/api/actions/check", { account: "nope" }), d), 400)).error,
    ).toMatchObject({ code: "invalid_address", field: "account" });
    expect((await errorOf(await postCheck(post("/api/actions/check", {}), d), 400)).message).toBe(
      "Connect a wallet, or paste any Solana address.",
    );
    expect((await errorOf(await postCheck(post("/api/actions/check", ""), d), 400)).error.code).toBe("invalid_request");
    expect((await errorOf(await postCheck(post("/api/actions/check", "{nope"), d), 400)).message).toBe(
      "Send the body as JSON.",
    );
    expect((await errorOf(await postCheck(post("/api/actions/check", { account: 7 }), d), 400)).error.code).toBe(
      "invalid_request",
    );
    const big = await errorOf(
      await postCheck(post("/api/actions/check", { account: TEST_WALLET, pad: "x".repeat(9_000) }), d),
      400,
    );
    expect(big.message).toBe("That request is too big.");
    expect(wallet).not.toHaveBeenCalled();
  });

  it('waits up to the deadline, then answers "Still checking. Open the full report." (never a number it does not have)', async () => {
    const slow = deps(() => new Promise(() => {}), { deadlineMs: 30 });
    const { action } = await nextAction(await postCheck(post("/api/actions/check", { account: TEST_WALLET }), slow));
    expect(action.title).toBe("Still checking");
    expect(action.description).toMatch(/^Still checking\. Open the full report/);
    expect(action.links?.actions).toEqual([
      { type: "external-link", href: `${O}/api/actions/report?address=${TEST_WALLET}`, label: "Open the full report" },
      { type: "post", href: `${O}/api/actions/check?address=${TEST_WALLET}`, label: "Check again" },
    ]);
    // A report still filling in when the engine's wait ends says the same.
    const partial = {
      ...testReport(),
      progress: { complete: false, rowsDone: 1, rowsToQuote: 3, pollAfterMs: 1000 },
    } as WalletReport;
    expect(
      (await nextAction(await postCheck(post("/api/actions/check", { account: TEST_WALLET }), answers(partial)))).action
        .title,
    ).toBe("Still checking");
  });

  it("a complete report with no % real says Not available", async () => {
    const empty = testReport([testHolding(1, 10, null)]);
    const none = {
      ...empty,
      totals: {
        ...empty.totals,
        pctReal: { value: null, reason: "not_applicable", note: "Nothing on screen to compare with." },
      },
      share: null,
    } as WalletReport;
    const { action } = await nextAction(
      await postCheck(post("/api/actions/check", { account: TEST_WALLET }), answers(none)),
    );
    expect(action.title).toBe("This wallet’s % real: Not available");
    expect(action.description).toMatch(/^Nothing on screen to compare with\./);
    expect(action.icon).toBe(`${O}/api/og/site-square`);
  });

  it("a token mint or a token account is not a wallet: an Actions error body with the plain line, and no report", async () => {
    // TEST DATA: the address's own account as the RPC describes it (an 82-byte mint, a 165-byte token account).
    const engineFor = (space: number) =>
      createEngine({
        config: { coingeckoKey: "test", offline: false, rpcUrl: "https://rpc.test", jupiterBase: "https://jup.test" },
        fetch: async (_url: string, init?: RequestInit) => {
          const { method } = JSON.parse(String(init?.body)) as { method: string };
          const ctx = { context: { slot: 1 } };
          const own = {
            owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
            space,
            lamports: 1,
            executable: false,
            data: ["", "base64"],
          };
          const result =
            method === "getMultipleAccounts"
              ? { ...ctx, value: [own] }
              : method === "getBalance"
                ? { ...ctx, value: 0 }
                : method === "getTokenAccountsByOwner"
                  ? { ...ctx, value: [] }
                  : null;
          return new Response(JSON.stringify(result ? { result } : { error: "not in this test" }), {
            status: result ? 200 : 500,
            headers: { "content-type": "application/json" },
          });
        },
      });
    const ask = async (space: number) => {
      const engine = engineFor(space);
      return errorOf(
        await postCheck(
          post("/api/actions/check", { account: TEST_WALLET }),
          deps((a, o) => engine.wallet(a, o)),
        ),
        422,
      );
    };
    const mint = await ask(82);
    expect(mint.message).toBe("That's a token address, not a wallet. Paste a wallet address to see how real it is.");
    expect(mint.error).toMatchObject({ code: "not_a_wallet", isMint: true });
    const account = await ask(165);
    expect(account.message).toBe("That's not a wallet address. Check it and paste again.");
    expect(account.error).toMatchObject({ code: "not_a_wallet", isMint: false });
    expectPlainCopy(mint);
  });

  it("with live data off (CI), the engine’s 503 comes back as the spec’s error body", async () => {
    const engine = createEngine({ config: { offline: true } });
    const d = deps((a, o) => engine.wallet(a, o));
    const e = await errorOf(await postCheck(post("/api/actions/check", { account: TEST_WALLET }), d), 503);
    expect(e.error).toMatchObject({ code: "upstream_unavailable" });
    expect(e.message).toBe(e.error.message);
  });

  it("takes a request and a work token per check from the per-IP buckets: 429 with Retry-After once empty", async () => {
    const d = { ...answers(testReport()), work: new IpRateLimiter({ capacity: 1, refillPerSec: 0.1 }) };
    const ip = { "x-forwarded-for": "203.0.113.5" };
    // A wallet the engine already has (no new work) takes no work token, as on the data API.
    const cached = deps(async () => ({ ok: true, value: testReport() }), { startsWork: false, work: d.work });
    for (let k = 0; k < 3; k++)
      await nextAction(await postCheck(post("/api/actions/check", { account: TEST_WALLET }, ip), cached));
    await nextAction(await postCheck(post("/api/actions/check", { account: TEST_WALLET }, ip), d));
    const r = await postCheck(post("/api/actions/check", { account: TEST_WALLET }, ip), d);
    const e = await errorOf(r, 429);
    expect(e.error).toMatchObject({ code: "rate_limited", retryAfterSec: 10 });
    expect(r.headers.get("retry-after")).toBe("10");
    // Another visitor is not affected.
    await nextAction(
      await postCheck(post("/api/actions/check", { account: TEST_WALLET }, { "x-forwarded-for": "203.0.113.6" }), d),
    );
  });

  it("an engine failure is a 500 with the spec’s body, and the log never gets the address", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = await errorOf(
      await postCheck(
        post("/api/actions/check", { account: TEST_WALLET }),
        deps(async () => Promise.reject(new TypeError(TEST_WALLET))),
      ),
      500,
    );
    expect(e.error.code).toBe("internal");
    expect(JSON.stringify(log.mock.calls)).not.toContain(TEST_WALLET);
  });

  it("on the recorded real run (example basket, replayed), answers the real % real from the share payload", async () => {
    const { manifest, exchanges } = loadEngineRecording(newestEngineRecording());
    const engine = replayEngine(manifest.clockMs, exchanges);
    const d = deps((a, o) => engine.wallet(a, o), { deadlineMs: 60_000, settleMs: 60_000 });
    const { body, action } = await nextAction(
      await postCheck(post("/api/actions/check?address=example-basket", { account: TEST_WALLET }), d),
    );
    const again = await engine.wallet("example-basket");
    const share = again.ok ? again.value.share : null;
    expect(share).toBeTruthy();
    expect(action.title).toBe(`This example basket is ${share!.priceLag ? "≈" : ""}${share!.pctReal}% real`);
    expect(action.description).toContain(`${share!.tokenCount} tokens, checked ${formatUtc(share!.snapshotAt)}.`);
    expect(action.description).toContain("Example basket");
    expect(action.icon).toBe(
      `${O}/api/og/share-square/${share!.pctReal}?example=1${share!.priceLag ? "&about=1" : ""}`,
    );
    expectPlainCopy(body);
  }, 60_000);
});

describe("action POST: the full report link", () => {
  it("answers an external link to /w/<address>; checks the address; takes a request token", async () => {
    const r = await postReport(post(`/api/actions/report?address=${TEST_WALLET}`, { account: OTHER }), {
      requests: roomy(),
    });
    expect(r.status).toBe(200);
    expectActionHeaders(r);
    expect(ActionPostResponse.parse(await r.json())).toEqual({
      type: "external-link",
      externalLink: `${O}/w/${TEST_WALLET}`,
    });
    expect(
      (
        await errorOf(
          await postReport(post("/api/actions/report?address=nope", { account: OTHER }), { requests: roomy() }),
          400,
        )
      ).error.code,
    ).toBe("invalid_address");
    const none = new IpRateLimiter({ capacity: 0, refillPerSec: 1 });
    expect(
      (await errorOf(await postReport(post(`/api/actions/report?address=${TEST_WALLET}`, {}), { requests: none }), 429))
        .error.code,
    ).toBe("rate_limited");
  });
});
