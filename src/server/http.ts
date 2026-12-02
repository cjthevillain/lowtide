import '@tanstack/react-start/server-only';
import { API_ERROR_STATUS, ApiErrorBody, type ApiError } from '@/contracts';

/** A JSON response. API payloads are never cached by shared caches. */
export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

/** A contract-valid error response (`{ error }`) with the status for its code. Validated before it is sent. */
export function apiError(error: ApiError): Response {
  const body = ApiErrorBody.parse({ error });
  const headers: Record<string, string> = {};
  if ('retryAfterSec' in error && error.retryAfterSec) headers['retry-after'] = String(error.retryAfterSec);
  return json(body, API_ERROR_STATUS[error.code], headers);
}
