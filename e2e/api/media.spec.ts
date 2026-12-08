import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { MEDIA_TYPES, MEDIA_VERSION, mediaUrl, type MediaName } from "../../src/contracts/media";

/**
 * /media/ on the production server: the hero loop with byte ranges (Safari plays video only from a server that answers
 * them), validators and a year of cache on the versioned URL. Bytes are compared with the files in media/.
 */
const NAME: MediaName = "shore-desk.webm";
const FILE = fs.readFileSync(path.join(process.cwd(), "media", NAME));
const SIZE = FILE.length;
const URL_V = mediaUrl(NAME);

test.describe("hero media with byte ranges", () => {
  test.skip(({ isMobile }) => isMobile, "server answers only");

  test("every hero file is served whole, with its type, ranges flag, validators and a year of cache", async ({
    request,
  }) => {
    for (const name of Object.keys(MEDIA_TYPES) as MediaName[]) {
      const res = await request.head(mediaUrl(name));
      expect(res.status(), name).toBe(200);
      const h = res.headers();
      expect(h["content-type"]).toBe(MEDIA_TYPES[name]);
      expect(h["accept-ranges"]).toBe("bytes");
      expect(Number(h["content-length"])).toBe(fs.statSync(path.join(process.cwd(), "media", name)).size);
      expect(h["etag"]).toMatch(/^"[0-9a-f]+-[0-9a-f]+"$/);
      expect(h["last-modified"]).toMatch(/GMT$/);
      expect(h["cache-control"]).toBe("public, max-age=31536000, immutable");
      expect(h["content-encoding"]).toBeUndefined();
    }
    const full = await request.get(URL_V);
    expect(full.status()).toBe(200);
    expect((await full.body()).equals(FILE)).toBe(true);
  });

  test("a range answers 206 with Content-Range and exactly those bytes", async ({ request }) => {
    const cases: [string, number, number][] = [
      ["bytes=0-99", 0, 99],
      ["bytes=0-", 0, SIZE - 1],
      [`bytes=${SIZE - 1000}-`, SIZE - 1000, SIZE - 1],
      ["bytes=-500", SIZE - 500, SIZE - 1],
      [`bytes=1000-${SIZE + 5000}`, 1000, SIZE - 1],
    ];
    for (const [range, start, end] of cases) {
      const res = await request.get(URL_V, { headers: { range } });
      expect(res.status(), range).toBe(206);
      expect(res.headers()["content-range"]).toBe(`bytes ${start}-${end}/${SIZE}`);
      expect(Number(res.headers()["content-length"])).toBe(end - start + 1);
      expect(res.headers()["accept-ranges"]).toBe("bytes");
      expect((await res.body()).equals(FILE.subarray(start, end + 1)), range).toBe(true);
    }
  });

  test("a range it cannot satisfy answers 416 with the size", async ({ request }) => {
    for (const range of [`bytes=${SIZE}-`, "bytes=500-100", "bytes=-0"]) {
      const res = await request.get(URL_V, { headers: { range } });
      expect(res.status(), range).toBe(416);
      expect(res.headers()["content-range"]).toBe(`bytes */${SIZE}`);
    }
  });

  test("HEAD has the GET headers and no body; 304 for a matching ETag or date", async ({ request }) => {
    const head = await request.head(URL_V);
    expect(head.status()).toBe(200);
    expect((await head.body()).length).toBe(0);
    const etag = head.headers()["etag"]!;
    const lm = head.headers()["last-modified"]!;
    const byTag = await request.get(URL_V, { headers: { "if-none-match": etag } });
    expect(byTag.status()).toBe(304);
    expect(byTag.headers()["etag"]).toBe(etag);
    expect((await request.get(URL_V, { headers: { "if-modified-since": lm } })).status()).toBe(304);
    expect((await request.get(URL_V, { headers: { "if-none-match": '"other"' } })).status()).toBe(200);
    // A Range with an If-Range that is no longer current gets the whole new file.
    const stale = await request.get(URL_V, { headers: { range: "bytes=0-9", "if-range": '"old"' } });
    expect(stale.status()).toBe(200);
  });

  test("only the listed names, only GET and HEAD; an old or missing version revalidates", async ({ request }) => {
    for (const p of ["/media/secret.txt", "/media/", "/media/shore-desk.webm/x", "/landing/shore-desk.webm"]) {
      expect((await request.get(p)).status(), p).toBe(404);
    }
    const post = await request.post(URL_V, { data: "x" });
    expect(post.status()).toBe(405);
    expect(post.headers()["allow"]).toBe("GET, HEAD");
    const old = await request.head(`/media/${NAME}?v=${MEDIA_VERSION + 1}`);
    expect(old.headers()["cache-control"]).toBe("public, max-age=0, must-revalidate");
  });

  test("landing pictures are cached for a week, a missing one is not, and built assets keep their year", async ({
    request,
  }) => {
    const poster = await request.head(`/landing/shore-desk-poster.avif?v=${MEDIA_VERSION}`);
    expect(poster.status()).toBe(200);
    expect(poster.headers()["cache-control"]).toBe("public, max-age=604800");
    expect((await request.head("/landing/sand-800.avif")).headers()["cache-control"]).toBe("public, max-age=604800");
    const missing = await request.get("/landing/no-such-picture.avif");
    expect(missing.status()).toBe(404);
    expect(missing.headers()["cache-control"]).not.toContain("max-age=604800");
    const html = await (await request.get("/")).text();
    const js = /\/assets\/[^"]+\.js/.exec(html)?.[0];
    expect(js).toBeTruthy();
    expect((await request.head(js!)).headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
  });
});
