import "@tanstack/react-start/server-only";
/**
 * The Blink (Solana Actions, spec v2.4). In a client that shows Blinks, a shared result ("/s/72") lets a friend check
 * their own wallet right inside the post. Read-only: nothing to sign, no transaction, no fee. A bonus on top of the
 * share page: everywhere else the same link opens /s/72, and a browser that opens an action URL itself is sent there.
 *
 *   GET  /actions.json                 the rules that map site pages to the action API (see ACTIONS_JSON)
 *   GET  /api/actions/share/$pct       a shared result: "My wallet is 72% real. What's yours?" (same facts and marks
 *                                      as /s/$pct; a bad number gets the neutral action, never an error)
 *   GET  /api/actions/check            the neutral action: "What's your wallet really worth?"
 *   POST /api/actions/check[?address=] checks the typed address, or else the connected wallet (`account`), with the
 *                                      real engine, and answers the next action inline: "This wallet is 54% real",
 *                                      the token count and the time (percentage only, like SharePayload)
 *   POST /api/actions/report?address=  the link to the full report (/w/<address>), for the client to open
 *
 * Icons are the square cards (/api/og/share-square/$pct, /api/og/site-square): Blink clients show the image square.
 *
 * The check waits for a complete report up to BLINK_DEADLINE_MS. A report still filling in then answers "Still
 * checking. Open the full report." (the snapshot keeps going, so the report page picks it up). Unknown % real stays
 * "Not available"; a source that is down is the engine's own 503, as the spec's error body.
 *
 * Limits: each POST takes a request and, for a check, a work token from the same per-IP buckets as the data API
 * (each check may start upstream calls). Bodies are JSON, at most ACTION_BODY_MAX_BYTES. The CORS and version headers
 * come from actions-http.ts. Nothing here logs or answers an address in words; the address only travels in the links
 * of the person's own result (the report link and "Check again").
 */
import {
  ActionGetResponse,
  ActionPostRequest,
  ActionPostResponse,
  ActionsJson,
  COINGECKO_ATTRIBUTION_TEXT,
  WalletAddress,
  type ActionParameter,
  type ApiError,
  type BlinkAction,
  type LinkedAction,
  type WalletReport,
} from "@/contracts";
import {
  parseShareMarks,
  parseSharePct,
  shareHeadline,
  shareHref,
  sharePctLabel,
  type ShareFacts,
} from "@/components/landing/share-pct";
import type { Engine } from "@/engine/engine";
import { sharePayloadOf } from "@/engine/report";
import { formatUtc } from "@/lib/format";
import { actionError, actionJson } from "./actions-http";
import { apiDeps, NOT_A_SOLANA_ADDRESS, TOO_MANY } from "./api";
import { clientIp, type IpRateLimiter } from "./rate-limit";

/**
 * How long a check may take before it answers "Still checking": under a 10 s request limit, which some proxies and
 * hosts have, and long enough for a typical cold wallet (0.6 to 1.3 s measured; six at once up to 12 s).
 */
export const BLINK_DEADLINE_MS = 8_000;
/** The engine's own wait for every quote (a little under the deadline, so a report that is nearly done still comes back). */
export const BLINK_SETTLE_MS = 7_500;
export const ACTION_BODY_MAX_BYTES = 8 * 1024;

export const ACTION_ROUTES = {
  share: "/api/actions/share",
  check: "/api/actions/check",
  report: "/api/actions/report",
} as const;

/** The methods each Blink route answers (its Allow list; a unit test checks it against the route tree). */
export const ACTION_ALLOW = {
  actionsJson: "GET, HEAD, OPTIONS",
  share: "GET, HEAD, OPTIONS",
  check: "GET, HEAD, POST, OPTIONS",
  report: "POST, OPTIONS",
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

const CREDIT = `${COINGECKO_ATTRIBUTION_TEXT}.`;
/** The square cards (1080 x 1080): the share card for a number, the site card otherwise. */
const SHARE_ICON = "/api/og/share-square/";
const SITE_ICON = "/api/og/site-square";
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

// ---------------------------------------------------------------- origin

const first = (v: string | null) => v?.split(",")[0]?.trim() || undefined;
const HOST = /^[A-Za-z0-9.-]{1,253}(?::\d{1,5})?$/;

/**
 * The site's origin for absolute links (the spec wants an absolute icon; absolute links work in every client).
 * VITE_SITE_URL wins when set (production); else the request, honouring a proxy's x-forwarded-proto and -host, like
 * siteOrigin() for the share page's meta tags. A host that is not a plain host name is ignored.
 */
export function originOf(request: Request, configured: string | undefined = import.meta.env.VITE_SITE_URL): string {
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      /* fall through to the request */
    }
  }
  const url = new URL(request.url);
  const proto = first(request.headers.get("x-forwarded-proto")) ?? url.protocol.replace(":", "");
  const fwdHost = first(request.headers.get("x-forwarded-host"));
  const host = fwdHost && HOST.test(fwdHost) ? fwdHost : url.host;
  return `${proto === "https" ? "https" : "http"}://${host}`;
}

