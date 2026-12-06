import "@tanstack/react-start/server-only";
/**
 * HTTP for the Blink's routes (/actions.json and /api/actions/**): the CORS and version headers the Solana Actions spec
 * asks for, on every answer of those routes and nowhere else, and error answers a Blink client can read.
 *
 * CORS `*` is fine here: these routes are public, read-only, take no cookies and hold nothing private (percentages
 * only). Every other route keeps the browser's same-origin rule.
 */
import { ACTION_VERSION, ActionErrorBody, API_ERROR_STATUS, SOLANA_MAINNET_CAIP2, type ApiError } from "@/contracts";
import { json } from "./http";

/** The spec's CORS headers (the same values as the reference SDK's ACTIONS_CORS_HEADERS) and the version headers. */
export const ACTION_HEADERS: Readonly<Record<string, string>> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
  "access-control-allow-headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "access-control-expose-headers": "X-Action-Version, X-Blockchain-Ids",
  "x-action-version": ACTION_VERSION,
  "x-blockchain-ids": SOLANA_MAINNET_CAIP2,
};

/** The Blink's paths: /actions.json at the root, and the action API under /api/actions. */
export const isActionPath = (pathname: string) =>
  pathname === "/actions.json" || pathname === "/api/actions" || pathname.startsWith("/api/actions/");

/** A JSON answer from an action route (not cached, like every API answer). */
export function actionJson(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return json(body, status, { ...ACTION_HEADERS, ...headers });
}

/** An error answer: `{ message, error }` (the spec's ActionError plus our ApiError), with the status for its code. */
export function actionError(error: ApiError, headers: Record<string, string> = {}): Response {
  const body = ActionErrorBody.parse({ message: error.message, error });
  const extra: Record<string, string> = { ...headers };
  if ("retryAfterSec" in error && error.retryAfterSec) extra["retry-after"] = String(error.retryAfterSec);
  return actionJson(body, API_ERROR_STATUS[error.code], extra);
}

/** The CORS preflight: 200, no body, the same headers as the route's other answers, and the methods it answers. */
export function actionOptions(allow: string): Response {
  return new Response(null, { status: 200, headers: { ...ACTION_HEADERS, allow, "cache-control": "no-store" } });
}
