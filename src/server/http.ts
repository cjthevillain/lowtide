import "@tanstack/react-start/server-only";
import { API_ERROR_STATUS, ApiErrorBody, type ApiError } from "@/contracts";

/** A JSON response. API payloads are never cached by shared caches. */
export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

/** A contract-valid error response (`{ error }`) with the status for its code. Validated before it is sent. */
export function apiError(error: ApiError): Response {
  const body = ApiErrorBody.parse({ error });
  const headers: Record<string, string> = {};
  if ("retryAfterSec" in error && error.retryAfterSec) headers["retry-after"] = String(error.retryAfterSec);
  return json(body, API_ERROR_STATUS[error.code], headers);
}

/**
 * A request body as text, read up to `maxBytes`: null when the Content-Length says more, or as soon as the bytes read
 * pass it (the rest is never read). A request without a body reads as "".
 */
export async function readCappedText(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
