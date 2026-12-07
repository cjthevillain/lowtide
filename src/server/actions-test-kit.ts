/**
 * Shared helpers for the Blink's tests: requests, stand-in deps, and checks on what a Blink shows.
 */
import { expect } from "vitest";
import { ActionErrorBody, ActionPostResponse, type WalletReport } from "@/contracts";
import type { Engine } from "@/engine/engine";
// @ts-expect-error plain .mjs helper without types
import { COPY } from "../../scripts/ci/copy-rules.mjs";
import type { ActionDeps } from "./actions-check";
import { ACTION_HEADERS } from "./actions-http";
import { IpRateLimiter } from "./rate-limit";

export const O = "http://lowtide.test";
export const OTHER = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"; // a token mint: any valid public key will do for the typed field
const copyRules = COPY as [RegExp, string][];

export const get = (path: string, headers: Record<string, string> = {}) => new Request(`${O}${path}`, { headers });
export const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${O}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

export const roomy = () => new IpRateLimiter({ capacity: 1000, refillPerSec: 1 });
/**
 * Deps with a stand-in engine (or a real one) and generous limits unless a test says otherwise. `startsWork`: whether
 * the engine says a check would start upstream calls (true: nothing cached).
 */
export function deps(
  wallet: Pick<Engine, "wallet">["wallet"],
  { startsWork = true, ...over }: Partial<ActionDeps> & { startsWork?: boolean } = {},
): ActionDeps {
  return {
    engine: () => ({ wallet, startsWork: () => startsWork }),
    requests: roomy(),
    work: roomy(),
    deadlineMs: 2_000,
    settleMs: 1_500,
    ...over,
  };
}
export const answers = (report: WalletReport) => deps(async () => ({ ok: true, value: report }));

export function expectActionHeaders(r: Response) {
  for (const [k, v] of Object.entries(ACTION_HEADERS)) expect(r.headers.get(k), k).toBe(v);
  expect(r.headers.get("cache-control")).toBe("no-store");
}
/** Every word a Blink shows: titles, descriptions, labels, field labels, messages. */
export function shownText(x: unknown, out: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => shownText(v, out));
  else if (x && typeof x === "object")
    for (const [k, v] of Object.entries(x)) {
      if (typeof v === "string" && ["title", "description", "label", "message", "patternDescription"].includes(k))
        out.push(v);
      else shownText(v, out);
    }
  return out;
}
export function expectPlainCopy(x: unknown) {
  const text = shownText(x);
  expect(text.length).toBeGreaterThan(0);
  for (const s of text) for (const [re, why] of copyRules) expect(re.test(s), `${why}: ${s}`).toBe(false);
}
export async function nextAction(r: Response) {
  expect(r.status).toBe(200);
  expectActionHeaders(r);
  const body = ActionPostResponse.parse(await r.json());
  if (body.type !== "post") throw new Error("expected a post answer");
  return { body, action: body.links.next.action };
}
export async function errorOf(r: Response, status: number) {
  expect(r.status).toBe(status);
  expectActionHeaders(r);
  return ActionErrorBody.parse(await r.json());
}
