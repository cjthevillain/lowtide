/**
 * The contract every mocked /api answer must meet, chosen from the request's URL. A 2xx answer is parsed with the
 * route's payload schema; any other status must carry the error envelope with the status that error code is sent
 * with. app-mock.ts checks each answer here before the browser sees it, so the screens are only tested on input
 * the server could really send.
 */
import type { z } from "zod";
import {
  API_ERROR_STATUS,
  ApiErrorBody,
  MarketLists,
  RoundTripCheck,
  TokenDetail,
  TokenInfo,
  WalletReport,
} from "../../src/contracts";

const ROUTES: [RegExp, string, z.ZodType][] = [
  [/^\/api\/wallet\/[^/]+$/, "WalletReport", WalletReport],
  [/^\/api\/token\/[^/]+$/, "TokenDetail", TokenDetail],
  [/^\/api\/token-info\/[^/]+$/, "TokenInfo", TokenInfo],
  [/^\/api\/check$/, "RoundTripCheck", RoundTripCheck],
  [/^\/api\/market-lists$/, "MarketLists", MarketLists],
];

const listIssues = (error: z.ZodError) =>
  error.issues.slice(0, 8).map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`);

/** The name of the payload schema for this URL, or null for a path no mock helper answers. */
export function contractNameFor(url: string): string | null {
  const { pathname } = new URL(url, "http://localhost");
  return ROUTES.find(([re]) => re.test(pathname))?.[1] ?? null;
}

/**
 * The ways a mocked answer breaks its contract (empty when it is valid). A URL no schema covers is itself a problem,
 * so a new mock helper cannot skip the check by accident.
 */
export function contractIssues(url: string, status: number, body: unknown): string[] {
  const { pathname } = new URL(url, "http://localhost");
  if (status < 200 || status >= 300) {
    const parsed = ApiErrorBody.safeParse(body);
    if (!parsed.success) return listIssues(parsed.error);
    const want = API_ERROR_STATUS[parsed.data.error.code];
    return status === want ? [] : [`status ${status}: the "${parsed.data.error.code}" error is sent with ${want}`];
  }
  const route = ROUTES.find(([re]) => re.test(pathname));
  if (!route) return [`no contract for ${pathname}`];
  const parsed = route[2].safeParse(body);
  return parsed.success ? [] : listIssues(parsed.error);
}

/** One readable line for a failed check: the route, the schema and the first issues. */
export function contractMessage(url: string, status: number, issues: string[]): string {
  const { pathname } = new URL(url, "http://localhost");
  const schema = status >= 200 && status < 300 ? (contractNameFor(url) ?? "a payload schema") : "ApiErrorBody";
  return `Mocked ${pathname} (${status}) breaks the ${schema} contract:\n  ${issues.join("\n  ")}`;
}
