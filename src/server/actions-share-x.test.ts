import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActionPostResponse, type LeakFacts, type SharePayload, type WalletReport } from "@/contracts";
import { formatUtc } from "@/contracts/format";
import { TEST_WALLET, testReport } from "@/contracts/test-factory";
import { sharePayloadOf } from "@/engine/report";
import { signLeak } from "@/engine/share-sign";
import { ACTION_ALLOW } from "./actions";
import { postCheck } from "./actions-check";
import { postShareX, X_POST_INTENT } from "./actions-share-x";
import { routeMethods } from "./api-routes";
import { IpRateLimiter } from "./rate-limit";
import {
  answers,
  errorOf,
  expectActionHeaders,
  expectPlainCopy,
  nextAction,
  O,
  OTHER,
  post,
  roomy,
} from "./actions-test-kit";

// Made for this run only.
const secret = randomBytes(32).toString("hex");
const ted: LeakFacts = { symbol: "TED", gapSharePct: 90, status: "dead", tokenPctReal: 0 };
const AT = "2026-12-06T19:05:00.000Z";
const CREDIT = "Powered by CoinGecko API.";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** A complete report whose share payload is set here: the % real, the count, the marks and a leak signed for them. */
function reportWith(o: Partial<SharePayload> & { example?: boolean; leakOf?: LeakFacts }): WalletReport {
  const r = testReport();
  const example = o.example ?? false;
  const pctReal = o.pctReal ?? 75;
  const priceLag = o.priceLag ?? false;
  const leak = o.leakOf
    ? { ...o.leakOf, sig: signLeak(secret, { pct: pctReal, example, about: priceLag }, o.leakOf) }
    : null;
  r.share = {
    ...sharePayloadOf(r, null)!,
    pctReal,
    priceLag,
    example,
    tokenCount: o.tokenCount ?? 6,
    snapshotAt: AT,
    leak,
  };
  if (example) r.example = { label: "Example basket", recordedAt: null };
  return r;
}
const check = async (report: WalletReport, path = "/api/actions/check", body: unknown = { account: TEST_WALLET }) =>
  (await nextAction(await postCheck(post(path, body), answers(report)))).action;

/** The X post page a share-x link answers: its words and link. */
async function intentOf(r: Response) {
  expect(r.status).toBe(200);
  expectActionHeaders(r);
  const a = ActionPostResponse.parse(await r.json());
  if (a.type !== "external-link") throw new Error("expected an external link");
  const u = new URL(a.externalLink);
  expect(`${u.origin}${u.pathname}`).toBe(X_POST_INTENT);
  expect(a.externalLink).not.toContain(TEST_WALLET);
  expect(a.externalLink).not.toMatch(/\$|USD|%24/);
  return { text: u.searchParams.get("text"), url: u.searchParams.get("url") };
}
const shareX = (path: string, d = { requests: roomy() }) =>
  postShareX(path.split("?")[0]!, post(`/api/actions/share-x/${path}`, { account: TEST_WALLET }), d);

