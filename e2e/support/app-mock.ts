/**
 * Route mocks for the app screen tests: the browser's /api calls answer with TEST DATA from app-data.ts (or an
 * error body, or a dropped connection). The server is never asked, so the tests run offline against the build.
 *
 * Every answer is checked against the contract for its URL (mock-contracts.ts) before the browser sees it. One that
 * breaks it fails the test with the schema's issues, and the browser gets a dropped connection instead.
 */
import type { Page, Route } from "@playwright/test";
import { contractIssues, contractMessage } from "./mock-contracts";

export type Reply = { status: number; body: unknown } | "network" | "hang";
const ok = (body: unknown): Reply => ({ status: 200, body });

async function answer(route: Route, reply: Reply, delayMs: number) {
  if (reply === "hang") return; // leave the request open: the loading state stays on screen
  if (reply !== "network") {
    const url = route.request().url();
    const issues = contractIssues(url, reply.status, reply.body);
    if (issues.length) {
      const message = contractMessage(url, reply.status, issues);
      await route.abort("failed");
      throw new Error(message);
    }
  }
  if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
  if (reply === "network") return route.abort("internetdisconnected");
  return route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
}

const asReply = (v: unknown): Reply =>
  v === "network" || v === "hang"
    ? v
    : v && typeof v === "object" && "status" in v && "body" in v
      ? (v as Reply)
      : ok(v);

const walletUrl = (address: string) => new RegExp(`/api/wallet/${address}(\\?.*)?$`);

/** GET /api/wallet/<address>, and its polls (?snapshot=...). */
export async function mockWallet(page: Page, address: string, payload: unknown, delayMs = 0) {
  await page.route(walletUrl(address), (route) => answer(route, asReply(payload), delayMs));
}

/**
 * GET /api/wallet/<address> answered in turn: the first call gets replies[0], the next replies[1]... and the last reply
 * repeats. Returns the URLs asked for (to check the polls carry ?snapshot=).
 */
export async function mockWalletSequence(
  page: Page,
  address: string,
  replies: unknown[],
  delayMs = 0,
): Promise<string[]> {
  const urls: string[] = [];
  await page.route(walletUrl(address), (route) => {
    urls.push(route.request().url());
    return answer(route, asReply(replies[Math.min(urls.length - 1, replies.length - 1)]), delayMs);
  });
  return urls;
}

/** GET /api/token/<mint>?address=... */
export async function mockToken(page: Page, mint: string, payload: unknown, delayMs = 0) {
  await page.route(`**/api/token/${mint}?*`, (route) => answer(route, asReply(payload), delayMs));
}

/** GET /api/check?mint=&usd= (any amount). Returns the URLs asked for. */
export async function mockCheck(
  page: Page,
  payload: unknown | ((usd: number, mint: string) => unknown),
  delayMs = 0,
): Promise<string[]> {
  const urls: string[] = [];
  await page.route("**/api/check?*", (route) => {
    const url = new URL(route.request().url());
    urls.push(url.pathname + url.search);
    const usd = Number(url.searchParams.get("usd"));
    const mint = url.searchParams.get("mint") ?? "";
    return answer(
      route,
      asReply(typeof payload === "function" ? (payload as (u: number, m: string) => unknown)(usd, mint) : payload),
      delayMs,
    );
  });
  return urls;
}

/** GET /api/market-lists (Check's starting screen). Returns the number of calls so far (a getter). */
export async function mockMarketLists(page: Page, payload: unknown, delayMs = 0): Promise<() => number> {
  let calls = 0;
  await page.route(/\/api\/market-lists$/, (route) => {
    calls += 1;
    return answer(route, asReply(payload), delayMs);
  });
  return () => calls;
}

/** GET /api/token-info/<mint>. Returns the number of calls so far (a getter). */
export async function mockTokenInfo(
  page: Page,
  mint: string,
  payload: unknown | (() => unknown),
  delayMs = 0,
): Promise<() => number> {
  let calls = 0;
  await page.route(new RegExp(`/api/token-info/${mint}$`), (route) => {
    calls += 1;
    return answer(route, asReply(typeof payload === "function" ? (payload as () => unknown)() : payload), delayMs);
  });
  return () => calls;
}
