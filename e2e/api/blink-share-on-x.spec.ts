/**
 * "Share on X" under a check's result in the Blink, on the production build: the POST answers X's post page with the
 * person's own result in the share sheet's words and their share link. A signed leak goes in; a forged or missing
 * signature is the plain sentence; a bad number is the site's question and the landing page. Percentages only: no
 * address, no amounts. TEST DATA: a leak made up for the test, signed with the run's own share secret.
 */
import type { APIRequestContext } from "@playwright/test";
import { ActionErrorBody, ActionPostResponse, type LeakFacts } from "../../src/contracts";
import { leakQuery } from "../../src/contracts/share-leak";
import { signLeak } from "../../src/engine/share-sign";
import { E2E_SHARE_SECRET } from "../support/app-data";
import { TEST_WALLET, expect, test } from "../fixtures";

test.skip(({ isMobile }) => isMobile, "API only");
test.skip(!E2E_SHARE_SECRET, "needs the share secret npm run e2e makes");

const TED: LeakFacts = { symbol: "TED", gapSharePct: 90, status: "dead", tokenPctReal: 0 };
const marks = (pct: number, example: boolean) =>
  leakQuery({ ...TED, sig: signLeak(E2E_SHARE_SECRET!, { pct, example, about: false }, TED) });

/** POSTs a share-x link like a Blink client and reads X's post page from the answer. */
async function shareX(request: APIRequestContext, path: string) {
  const r = await request.post(`/api/actions/share-x/${path}`, { data: { account: TEST_WALLET } });
  expect(r.status(), path).toBe(200);
  expect(r.headers()["access-control-allow-origin"]).toBe("*");
  const a = ActionPostResponse.parse(await r.json());
  if (a.type !== "external-link") throw new Error("expected an external link");
  const u = new URL(a.externalLink);
  expect(`${u.origin}${u.pathname}`).toBe("https://x.com/intent/post");
  expect(a.externalLink).not.toContain(TEST_WALLET);
  expect(a.externalLink).not.toMatch(/\$|USD|%24/);
  return { text: u.searchParams.get("text"), url: new URL(u.searchParams.get("url")!) };
}

test("Share on X: a signed leak goes in, a forged one is the plain sentence, a bad number the landing page", async ({
  request,
}) => {
  const signed = await shareX(request, `75?example=1&${marks(75, true)}`);
  expect(signed.text).toBe("This example basket is 75% real. TED is 90% of the missing 25%. Check yours on Lowtide.");
  expect(`${signed.url.pathname}${signed.url.search}`).toBe(`/s/75?example=1&${marks(75, true)}`);
  // The share page it links to names the same leak.
  const page = await request.get(`${signed.url.pathname}${signed.url.search}`);
  expect(page.status()).toBe(200);

  const forged = await shareX(request, `75?${marks(75, true)}`);
  expect(forged.text).toBe("My wallet is 75% real. Check yours on Lowtide.");
  expect(`${forged.url.pathname}${forged.url.search}`).toBe("/s/75");

  const bad = await shareX(request, "7x");
  expect(bad.text).toBe("What’s your wallet really worth?");
  expect(bad.url.pathname).toBe("/");

  const get = await request.get("/api/actions/share-x/75", { failOnStatusCode: false });
  expect(get.status()).toBe(405);
  expect(ActionErrorBody.parse(await get.json()).error.code).toBe("method_not_allowed");
});
