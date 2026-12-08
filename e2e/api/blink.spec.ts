import {
  ActionErrorBody,
  ActionGetResponse,
  ActionPostResponse,
  ActionsJson,
  ACTION_VERSION,
  SOLANA_MAINNET_CAIP2,
} from "../../src/contracts";
import { TEST_WALLET, expect, test } from "../fixtures";

/**
 * The Blink (Solana Actions) on the production build, the way a Blink client uses it: actions.json, the action GET of
 * a shared result, then the POSTs its buttons make. CI runs with live data off, so a check answers the engine's 503 as
 * the spec's error body (the result, "Still checking" and Not available answers are unit-tested in
 * src/server/actions.test.ts, one of them on the recorded real run).
 */
/** A PNG's size, from its header. */
const pngSize = (b: Buffer) => ({ width: b.readUInt32BE(16), height: b.readUInt32BE(20) });

test.describe("The Blink", () => {
  // Server-side only: one project is enough.
  test.skip(({ isMobile }) => isMobile, "API only");

  const CORS: Record<string, string> = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
    "access-control-expose-headers": "X-Action-Version, X-Blockchain-Ids",
    "x-action-version": ACTION_VERSION,
    "x-blockchain-ids": SOLANA_MAINNET_CAIP2,
  };
  const expectCors = (headers: Record<string, string>, what: string) => {
    for (const [k, v] of Object.entries(CORS)) expect(headers[k], `${what}: ${k}`).toBe(v);
    expect(headers["access-control-allow-headers"], what).toContain("Content-Type");
  };

  test("actions.json maps share pages to the action API, and every Blink route answers the preflight", async ({
    request,
  }) => {
    const r = await request.get("/actions.json");
    expect(r.status()).toBe(200);
    expectCors(r.headers(), "GET /actions.json");
    const rules = ActionsJson.parse(await r.json()).rules;
    expect(rules).toContainEqual({ pathPattern: "/s/*", apiPath: "/api/actions/share/*" });
    const routes: [string, string][] = [
      ["/actions.json", "GET, HEAD, OPTIONS"],
      ["/api/actions/share/72", "GET, HEAD, OPTIONS"],
      ["/api/actions/check", "GET, HEAD, POST, OPTIONS"],
      ["/api/actions/report", "POST, OPTIONS"],
      ["/api/actions/share-x/72", "POST, OPTIONS"],
    ];
    for (const [path, allow] of routes) {
      const o = await request.fetch(path, {
        method: "OPTIONS",
        headers: { origin: "https://blink-client.test", "access-control-request-method": "POST" },
      });
      expect(o.status(), path).toBe(200);
      expect(o.headers()["allow"], path).toBe(allow);
      expectCors(o.headers(), `OPTIONS ${path}`);
    }
    // Everything else keeps its 405 for OPTIONS and no CORS.
    const h = await request.fetch("/api/health", { method: "OPTIONS", failOnStatusCode: false });
    expect(h.status()).toBe(405);
    expect(h.headers()["access-control-allow-origin"]).toBeUndefined();
  });

  test("GET a shared result, then POST its checks like a client (live data off: the 503 answer)", async ({
    request,
  }) => {
    const r = await request.get("/api/actions/share/72");
    expect(r.status()).toBe(200);
    expectCors(r.headers(), "GET share");
    const a = ActionGetResponse.parse(await r.json());
    expect(a.title).toBe("My wallet is 72% real. What’s yours?");
    expect(a.description).toContain("Powered by CoinGecko API");
    // The icon is the square share card (Blink clients show the image square).
    expect(new URL(a.icon).pathname).toBe("/api/og/share-square/72");
    const icon = await request.get(a.icon);
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-type"]).toBe("image/png");
    expect(pngSize(await icon.body())).toEqual({ width: 1080, height: 1080 });

    const [mine, any] = a.links!.actions;
    expect(mine).toMatchObject({ type: "post", label: "Check my wallet" });
    expect(any).toMatchObject({
      type: "post",
      label: "Check",
      parameters: [{ name: "address", label: "Any Solana address" }],
    });

    // "Check my wallet": the connected wallet is the POST's account.
    const p = await request.post(mine!.href, { data: { account: TEST_WALLET }, failOnStatusCode: false });
    expect(p.status()).toBe(503);
    expectCors(p.headers(), "POST check");
    const e = ActionErrorBody.parse(await p.json());
    expect(e.error.code).toBe("upstream_unavailable");
    expect(e.message).toBe(e.error.message);

    // "Any Solana address" + "Check": the client fills {address} in the link.
    const typed = await request.post(any!.href.replace("{address}", TEST_WALLET), {
      data: { account: TEST_WALLET },
      failOnStatusCode: false,
    });
    expect(typed.status()).toBe(503);
    const bad = await request.post(any!.href.replace("{address}", "not-an-address"), {
      data: { account: TEST_WALLET },
      failOnStatusCode: false,
    });
    expect(bad.status()).toBe(400);
    expect(ActionErrorBody.parse(await bad.json()).error).toMatchObject({ code: "invalid_address", field: "address" });

    // "Open the full report": an external link to the report page, which loads.
    const link = await request.post(`/api/actions/report?address=${TEST_WALLET}`, { data: { account: TEST_WALLET } });
    expectCors(link.headers(), "POST report");
    const out = ActionPostResponse.parse(await link.json());
    expect(out).toMatchObject({ type: "external-link" });
    const url = out.type === "external-link" ? out.externalLink : "";
    expect(new URL(url).pathname).toBe(`/w/${TEST_WALLET}`);
    const page = await request.get(url);
    expect(page.status()).toBe(200);
    expect(page.headers()["content-type"]).toMatch(/^text\/html/);
    // HTML pages never get the Blink's CORS.
    expect(page.headers()["access-control-allow-origin"]).toBeUndefined();
  });

  test("a bad share number gets the neutral action; a wrong method or path gets a readable error with CORS", async ({
    request,
  }) => {
    const n = ActionGetResponse.parse(await (await request.get("/api/actions/share/7x")).json());
    expect(n.title).toBe("What’s your wallet really worth?");
    const site = await request.get(n.icon);
    expect(site.headers()["content-type"]).toBe("image/png");
    expect(pngSize(await site.body())).toEqual({ width: 1080, height: 1080 });
    expect((await request.get("/api/og/share-square/7x", { failOnStatusCode: false })).status()).toBe(404);
    const put = await request.fetch("/api/actions/check", { method: "PUT", failOnStatusCode: false });
    expect(put.status()).toBe(405);
    expect(put.headers()["allow"]).toBe("GET, HEAD, POST, OPTIONS");
    expectCors(put.headers(), "PUT check");
    expect(ActionErrorBody.parse(await put.json()).error.code).toBe("method_not_allowed");
    const nf = await request.get("/api/actions/nope", { failOnStatusCode: false });
    expect(nf.status()).toBe(404);
    expectCors(nf.headers(), "GET nope");
    expect(ActionErrorBody.parse(await nf.json()).error.code).toBe("not_found");
  });

  test("a browser that opens an action URL itself lands on the share page (or the landing page), which works as usual", async ({
    page,
  }) => {
    await page.goto("/api/actions/share/72");
    await expect(page).toHaveURL(/\/s\/72$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is 72% real.");
    const hop = await page.request.get("/api/actions/share/100?about=1", {
      headers: { "sec-fetch-mode": "navigate" },
      maxRedirects: 0,
    });
    expect(hop.status()).toBe(302);
    expect(hop.headers()["location"]).toBe("/s/100?about=1");
    await page.goto("/api/actions/share/100?about=1");
    // The share page keeps the mark as it was written.
    await expect(page).toHaveURL(/\/s\/100\?about=1$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("My wallet is ≈100% real.");
    await page.goto("/api/actions/check");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("a page on another origin can read the Blink (preflighted POST included), and not the rest of the API", async ({
    page,
    baseURL,
  }) => {
    // localhost and 127.0.0.1 are two origins on the same server.
    const base = baseURL!.replace(/\/+$/, "");
    const other = base.replace("127.0.0.1", "localhost");
    test.skip(other === base, "needs a 127.0.0.1 base URL");
    await page.goto(`${other}/api/health`);
    const got = await page.evaluate(
      async ({ base, wallet }) => {
        const read = (p: Promise<Response>, f: (r: Response) => Promise<string>) => p.then(f, () => "blocked by CORS");
        return {
          get: await read(fetch(`${base}/api/actions/share/72`), async (r) => (await r.json()).title),
          post: await read(
            fetch(`${base}/api/actions/check`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ account: wallet }),
            }),
            async (r) => `${r.status} ${(await r.json()).error.code} ${r.headers.get("x-action-version")}`,
          ),
          rules: await read(fetch(`${base}/actions.json`), async (r) => String((await r.json()).rules.length)),
          health: await read(fetch(`${base}/api/health`), async () => "read"),
        };
      },
      { base, wallet: TEST_WALLET },
    );
    expect(got.get).toBe("My wallet is 72% real. What’s yours?");
    expect(got.post).toBe(`503 upstream_unavailable ${ACTION_VERSION}`);
    expect(Number(got.rules)).toBeGreaterThan(0);
    expect(got.health).toBe("blocked by CORS");
  });
});