describe("a check's result in the Blink", () => {
  it("leads with what % real means, then the leak, the count and the time; the credit last", async () => {
    const at = formatUtc(AT);
    expect((await check(reportWith({ leakOf: ted }))).description).toBe(
      `75% of its screen value would really pay out if sold now. TED is 90% of the missing 25%. 6\u00a0tokens, checked ${at}. ${CREDIT}`,
    );
    expect((await check(reportWith({ example: true, leakOf: ted }))).description).toBe(
      `75% of its screen value would really pay out if sold now. TED is 90% of the missing 25%. 6\u00a0tokens, checked ${at}. Example basket, live prices and quotes. ${CREDIT}`,
    );
    expect((await check(reportWith({ pctReal: 98, tokenCount: 1 }))).description).toBe(
      `98% of its screen value would really pay out if sold now. 1\u00a0token, checked ${at}. ${CREDIT}`,
    );
    expect((await check(reportWith({ pctReal: 100, priceLag: true }))).description).toBe(
      `≈100% of its screen value would really pay out if sold now. 6\u00a0tokens, checked ${at}. A sale beat the screen price, so it shows as about 100%. ${CREDIT}`,
    );
  });

  it("its icon is the wallet's own signed card, and Share on X carries the same signed link", async () => {
    vi.stubEnv("SHARE_SECRET", secret);
    const report = reportWith({ leakOf: ted });
    const marks = `t=TED&g=90&k=d&r=0&s=${report.share!.leak!.sig}`;
    const a = await check(report);
    expect(a.icon).toBe(`${O}/api/og/share-square/75?${marks}`);
    const x = a.links!.actions.find((l) => l.label === "Share on X")!;
    expect(x).toEqual({ type: "external-link", href: `${O}/api/actions/share-x/75?${marks}`, label: "Share on X" });
    const { text, url } = await intentOf(await shareX(`75?${marks}`));
    expect(text).toBe("My wallet is 75% real. TED is 90% of the missing 25%. Check yours on Lowtide.");
    expect(url).toBe(`${O}/s/75?${marks}`);
  });

  it("offers Share on X only for the connected wallet or the example basket, never a typed address", async () => {
    const labels = (a: Awaited<ReturnType<typeof check>>) => a.links!.actions.map((l) => l.label);
    const mine = await check(reportWith({}));
    expect(labels(mine)).toEqual(["Full report", "Share on X", "Check"]);
    expect(mine.label).toBe("Full report");
    const typed = await check(reportWith({}), `/api/actions/check?address=${OTHER}`);
    expect(labels(typed)).toEqual(["Full report", "Check"]);
    const example = await check(reportWith({ example: true }), "/api/actions/check?address=example-basket", {});
    expect(labels(example)).toEqual(["Full report", "Share on X", "Check"]);
    expect(example.links!.actions[1]!.href).toBe(`${O}/api/actions/share-x/75?example=1`);
    for (const a of [mine, typed, example]) expectPlainCopy(a);
  });
});

describe("action POST: Share on X", () => {
  it("answers X's post page with the signed leak, the share page's link, and no address or amounts", async () => {
    vi.stubEnv("SHARE_SECRET", secret);
    const sig = signLeak(secret, { pct: 75, example: true, about: false }, ted);
    const { text, url } = await intentOf(await shareX(`75?example=1&t=TED&g=90&k=d&r=0&s=${sig}`));
    expect(text).toBe("This example basket is 75% real. TED is 90% of the missing 25%. Check yours on Lowtide.");
    expect(url).toBe(`${O}/s/75?example=1&t=TED&g=90&k=d&r=0&s=${sig}`);
    const lag = await intentOf(await shareX("100?about=1"));
    expect(lag).toEqual({ text: "My wallet is ≈100% real. Check yours on Lowtide.", url: `${O}/s/100?about=1` });
  });

  it("a forged or missing signature is the plain sentence, never an error", async () => {
    vi.stubEnv("SHARE_SECRET", secret);
    const sig = signLeak(secret, { pct: 75, example: false, about: false }, ted);
    for (const q of [`t=TED&g=95&k=d&r=0&s=${sig}`, "t=TED&g=90&k=d&r=0&s=0000000000000000", "t=TED&g=90&k=d&r=0"]) {
      const { text, url } = await intentOf(await shareX(`75?${q}`));
      expect(text, q).toBe("My wallet is 75% real. Check yours on Lowtide.");
      expect(url, q).toBe(`${O}/s/75`);
    }
    vi.stubEnv("SHARE_SECRET", "");
    expect((await intentOf(await shareX(`75?t=TED&g=90&k=d&r=0&s=${sig}`))).url).toBe(`${O}/s/75`);
  });

  it("a bad number answers the site's own question and the landing page", async () => {
    for (const bad of ["7x", "072", "101", "-1"]) {
      expect(await intentOf(await shareX(bad)), bad).toEqual({
        text: "What’s your wallet really worth?",
        url: `${O}/`,
      });
    }
  });

  it("reads the body like the other POSTs and takes a request token; POST and OPTIONS only", async () => {
    const r = await postShareX("75", post("/api/actions/share-x/75", "{nope"), { requests: roomy() });
    expect((await errorOf(r, 400)).message).toBe("Send the body as JSON.");
    const none = new IpRateLimiter({ capacity: 0, refillPerSec: 1 });
    expect((await errorOf(await shareX("75", { requests: none }), 429)).error.code).toBe("rate_limited");
    expect(ACTION_ALLOW.shareX).toBe("POST, OPTIONS");
    expect(routeMethods("/api/actions/share-x/72")?.toString()).toBe(ACTION_ALLOW.shareX.split(", ").toString());
  });
});
