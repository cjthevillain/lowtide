const COMPRESSIBLE = /^(text\/html|application\/json|image\/svg\+xml|text\/)/i;

/** Gzip a streaming response when the client accepts it. Leaves already-encoded, tiny, bodiless or image responses alone. */
export function compressResponse(request: Request, res: Response): Response {
  const type = res.headers.get("content-type") ?? "";
  if (
    !res.body ||
    res.status === 204 ||
    res.status === 304 ||
    request.method === "HEAD" ||
    res.headers.has("content-encoding") ||
    !COMPRESSIBLE.test(type) ||
    !/\bgzip\b/i.test(request.headers.get("accept-encoding") ?? "")
  ) {
    return res;
  }
  const len = Number(res.headers.get("content-length") ?? NaN);
  if (len < 1024) return res;
  const headers = new Headers(res.headers);
  headers.set("content-encoding", "gzip");
  headers.delete("content-length");
  headers.append("vary", "Accept-Encoding");
  return new Response(res.body.pipeThrough(new CompressionStream("gzip")), {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
