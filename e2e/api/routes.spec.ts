import { ApiErrorBody } from "../../src/contracts";
import { TEST_WALLET, expect, test } from "../fixtures";

/**
 * Paths and methods the API does not serve answer JSON, never an HTML page: an unknown /api path is a 404 not_found
 * (any method), and a method an API route does not take is a 405 method_not_allowed with an Allow header. Page routes
 * and static files answer exactly as before.
 */
test.describe("API paths and methods", () => {
  // Server-side only: one project is enough.
  test.skip(({ isMobile }) => isMobile, "API only");

  const WATCH_ID = "AAAAAAAAAAAAAAAAAAAAAAAA";

  test("an unknown /api path answers a JSON 404 not_found, whatever the method and the Accept header", async ({
    request,
  }) => {
    const cases: [string, string][] = [
      ["GET", "/api"],
      ["GET", "/api/"],
      ["GET", "/api/nope"],
      ["POST", "/api/nope"],
      ["DELETE", "/api/nope/deeper/still"],
      ["GET", "/api/watch/x/y/z"],
      ["PATCH", "/api/watch/x/y/z"],
      ["GET", "/api/wallet"],
      ["GET", "/api/wallet/"],
      ["GET", `/api/wallet/${TEST_WALLET}/extra`],
      ["GET", "/api/og/nope"],
      ["GET", "/api/og/share/7x"],
    ];
    for (const [method, path] of cases) {
      for (const accept of ["*/*", "application/json", "text/html"]) {
        const r = await request.fetch(path, { method, headers: { accept }, failOnStatusCode: false });
        expect(r.status(), `${method} ${path} (${accept})`).toBe(404);
        expect(r.headers()["content-type"], `${method} ${path}`).toMatch(/^application\/json/);
        expect(r.headers()["cache-control"]).toBe("no-store");
        const body = ApiErrorBody.parse(await r.json());
        expect(body.error.code).toBe("not_found");
      }
    }
  });

  test("a method an API route does not take answers 405 with an Allow header and the same list in the body", async ({
    request,
  }) => {
    const cases: [string, string, string][] = [
      ["POST", "/api/health", "GET, HEAD"],
      ["DELETE", "/api/health", "GET, HEAD"],
      ["OPTIONS", "/api/health", "GET, HEAD"],
      ["PUT", "/api/watch/config", "GET, HEAD"],
      ["GET", "/api/watch", "POST"],
      ["DELETE", "/api/watch", "POST"],
      ["PUT", `/api/watch/${WATCH_ID}`, "GET, HEAD, PATCH, DELETE"],
      ["POST", `/api/watch/${WATCH_ID}`, "GET, HEAD, PATCH, DELETE"],
      ["GET", `/api/watch/${WATCH_ID}/test`, "POST"],
      ["POST", `/api/wallet/${TEST_WALLET}`, "GET, HEAD"],
      ["POST", "/api/check", "GET, HEAD"],
      ["POST", "/api/market-lists", "GET, HEAD"],
      ["PATCH", "/api/og/site", "GET, HEAD"],
    ];
    for (const [method, path, allow] of cases) {
      const r = await request.fetch(path, { method, headers: { accept: "application/json" }, failOnStatusCode: false });
      expect(r.status(), `${method} ${path}`).toBe(405);
      expect(r.headers()["allow"], `${method} ${path}`).toBe(allow);
      expect(r.headers()["content-type"]).toMatch(/^application\/json/);
      const body = ApiErrorBody.parse(await r.json());
      expect(body.error).toMatchObject({ code: "method_not_allowed", allow: allow.split(", ") });
    }
  });

  test("the methods in Allow really work: GET and HEAD on a GET route, the route handlers for the others", async ({
    request,
  }) => {
    const get = await request.get("/api/health");
    expect(get.status()).toBe(200);
    const head = await request.head("/api/health");
    expect(head.status()).toBe(200);
    expect(head.headers()["content-type"]).toMatch(/^application\/json/);
    expect(await head.text()).toBe("");
    // Each Watch method reaches its handler (an unknown watch is the handler's own 404, with its own words).
    for (const r of [
      await request.get(`/api/watch/${WATCH_ID}`),
      await request.patch(`/api/watch/${WATCH_ID}`, { data: { enabled: false } }),
      await request.delete(`/api/watch/${WATCH_ID}`),
    ]) {
      expect(r.status()).toBe(404);
      expect((await r.json()).error.message).toContain("There is no watch with this id");
    }
  });

  test("page routes and static files answer as before", async ({ request }) => {
    for (const path of ["/", "/how", "/watch", "/check", `/w/${TEST_WALLET}`, "/s/72"]) {
      const r = await request.get(path);
      expect(r.status(), path).toBe(200);
      expect(r.headers()["content-type"], path).toMatch(/^text\/html/);
    }
    const missing = await request.get("/no-such-page", { failOnStatusCode: false });
    expect(missing.status()).toBe(404);
    expect(missing.headers()["content-type"]).toMatch(/^text\/html/);
    for (const [path, type] of [
      ["/favicon.ico", /^image\//],
      ["/brand/icon-192.png", /^image\/png/],
      ["/manifest.webmanifest", /json/],
      ["/sw.js", /javascript/],
      ["/offline.html", /^text\/html/],
    ] as const) {
      const r = await request.get(path);
      expect(r.status(), path).toBe(200);
      expect(r.headers()["content-type"], path).toMatch(type);
    }
    // A built script, found from the page that loads it.
    const html = await (await request.get("/how")).text();
    const asset = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
    expect(asset).toBeTruthy();
    const js = await request.get(asset!);
    expect(js.status()).toBe(200);
    expect(js.headers()["content-type"]).toMatch(/javascript/);
    // The share card still renders.
    const card = await request.get("/api/og/share/72");
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toBe("image/png");
  });
});
