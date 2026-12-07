import "@tanstack/react-start/server-only";
/**
 * POST /api/actions/share-x/$pct: "Share on X" under a check's result in the Blink. It answers a link to X's post
 * page with the person's own result, worded as the share sheet words it, and their share link.
 *
 * The facts are the share link's own (parseSharePct, the marks, and the biggest leak only when its signature checks
 * out), so the post says exactly what /s/$pct shows: percentages and at most one public symbol, never an amount or an
 * address. It reads no wallet and needs no address. A forged or missing signature gives the plain sentence; a bad
 * number gives the site's own question and the landing page. Never an error for a bad link.
 */
import { ActionPostResponse, parseSharePct, type ShareFacts, shareHref, shareSentences } from "@/contracts";
import { actionError, actionJson, INTERNAL, originOf, readBody } from "./actions-http";
import { apiDeps, TOO_MANY } from "./api";
import { clientIp, type IpRateLimiter } from "./rate-limit";
import { queryOf, trustedShareFacts } from "./share-facts";

/** X's page for a new post, with the words and the link filled in. */
export const X_POST_INTENT = "https://x.com/intent/post";

/** The words and the link to post: the share sheet's text without its link, and the share page with the same facts. */
export function sharePost(pctRaw: string, query: URLSearchParams, origin: string): { text: string; url: string } {
  const pct = parseSharePct(pctRaw);
  if (pct === null) return { text: "What’s your wallet really worth?", url: `${origin}/` };
  const facts: ShareFacts = trustedShareFacts(pct, queryOf(query));
  return { text: `${shareSentences(facts)} Check yours on Lowtide.`, url: `${origin}${shareHref(facts)}` };
}

/** The X post page's URL for these words and link. */
export const xIntentUrl = ({ text, url }: { text: string; url: string }): string =>
  `${X_POST_INTENT}?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;

/** POST /api/actions/share-x/$pct: the X post page for this result, for the client to open. */
export async function postShareX(
  pct: string,
  request: Request,
  d: { requests: IpRateLimiter } = apiDeps(),
): Promise<Response> {
  try {
    const body = await readBody(request);
    if (!body.ok) return actionError(body.error);
    const wait = d.requests.take(clientIp(request));
    if (wait) return actionError({ code: "rate_limited", message: TOO_MANY, retryAfterSec: wait });
    const post = sharePost(pct, new URL(request.url).searchParams, originOf(request));
    return actionJson(ActionPostResponse.parse({ type: "external-link", externalLink: xIntentUrl(post) }));
  } catch (e) {
    console.error("[blink] share link failed:", (e as Error)?.name ?? "error");
    return actionError(INTERNAL);
  }
}
