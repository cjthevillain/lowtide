import "@tanstack/react-start/server-only";
/**
 * The Blink (Solana Actions, spec v2.4). In a client that shows Blinks, a shared result ("/s/72") lets a friend check
 * their own wallet right inside the post. Read-only: nothing to sign, no transaction, no fee. A bonus on top of the
 * share page: everywhere else the same link opens /s/72, and a browser that opens an action URL itself is sent there.
 *
 *   GET  /actions.json                 the rules that map site pages to the action API (see ACTIONS_JSON)
 *   GET  /api/actions/share/$pct       a shared result: "My wallet is 72% real. What's yours?" (same facts, marks and
 *                                      signed leak as /s/$pct; a bad number gets the neutral action, a bad leak the
 *                                      plain one, never an error)
 *   GET  /api/actions/check            the neutral action: "What's your wallet really worth?"
 *   POST /api/actions/check[?address=] checks the typed address, or else the connected wallet (`account`), with the
 *                                      real engine, and answers the next action inline: "This wallet is 54% real",
 *                                      what that means, its biggest leak, the token count and the time (the share
 *                                      payload's facts: percentages and at most one symbol)
 *   POST /api/actions/report?address=  the link to the full report (/w/<address>), for the client to open
 *   POST /api/actions/share-x/$pct     a post on X of the person's own result (same facts as /s/$pct): see
 *                                      actions-share-x.ts. Linked only from a check of the connected wallet or of
 *                                      the example basket: a typed address may not be theirs.
 *
 * Icons are the square cards (/api/og/share-square/$pct, /api/og/site-square): Blink clients show the image square.
 *
 * This file holds the GET actions and the links; the POSTs are in actions-check.ts and actions-share-x.ts, the CORS
 * and version headers, the origin and the body in actions-http.ts. Nothing logs or answers an address in words; the
 * address only travels in the links of the person's own result (the report link and "Check again").
 */
import {
  ActionGetResponse,
  type ActionParameter,
  ActionsJson,
  COINGECKO_ATTRIBUTION_TEXT,
  type LinkedAction,
  parseSharePct,
  type ShareFacts,
  shareHeadline,
  shareHref,
  shareLeakSentence,
} from "@/contracts";
import { actionJson, originOf } from "./actions-http";
import { queryOf, trustedShareFacts } from "./share-facts";

export const ACTION_ROUTES = {
  share: "/api/actions/share",
  check: "/api/actions/check",
  report: "/api/actions/report",
  shareX: "/api/actions/share-x",
} as const;

/** The methods each Blink route answers (its Allow list; a unit test checks it against the route tree). */
export const ACTION_ALLOW = {
  actionsJson: "GET, HEAD, OPTIONS",
  share: "GET, HEAD, OPTIONS",
  check: "GET, HEAD, POST, OPTIONS",
  report: "POST, OPTIONS",
  shareX: "POST, OPTIONS",
} as const;

/**
 * /actions.json: a shared result's page maps to its action; the landing page to the neutral action; the action URLs to
 * themselves. Query strings carry over (the spec), so "/s/100?about=1" keeps its mark.
 */
