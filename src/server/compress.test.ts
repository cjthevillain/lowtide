import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { compressResponse } from "./compress";

const BIG = JSON.stringify({ rows: Array.from({ length: 200 }, (_, i) => ({ i, note: "the same words again" })) });
const SMALL = JSON.stringify({ ok: true });

const req = (headers: Record<string, string> = { "accept-encoding": "gzip, br" }, method = "GET") =>
  new Request("http://x/api/wallet/example-basket", { method, headers });

function res(body: string | null, headers: Record<string, string> = {}, status = 200): Response {
  const h = new Headers({ "content-type": "application/json; charset=utf-8", ...headers });
  if (body !== null && !h.has("content-length")) h.set("content-length", String(Buffer.byteLength(body)));
  return new Response(body, { status, headers: h });
}

describe("compressResponse", () => {
  it("gzips a large JSON answer for a client that takes gzip, and it unzips to the same bytes", async () => {
    const out = compressResponse(req(), res(BIG, { vary: "Origin" }));
    expect(out.headers.get("content-encoding")).toBe("gzip");
    expect(out.headers.get("content-length")).toBeNull();
    expect(out.headers.get("vary")).toBe("Origin, Accept-Encoding");
    expect(out.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(out.status).toBe(200);
    const zipped = Buffer.from(await out.arrayBuffer());
    expect(zipped.length).toBeLessThan(BIG.length);
    expect(gunzipSync(zipped).toString("utf8")).toBe(BIG);
  });

  it("gzips HTML, SVG and a stream of unknown length", () => {
    expect(compressResponse(req(), res(BIG, { "content-type": "text/html" })).headers.get("content-encoding")).toBe(
      "gzip",
    );
    expect(compressResponse(req(), res(BIG, { "content-type": "image/svg+xml" })).headers.get("content-encoding")).toBe(
      "gzip",
    );
    const stream = new Response(BIG, { headers: { "content-type": "text/plain" } });
    expect(stream.headers.get("content-length")).toBeNull();
    expect(compressResponse(req(), stream).headers.get("content-encoding")).toBe("gzip");
  });

  it.each([
    ["the client does not take gzip", req({ "accept-encoding": "br" }), res(BIG)],
    ["the client sends no Accept-Encoding", req({}), res(BIG)],
    ["a HEAD request", req(undefined, "HEAD"), res(BIG)],
    ["a body under 1 KB", req(), res(SMALL)],
    ["an answer already encoded", req(), res(BIG, { "content-encoding": "br" })],
    ["an image", req(), res(BIG, { "content-type": "image/png" })],
    ["a 204", req(), res(null, {}, 204)],
    ["a 304", req(), res(null, {}, 304)],
  ])("leaves the answer alone for %s", (_, request, response) => {
    expect(compressResponse(request, response)).toBe(response);
  });
});
