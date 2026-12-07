import "@tanstack/react-start/server-only";
/**
 * The Blink's POSTs that take an address: the check (the real engine, answered inline as the next action) and the
 * full report's link.
 *
 * The check waits for a complete report up to BLINK_DEADLINE_MS. A report still filling in then answers "Still
 * checking. Open the full report." (the snapshot keeps going, so the report page picks it up). Unknown % real stays
 * "Not available"; a source that is down is the engine's own 503, as the spec's error body.
 *
 * Limits: each POST takes a request token from the same per-IP buckets as the data API, and a check takes a work token
 * too when it would start upstream calls (admit() in api.ts, as for GET /api/wallet). Bodies are JSON, at most
 * ACTION_BODY_MAX_BYTES. Nothing here logs or answers an address in words.
 */
import {
  type ActionPostRequest,
  ActionPostResponse,
  type ApiError,
  type BlinkAction,
  type ShareFacts,
  shareHref,
  shareLeakSentence,
  WalletAddress,
  type WalletReport,
} from "@/contracts";
import type { Engine } from "@/engine/engine";
import { sharePayloadOf } from "@/engine/report";
import { formatUtc, pctRealLabel } from "@/contracts/format";
import { checkAgain, checkAny, CREDIT, openReport, SHARE_ICON, shareOnX, SITE_ICON } from "./actions";
import { actionError, actionJson, INTERNAL, invalid, originOf, readBody } from "./actions-http";
import { admit, apiDeps, NOT_A_SOLANA_ADDRESS, TOO_MANY } from "./api";
import { clientIp, type IpRateLimiter } from "./rate-limit";

/**
 * How long a check may take before it answers "Still checking": under a 10 s request limit, which some proxies and
 * hosts have, and long enough for a typical cold wallet (0.6 to 1.3 s measured; six at once up to 12 s).
 */
export const BLINK_DEADLINE_MS = 8_000;
/** The engine's own wait for every quote (a little under the deadline, so a report that is nearly done still comes back). */
export const BLINK_SETTLE_MS = 7_500;

type WalletSource = Pick<Engine, "wallet" | "startsWork">;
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

/** The address to check, and where it came from: typed, or the connected wallet. */
type Who = { address: string; field: "address" | "account" };

/**
 * Which address to check: the typed one (the link's `?address=`, or `data.address` from clients that send fields in
 * the body; an unfilled "{address}" counts as none), else the connected wallet (`account`).
 */
function addressOf(url: URL, body: ActionPostRequest): Who | null {
  const data = body.data?.address;
  const typed = [url.searchParams.get("address"), typeof data === "string" ? data : null]
    .map((v) => v?.trim())
    .find((v) => v && v !== "{address}");
  if (typed) return { address: typed, field: "address" };
  const account = body.account?.trim();
  return account ? { address: account, field: "account" } : null;
}

/** The body and the address, checked; or the error answer. */
async function who(request: Request): Promise<({ ok: true } & Who) | { ok: false; error: ApiError }> {
  const body = await readBody(request);
  if (!body.ok) return body;
  const found = addressOf(new URL(request.url), body.body);
  if (!found)
    return { ok: false, error: invalid("Connect a wallet, or paste any Solana address.", "account", "required") };
  if (!WalletAddress.safeParse(found.address).success)
    return { ok: false, error: { code: "invalid_address", message: NOT_A_SOLANA_ADDRESS, field: found.field } };
  return { ok: true, ...found };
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

/**
 * "This wallet is 54% real": what it means, the biggest leak, the token count and the time (the share payload's facts:
 * percentages and at most one symbol). The icon is the same signed card as the person's share link. "Share on X" only
 * for the connected wallet or the example basket.
 */
function resultAction(origin: string, who: Who, report: WalletReport): BlinkAction {
  const subject = report.example ? "This example basket" : "This wallet";
  const share = report.share ?? sharePayloadOf(report);
  if (!share) {
    const p = report.totals.pctReal;
    const why = p.value === null && p.note ? p.note : "Its tokens could not be priced and quoted just now.";
    return {
      type: "action",
      icon: `${origin}${SITE_ICON}`,
      title: `${subject}’s % real: Not available`,
      description: `${why} Open the full report to see each token. ${CREDIT}`,
      label: "Open the full report",
      links: { actions: [openReport(origin, who.address), checkAny(origin)] },
    };
  }
  const facts: ShareFacts = {
    pct: share.pctReal,
    example: share.example,
    about: share.priceLag && share.pctReal === 100,
    leak: share.leak ?? null,
  };
  const n = share.tokenCount;
  const description = [
    `${pctRealLabel(facts.pct, facts.about)}% of its screen value would really pay out if sold now.`,
    shareLeakSentence(facts),
    // A no-break space keeps the count with its word on a narrow card.
    `${n}\u00a0${n === 1 ? "token" : "tokens"}, checked ${formatUtc(share.snapshotAt)}.`,
    facts.about ? "A sale beat the screen price, so it shows as about 100%." : null,
    share.example ? "Example basket, live prices and quotes." : null,
    CREDIT,
  ];
  const own = who.field === "account" || share.example;
  return {
    type: "action",
    icon: `${origin}${shareHref(facts, SHARE_ICON)}`,
    title: `${subject} is ${pctRealLabel(facts.pct, facts.about)}% real`,
    description: description.filter(Boolean).join(" "),
    label: "Full report",
    links: {
      actions: [
        openReport(origin, who.address, "Full report"),
        ...(own ? [shareOnX(origin, facts)] : []),
        checkAny(origin),
      ],
    },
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
export function checkNext(origin: string, who: Who, report: WalletReport | null): ActionPostResponse {
  const action =
    report && report.progress.complete ? resultAction(origin, who, report) : stillChecking(origin, who.address);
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
    const limited = admit(d, clientIp(request), () => d.engine().startsWork({ kind: "wallet", address: w.address }));
    if (limited?.ok === false) return actionError(limited.error);
    // A token mint or a token account is not a wallet: the engine's 422 says which, in the Blink's words.
    const got = await withDeadline(d.engine().wallet(w.address, { waitMs: d.settleMs }), d.deadlineMs);
    if (got !== "late" && !got.ok) return actionError(got.error);
    return actionJson(checkNext(originOf(request), w, got === "late" ? null : got.value));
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