export const ACTIONS_JSON: ActionsJson = {
  rules: [
    { pathPattern: "/s/*", apiPath: `${ACTION_ROUTES.share}/*` },
    { pathPattern: "/", apiPath: ACTION_ROUTES.check },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export const CREDIT = `${COINGECKO_ATTRIBUTION_TEXT}.`;
/** The square cards (1080 x 1080): the share card for a number, the site card otherwise. */
export const SHARE_ICON = "/api/og/share-square/";
export const SITE_ICON = "/api/og/site-square";
const HOW = "CoinGecko prices against live Jupiter sell quotes, token by token. Read-only: nothing to sign.";

/** The address field. The client checks the pattern first; the server checks again with the address rules. */
export const ADDRESS_FIELD: ActionParameter = {
  type: "text",
  name: "address",
  label: "Any Solana address",
  required: true,
  pattern: "^[1-9A-HJ-NP-Za-km-z]{32,44}$",
  patternDescription: "A Solana address: 32 to 44 letters and numbers.",
};

// ---------------------------------------------------------------- links

const checkMine = (o: string): LinkedAction => ({
  type: "post",
  href: `${o}${ACTION_ROUTES.check}`,
  label: "Check my wallet",
});
export const checkAny = (o: string): LinkedAction => ({
  type: "post",
  href: `${o}${ACTION_ROUTES.check}?address={address}`,
  label: "Check",
  parameters: [ADDRESS_FIELD],
});
export const openReport = (o: string, address: string, label = "Open the full report"): LinkedAction => ({
  type: "external-link",
  href: `${o}${ACTION_ROUTES.report}?address=${encodeURIComponent(address)}`,
  label,
});
/** The same facts and signed leak as the person's own /s/ link, as a post on X. */
export const shareOnX = (o: string, f: ShareFacts): LinkedAction => ({
  type: "external-link",
  href: `${o}${shareHref(f, `${ACTION_ROUTES.shareX}/`)}`,
  label: "Share on X",
});
export const checkAgain = (o: string, address: string): LinkedAction => ({
  type: "post",
  href: `${o}${ACTION_ROUTES.check}?address=${encodeURIComponent(address)}`,
  label: "Check again",
});

// ---------------------------------------------------------------- GET

/** The neutral action: no shared number, the same two ways to check. */
export function neutralAction(origin: string): ActionGetResponse {
  return ActionGetResponse.parse({
    type: "action",
    icon: `${origin}${SITE_ICON}`,
    title: "What’s your wallet really worth?",
    description: `A price isn’t a payout. See what your Solana wallet would really pay out if sold now: ${HOW} ${CREDIT}`,
    label: "Check my wallet",
    links: { actions: [checkMine(origin), checkAny(origin)] },
  });
}

/** What a shared link shared, and what it did not. */
function sharedWords(f: ShareFacts): string {
  if (f.example) return "This is Lowtide’s example basket, with live prices and quotes.";
  if (!shareLeakSentence(f)) return "Only the percentage was shared: no amounts, no address.";
  return f.leak?.symbol
    ? "Only percentages and one token were shared: no amounts, no address."
    : "Only percentages were shared: no amounts, no address.";
}

/**
 * A shared result, from the same facts as /s/$pct (the number, its two marks and the biggest leak when its signature
 * checks out); a bad number is the neutral action, a bad leak the plain one.
 */
export function shareAction(pctRaw: string, query: URLSearchParams, origin: string): ActionGetResponse {
  const pct = parseSharePct(pctRaw);
  if (pct === null) return neutralAction(origin);
  const facts = trustedShareFacts(pct, queryOf(query));
  const leak = shareLeakSentence(facts);
  const lag = facts.about ? " A sale beat the screen price, so it shows as about 100%." : "";
  return ActionGetResponse.parse({
    type: "action",
    icon: `${origin}${shareHref(facts, SHARE_ICON)}`,
    title: `${shareHeadline(facts)} What’s yours?`,
    description: `${leak ? `${leak} ` : ""}${sharedWords(facts)}${lag} Check your own wallet the same way: ${HOW} ${CREDIT}`,
    label: "Check my wallet",
    links: { actions: [checkMine(origin), checkAny(origin)] },
  });
}

export const getActionsJson = (): Response => actionJson(ActionsJson.parse(ACTIONS_JSON));
/**
 * A browser that opens an action URL itself (a top-level navigation, which Blink clients never make: they fetch) goes
 * to the page it stands for: the share page for a good number (marks kept), else the landing page.
 */
const isNavigation = (request: Request) => request.headers.get("sec-fetch-mode") === "navigate";
const toPage = (location: string) =>
  new Response(null, { status: 302, headers: { location, "cache-control": "no-store" } });

export function getShareAction(pct: string, request: Request): Response {
  const query = new URL(request.url).searchParams;
  if (isNavigation(request)) {
    const n = parseSharePct(pct);
    return toPage(n === null ? "/" : shareHref(trustedShareFacts(n, queryOf(query))));
  }
  return actionJson(shareAction(pct, query, originOf(request)));
}
export const getCheckAction = (request: Request): Response =>
  isNavigation(request) ? toPage("/") : actionJson(neutralAction(originOf(request)));