// ---------------------------------------------------------------- links

const checkMine = (o: string): LinkedAction => ({
  type: "post",
  href: `${o}${ACTION_ROUTES.check}`,
  label: "Check my wallet",
});
const checkAny = (o: string): LinkedAction => ({
  type: "post",
  href: `${o}${ACTION_ROUTES.check}?address={address}`,
  label: "Check",
  parameters: [ADDRESS_FIELD],
});
const openReport = (o: string, address: string): LinkedAction => ({
  type: "external-link",
  href: `${o}${ACTION_ROUTES.report}?address=${encodeURIComponent(address)}`,
  label: "Open the full report",
});
const checkAgain = (o: string, address: string): LinkedAction => ({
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

/** A shared result, from the same facts as /s/$pct (the number and its two marks); a bad number is the neutral action. */
export function shareAction(pctRaw: string, query: URLSearchParams, origin: string): ActionGetResponse {
  const pct = parseSharePct(pctRaw);
  if (pct === null) return neutralAction(origin);
  const facts: ShareFacts = { pct, ...parseShareMarks(pct, Object.fromEntries(query)) };
  const shared = facts.example
    ? "This is Lowtide’s example basket, with live prices and quotes."
    : "Only the percentage was shared: no amounts, no address.";
  const lag = facts.about ? " A sale beat the screen price, so it shows as about 100%." : "";
  return ActionGetResponse.parse({
    type: "action",
    icon: `${origin}${shareHref(facts, SHARE_ICON)}`,
    title: `${shareHeadline(facts)} What’s yours?`,
    description: `${shared}${lag} Check your own wallet the same way: ${HOW} ${CREDIT}`,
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
    return toPage(n === null ? "/" : shareHref({ pct: n, ...parseShareMarks(n, Object.fromEntries(query)) }));
  }
  return actionJson(shareAction(pct, query, originOf(request)));
}
export const getCheckAction = (request: Request): Response =>
  isNavigation(request) ? toPage("/") : actionJson(neutralAction(originOf(request)));

// ---------------------------------------------------------------- POST

type WalletSource = Pick<Engine, "wallet">;
export type ActionDeps = {
  engine: () => WalletSource;
  requests: IpRateLimiter;
  work: IpRateLimiter;
  deadlineMs: number;
  settleMs: number;
};

let shared: ActionDeps | null = null;
function deps(): ActionDeps {
  shared ??= { ...apiDeps(), deadlineMs: BLINK_DEADLINE_MS, settleMs: BLINK_SETTLE_MS };
  return shared;
}

const invalid = (message: string, path: string, issue: string): ApiError => ({
  code: "invalid_request",
  message,
  issues: [{ path, message: issue }],
});
const INTERNAL: ApiError = {
  code: "internal",
  message: "Something went wrong on our side. Try again.",
  requestId: null,
};

/** The POST body: JSON, at most ACTION_BODY_MAX_BYTES; an empty body counts as `{}`. */
async function readBody(
  request: Request,
): Promise<{ ok: true; body: ActionPostRequest } | { ok: false; error: ApiError }> {
  const tooBig = {
    ok: false as const,
    error: invalid("That request is too big.", "(body)", `at most ${ACTION_BODY_MAX_BYTES} bytes`),
  };
  if (Number(request.headers.get("content-length") ?? 0) > ACTION_BODY_MAX_BYTES) return tooBig;
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > ACTION_BODY_MAX_BYTES) {
        await reader.cancel().catch(() => {});
        return tooBig;
      }
      chunks.push(value);
    }
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return { ok: true, body: {} };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: invalid("Send the body as JSON.", "(body)", "not valid JSON") };
  }
  const p = ActionPostRequest.safeParse(raw);
  if (!p.success)
    return {
      ok: false,
      error: invalid(
        "Send the body as JSON with your account.",
        p.error.issues[0]?.path.join(".") || "(body)",
        p.error.issues[0]?.message ?? "not an action request",
      ),
    };
  return { ok: true, body: p.data };
}

/**
 * Which address to check: the typed one (the link's `?address=`, or `data.address` from clients that send fields in
 * the body; an unfilled "{address}" counts as none), else the connected wallet (`account`).
 */
function addressOf(url: URL, body: ActionPostRequest): { address: string; field: "address" | "account" } | null {
  const data = body.data?.address;
  const typed = [url.searchParams.get("address"), typeof data === "string" ? data : null]
    .map((v) => v?.trim())
    .find((v) => v && v !== "{address}");
  if (typed) return { address: typed, field: "address" };
  const account = body.account?.trim();
  return account ? { address: account, field: "account" } : null;
}

