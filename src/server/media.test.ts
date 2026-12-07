import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MEDIA_VERSION, mediaUrl } from "@/contracts/media";
import { mediaResponse, parseRange } from "./media";

// A temporary media folder with one allowlisted name holding 1000 known bytes (test data, not the real video).
let dir: string;
const SIZE = 1000;
const bytes = Buffer.from(Array.from({ length: SIZE }, (_, i) => i % 251));
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "lowtide-media-test-"));
  fs.writeFileSync(path.join(dir, "shore-desk.webm"), bytes);
  fs.writeFileSync(path.join(dir, "other.txt"), "not on the list");
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const URL_V = `http://localhost${mediaUrl("shore-desk.webm")}`;
const ask = (url: string, init: RequestInit = {}) => mediaResponse(new Request(url, init), dir);
const body = async (r: Response | null) => Buffer.from(await r!.arrayBuffer());

describe("parseRange", () => {
  it("reads one byte range in its three forms", () => {
    expect(parseRange("bytes=0-99", SIZE)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=900-", SIZE)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-100", SIZE)).toEqual({ start: 900, end: 999 });
    expect(parseRange("bytes=-5000", SIZE)).toEqual({ start: 0, end: 999 });
    expect(parseRange("bytes=990-5000", SIZE)).toEqual({ start: 990, end: 999 });
  });
  it("says unsatisfiable for a range past the end, backwards or empty", () => {
    expect(parseRange("bytes=1000-", SIZE)).toBe("unsatisfiable");
    expect(parseRange("bytes=5-2", SIZE)).toBe("unsatisfiable");
    expect(parseRange("bytes=-0", SIZE)).toBe("unsatisfiable");
  });
  it("ignores what is not one byte range", () => {
    for (const h of ["items=0-5", "bytes=0-5,10-20", "bytes=-", "bytes=a-b", "bytes 0-5", ""])
      expect(parseRange(h, SIZE)).toBeNull();
  });
});

describe("mediaResponse", () => {
  it("leaves other paths to the app", async () => {
    expect(await ask("http://localhost/landing/shore-desk-poster.avif")).toBeNull();
    expect(await ask("http://localhost/")).toBeNull();
  });

  it("serves only the allowlisted names: anything else under /media/ is a 404", async () => {
    for (const p of [
      "/media/other.txt",
      "/media/",
      "/media/shore-desk.webm/x",
      "/media/SHORE-DESK.webm",
      "/media/shore-desk.webm%00",
    ]) {
      expect((await ask(`http://localhost${p}`))!.status, p).toBe(404);
    }
    // An allowlisted name that is not on disk is a 404 too.
    expect((await ask("http://localhost/media/shore-phone.mp4"))!.status).toBe(404);
  });

  it("sends the whole file with its type, validators, ranges flag and a year of cache on the versioned URL", async () => {
    const r = await ask(URL_V);
    expect(r!.status).toBe(200);
    expect(r!.headers.get("content-type")).toBe("video/webm");
    expect(r!.headers.get("accept-ranges")).toBe("bytes");
    expect(r!.headers.get("content-length")).toBe(String(SIZE));
    expect(r!.headers.get("etag")).toMatch(/^"[0-9a-f]+-[0-9a-f]+"$/);
    expect(r!.headers.get("last-modified")).toMatch(/GMT$/);
    expect(r!.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect((await body(r)).equals(bytes)).toBe(true);
    // Not the current version: revalidate every time.
    const old = await ask(`http://localhost/media/shore-desk.webm?v=${MEDIA_VERSION + 100}`);
    expect(old!.headers.get("cache-control")).toBe("public, max-age=0, must-revalidate");
  });

  it("answers a range with 206, Content-Range and exactly those bytes", async () => {
    for (const [h, s, e] of [
      ["bytes=0-99", 0, 99],
      ["bytes=900-", 900, 999],
      ["bytes=-10", 990, 999],
      ["bytes=10-10", 10, 10],
    ] as const) {
      const r = await ask(URL_V, { headers: { range: h } });
      expect(r!.status, h).toBe(206);
      expect(r!.headers.get("content-range")).toBe(`bytes ${s}-${e}/${SIZE}`);
      expect(r!.headers.get("content-length")).toBe(String(e - s + 1));
      expect((await body(r)).equals(bytes.subarray(s, e + 1))).toBe(true);
    }
  });

  it("answers 416 with the size for a range it cannot satisfy", async () => {
    for (const h of ["bytes=1000-", "bytes=5-2", "bytes=-0"]) {
      const r = await ask(URL_V, { headers: { range: h } });
      expect(r!.status, h).toBe(416);
      expect(r!.headers.get("content-range")).toBe(`bytes */${SIZE}`);
      expect((await body(r)).length).toBe(0);
    }
  });

  it("sends the whole file for several ranges, another unit, or an If-Range that is not current", async () => {
    const r1 = await ask(URL_V, { headers: { range: "bytes=0-1,5-6" } });
    expect(r1!.status).toBe(200);
    const r2 = await ask(URL_V, { headers: { range: "items=0-1" } });
    expect(r2!.status).toBe(200);
    const etag = (await ask(URL_V, { method: "HEAD" }))!.headers.get("etag")!;
    const stale = await ask(URL_V, { headers: { range: "bytes=0-1", "if-range": '"old"' } });
    expect(stale!.status).toBe(200);
    const current = await ask(URL_V, { headers: { range: "bytes=0-1", "if-range": etag } });
    expect(current!.status).toBe(206);
  });

  it("HEAD answers the GET headers without a body, and ignores Range", async () => {
    const r = await ask(URL_V, { method: "HEAD", headers: { range: "bytes=0-9" } });
    expect(r!.status).toBe(200);
    expect(r!.headers.get("content-length")).toBe(String(SIZE));
    expect(r!.headers.get("accept-ranges")).toBe("bytes");
    expect(r!.body).toBeNull();
  });

  it("answers 304 to a matching If-None-Match or a later If-Modified-Since, and If-None-Match wins", async () => {
    const head = await ask(URL_V, { method: "HEAD" });
    const etag = head!.headers.get("etag")!;
    const lm = head!.headers.get("last-modified")!;
    expect((await ask(URL_V, { headers: { "if-none-match": etag } }))!.status).toBe(304);
    expect((await ask(URL_V, { headers: { "if-none-match": `"x", W/${etag}` } }))!.status).toBe(304);
    expect((await ask(URL_V, { headers: { "if-modified-since": lm } }))!.status).toBe(304);
    const changed = await ask(URL_V, { headers: { "if-none-match": '"x"', "if-modified-since": lm } });
    expect(changed!.status).toBe(200);
    const r304 = await ask(URL_V, { headers: { "if-none-match": etag } });
    expect(r304!.headers.get("etag")).toBe(etag);
    expect(r304!.headers.get("cache-control")).toContain("immutable");
  });

  it("takes GET and HEAD only", async () => {
    const r = await ask(URL_V, { method: "POST", body: "x" });
    expect(r!.status).toBe(405);
    expect(r!.headers.get("allow")).toBe("GET, HEAD");
  });
});
