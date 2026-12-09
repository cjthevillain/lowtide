/**
 * The browser's one RPC question before a wallet field opens a page (src/components/app/data/known-mint.ts): is this
 * address a token's mint? Tests answer it here, never the public RPC. By default (e2e/fixtures.ts) every address is
 * "nothing there", so a wallet field opens the wallet page as it always did; a test that types a token address says so.
 */
import type { BrowserContext, Page, Route } from "@playwright/test";

const RPC = /^https:\/\/api\.mainnet-beta\.solana\.com\/?$/;
const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type",
};

/** Whether a request is the mint lookup (its getAccountInfo with the slice after a mint's 82 bytes). */
export function isMintLookup(route: Route): boolean {
  const r = route.request();
  if (!RPC.test(r.url())) return false;
  if (r.method() === "OPTIONS") return true;
  const body = r.postData() ?? "";
  return body.includes('"getAccountInfo"') && body.includes('"offset":82');
}

/** The account each address is, for the lookup: a mint, a wallet, or nothing there (null). */
export type LookupAnswer = (address: string) => "mint" | "wallet" | null;

export async function answerMintLookup(route: Route, answer: LookupAnswer) {
  const r = route.request();
  if (r.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
  const address = (JSON.parse(r.postData() ?? "{}") as { params?: [string] }).params?.[0] ?? "";
  const kind = answer(address);
  // A plain mint is 82 bytes, so the slice after them is empty; a wallet is the system program's, with no data.
  const value =
    kind === null
      ? null
      : {
          owner: kind === "mint" ? SPL_TOKEN_PROGRAM : SYSTEM_PROGRAM,
          data: ["", "base64"],
          executable: false,
          lamports: 1,
          rentEpoch: 0,
          space: kind === "mint" ? 82 : 0,
        };
  return route.fulfill({
    status: 200,
    headers: CORS,
    contentType: "application/json",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, result: { context: { slot: 1 }, value } }),
  });
}

/** Answer the lookup for this page: these addresses are mints, any other is a wallet. Returns the addresses asked. */
export async function mockMintLookup(page: Page | BrowserContext, mints: string[]): Promise<string[]> {
  const asked: string[] = [];
  await page.route(RPC, (route) => {
    if (!isMintLookup(route)) return route.fallback();
    const body = route.request().postData();
    if (body) asked.push((JSON.parse(body) as { params: [string] }).params[0]);
    return answerMintLookup(route, (a) => (mints.includes(a) ? "mint" : "wallet"));
  });
  return asked;
}
