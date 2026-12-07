/**
 * Serves the files in media/ (see src/contracts/media.ts) at /media/<name>, with byte ranges, from the server entry.
 *
 *  - Only the exact names in MEDIA_TYPES; nothing from the URL is joined into a path. Anything else under /media/ is a
 *    plain 404.
 *  - GET and HEAD (another method: 405 with Allow). HEAD answers the GET headers without a body.
 *  - One byte range per request: `bytes=N-M`, `bytes=N-`, `bytes=-N` answer 206 with Content-Range. A range that
 *    starts past the end, ends before it starts or asks for the last 0 bytes answers 416, with a Content-Range that
 *    names the file size. A Range header that is not one byte range (another unit, several ranges, bad syntax) is
 *    ignored and the whole file is sent, as HTTP allows. If-Range with an older validator also sends the whole file.
 *  - Accept-Ranges, Content-Type, Content-Length, a strong ETag (size and modification time) and Last-Modified on
 *    every answer; If-None-Match (first) or If-Modified-Since answer 304.
 *  - Cache: the current version's URL (?v=MEDIA_VERSION) for a year, immutable; any other URL revalidates every time.
 *  - The body streams from disk, so a range reads only its bytes and a dropped connection stops the read.
 *
 * The folder is media/ under the working directory: the repo root in `npm run dev` and in CI, /app in the image.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { MEDIA_TYPES, MEDIA_VERSION, type MediaName } from "@/contracts/media";

const PREFIX = "/media/";
const YEAR = "public, max-age=31536000, immutable";
const REVALIDATE = "public, max-age=0, must-revalidate";

export function mediaDir(cwd = process.cwd()): string {
  return path.resolve(cwd, "media");
}

const isMediaName = (name: string): name is MediaName => Object.prototype.hasOwnProperty.call(MEDIA_TYPES, name);

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(text, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

export type ByteRange = { start: number; end: number };

/**
 * One byte range from a Range header, for a file of `size` bytes: the range (end inclusive), "unsatisfiable" (416),
 * or null when the header is not one byte range (ignore it, send the whole file).
 */
export function parseRange(header: string, size: number): ByteRange | "unsatisfiable" | null {
  const m = /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(header);
  if (!m) return null;
  const [, a = "", b = ""] = m;
  if (a === "" && b === "") return null;
  if (a === "") {
    const n = Number(b);
    if (!Number.isSafeInteger(n) || n === 0 || size === 0) return "unsatisfiable";
    return { start: Math.max(0, size - n), end: size - 1 };
  }
  const start = Number(a);
  const end = b === "" ? size - 1 : Number(b);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return "unsatisfiable";
  if (start >= size || end < start) return "unsatisfiable";
  return { start, end: Math.min(end, size - 1) };
}

/** Weak comparison of an If-None-Match list with our ETag. */
function noneMatch(header: string, etag: string): boolean {
  const bare = (t: string) => t.trim().replace(/^W\//, "");
  return header.split(",").some((t) => t.trim() === "*" || bare(t) === bare(etag));
}

/** The response for a /media/ request, or null when the path is not under /media/. */
export async function mediaResponse(request: Request, dir = mediaDir()): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith(PREFIX)) return null;
  const name = url.pathname.slice(PREFIX.length);
  if (!isMediaName(name)) return plain(404, "Not found");
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return plain(405, "Method not allowed", { allow: "GET, HEAD" });

  const file = path.join(dir, name);
  let size: number;
  let mtime: Date;
  try {
    const s = await stat(file);
    if (!s.isFile()) return plain(404, "Not found");
    size = s.size;
    mtime = s.mtime;
  } catch {
    return plain(404, "Not found");
  }

  const etag = `"${size.toString(16)}-${Math.floor(mtime.getTime()).toString(16)}"`;
  const lastModified = mtime.toUTCString();
  const headers = new Headers({
    "accept-ranges": "bytes",
    "content-type": MEDIA_TYPES[name],
    etag,
    "last-modified": lastModified,
    "cache-control": url.searchParams.get("v") === String(MEDIA_VERSION) ? YEAR : REVALIDATE,
  });

  const inm = request.headers.get("if-none-match");
  const ims = request.headers.get("if-modified-since");
  const unchanged =
    inm !== null
      ? noneMatch(inm, etag)
      : ims !== null && Math.floor(mtime.getTime() / 1000) <= Math.floor(Date.parse(ims) / 1000);
  if (unchanged) {
    headers.delete("content-type");
    return new Response(null, { status: 304, headers });
  }

  let range: ByteRange | "unsatisfiable" | null = null;
  const rangeHeader = request.headers.get("range");
  if (method === "GET" && rangeHeader !== null) {
    const ifRange = request.headers.get("if-range");
    const current = ifRange === null || ifRange.trim() === etag || ifRange.trim() === lastModified;
    if (current) range = parseRange(rangeHeader, size);
  }
  if (range === "unsatisfiable") {
    headers.set("content-range", `bytes */${size}`);
    headers.set("cache-control", "no-store");
    headers.delete("content-type");
    headers.set("content-length", "0");
    return new Response(null, { status: 416, headers });
  }

  const { start, end } = range ?? { start: 0, end: size - 1 };
  const length = size === 0 ? 0 : end - start + 1;
  headers.set("content-length", String(length));
  if (range) headers.set("content-range", `bytes ${start}-${end}/${size}`);
  const status = range ? 206 : 200;
  if (method === "HEAD" || length === 0) return new Response(null, { status, headers });
  const body = Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers });
}