/** The body and the address, checked; or the error answer. */
async function who(request: Request): Promise<{ ok: true; address: string } | { ok: false; error: ApiError }> {
  const body = await readBody(request);
  if (!body.ok) return body;
  const found = addressOf(new URL(request.url), body.body);
  if (!found)
    return { ok: false, error: invalid("Connect a wallet, or paste any Solana address.", "account", "required") };
  if (!WalletAddress.safeParse(found.address).success)
    return { ok: false, error: { code: "invalid_address", message: NOT_A_SOLANA_ADDRESS, field: found.field } };
  return { ok: true, address: found.address };
}

/** The promise's value, or 'late' after `ms`. A late failure is dropped (the engine answers it to nobody). */
async function withDeadline<T>(p: Promise<T>, ms: number): Promise<T | "late"> {
  p.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), ms);
  });
  try {
    return await Promise.race([p, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** "This wallet is 54% real": percentage, token count and time only (the share payload's facts). */
function resultAction(origin: string, address: string, report: WalletReport): BlinkAction {
  const subject = report.example ? "This example basket" : "This wallet";
  const share = report.share ?? sharePayloadOf(report);
  const links = { actions: [openReport(origin, address), checkAny(origin)] };
  if (!share) {
    const p = report.totals.pctReal;
    const why = p.value === null && p.note ? p.note : "Its tokens could not be priced and quoted just now.";
    return {
      type: "action",
      icon: `${origin}${SITE_ICON}`,
      title: `${subject}’s % real: Not available`,
      description: `${why} Open the full report to see each token. ${CREDIT}`,
      label: "Open the full report",
      links,
    };
  }
  const facts: ShareFacts = {
    pct: share.pctReal,
    example: share.example,
    about: share.priceLag && share.pctReal === 100,
  };
  const tokens = `${share.tokenCount} ${share.tokenCount === 1 ? "token" : "tokens"}`;
  const description = [
    `${tokens}, checked ${formatUtc(share.snapshotAt)}.`,
    "How much of its value on screen would really pay out if sold now.",
    facts.about ? "A sale beat the screen price, so it shows as about 100%." : null,
    share.example ? "Example basket, live prices and quotes." : null,
    CREDIT,
  ];
  return {
    type: "action",
    icon: `${origin}${shareHref(facts, SHARE_ICON)}`,
    title: `${subject} is ${sharePctLabel(facts)}% real`,
    description: description.filter(Boolean).join(" "),
    label: "Open the full report",
    links,
  };
}

/** The report is not complete by the deadline: say so plainly; the full report picks up the same snapshot. */
function stillChecking(origin: string, address: string): BlinkAction {
  return {
    type: "action",
    icon: `${origin}${SITE_ICON}`,
    title: "Still checking",
    description: `Still checking. Open the full report to see each token as its quote comes in. ${CREDIT}`,
    label: "Open the full report",
    links: { actions: [openReport(origin, address), checkAgain(origin, address)] },
  };
}

/** The next action for a check: the result, "Not available", or "Still checking". */
export function checkNext(origin: string, address: string, report: WalletReport | null): ActionPostResponse {
  const action =
    report && report.progress.complete ? resultAction(origin, address, report) : stillChecking(origin, address);
  return ActionPostResponse.parse({
    type: "post",
    message: action.title.endsWith(".") ? action.title : `${action.title}.`,
    links: { next: { type: "inline", action } },
  });
}

/** POST /api/actions/check[?address=]: the real engine for that address, as the next action. */
export async function postCheck(request: Request, d: ActionDeps = deps()): Promise<Response> {
  try {
    const w = await who(request);
    if (!w.ok) return actionError(w.error);
    const ip = clientIp(request);
    const wait = d.requests.take(ip) || d.work.take(ip);
    if (wait) return actionError({ code: "rate_limited", message: TOO_MANY, retryAfterSec: wait });
    // A token mint or a token account is not a wallet: the engine's 422 says which, in the Blink's words.
    const got = await withDeadline(d.engine().wallet(w.address, { waitMs: d.settleMs }), d.deadlineMs);
    if (got !== "late" && !got.ok) return actionError(got.error);
    return actionJson(checkNext(originOf(request), w.address, got === "late" ? null : got.value));
  } catch (e) {
    // Server log only: the kind of failure, never the address.
    console.error("[blink] check failed:", (e as Error)?.name ?? "error");
    return actionError(INTERNAL);
  }
}

/** POST /api/actions/report?address=: the full report's link, for the client to open. */
export async function postReport(request: Request, d: Pick<ActionDeps, "requests"> = deps()): Promise<Response> {
  try {
    const w = await who(request);
    if (!w.ok) return actionError(w.error);
    const wait = d.requests.take(clientIp(request));
    if (wait) return actionError({ code: "rate_limited", message: TOO_MANY, retryAfterSec: wait });
    return actionJson(
      ActionPostResponse.parse({
        type: "external-link",
        externalLink: `${originOf(request)}/w/${encodeURIComponent(w.address)}`,
      }),
    );
  } catch (e) {
    console.error("[blink] report link failed:", (e as Error)?.name ?? "error");
    return actionError(INTERNAL);
  }
}
