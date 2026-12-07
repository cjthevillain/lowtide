/**
 * Record and replay for the engine's outside calls (golden tests; never used by the app).
 *
 *  recordingFetch  wraps the real fetch and keeps every exchange (request key, status, a few headers, body)
 *  replayFetch     answers from those exchanges, matched by request key; an unknown request is a test failure
 *
 * The request key is a hash of the method, URL and body, so a recording stores no URLs with pool addresses in them and
 * nothing that could carry a key (the CoinGecko key travels in a header, which is never stored).
 */
import { createHash } from "node:crypto";
import type { FetchLike } from "./upstream";

export type Exchange = {
  key: string;
  source: "coingecko" | "jupiter" | "solana_rpc";
  /** The call, for people: the path with addresses that are not public listed as {address}. */
  what: string;
  status: number;
  headers: Record<string, string>;
  body: unknown;
};

const KEPT_HEADERS = ["content-type", "retry-after"];

/** Hash of the request: method, URL and body (24 hex characters). */
export function requestKey(url: string, init?: RequestInit): string {
  const method = (init?.method ?? "GET").toUpperCase();
  const body = typeof init?.body === "string" ? init.body : "";
  return createHash("sha256").update(`${method} ${url}\n${body}`).digest("hex").slice(0, 24);
}

export function sourceOf(url: string): Exchange["source"] {
  if (url.includes("coingecko.com")) return "coingecko";
  if (url.includes("jup.ag") || url.includes("/swap/v1/")) return "jupiter";
  return "solana_rpc";
}

/** Wraps `inner` and pushes every answered exchange into `sink` (raw body; scrub before saving). */
export function recordingFetch(
  inner: FetchLike,
  sink: (e: Exchange & { url: string; requestBody: string | null }) => void,
): FetchLike {
  return async (url, init) => {
    const res = await inner(url, init);
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // keep text
    }
    const headers = Object.fromEntries(
      KEPT_HEADERS.filter((h) => res.headers.has(h)).map((h) => [h, res.headers.get(h)!]),
    );
    const requestBody = typeof init?.body === "string" ? init.body : null;
    sink({
      key: requestKey(url, init),
      source: sourceOf(url),
      what: "",
      status: res.status,
      headers,
      body,
      url,
      requestBody,
    });
    return new Response(text, { status: res.status, headers: res.headers });
  };
}

const POOLS_MULTI = /\/onchain\/networks\/solana\/pools\/multi\/([^?]+)/;
const TOKEN_PRICE = /\/onchain\/simple\/networks\/solana\/token_price\/([^?]+)/;

type PriceBody = {
  data: {
    attributes: { token_prices: Record<string, unknown>; h24_price_change_percentage?: Record<string, unknown> };
  };
};

/** A recorded price call's answer cut down to `asked`, or null when that call did not ask for all of them. */
function pricesFor(e: Exchange, asked: string[]): PriceBody | null {
  const recorded = TOKEN_PRICE.exec(e.what)?.[1]?.split(",");
  if (e.status !== 200 || !recorded || !asked.every((m) => recorded.includes(m))) return null;
  const a = (e.body as PriceBody).data.attributes;
  const pick = (m?: Record<string, unknown>) =>
    m && Object.fromEntries(asked.filter((k) => k in m).map((k) => [k, m[k]]));
  return {
    data: {
      ...(e.body as PriceBody).data,
      attributes: {
        ...a,
        token_prices: pick(a.token_prices) ?? {},
        h24_price_change_percentage: pick(a.h24_price_change_percentage),
      },
    },
  };
}

/**
 * Answers from recorded exchanges. Repeats of a request get the next recording of it, then the last one again.
 *
 * Two exceptions to exact matching, both for CoinGecko calls that take a list of addresses:
 *  - pools/multi. The engine batches pool lookups as quotes arrive, so which pools share a call depends on timing. A
 *    pools/multi request that was not recorded as such is answered with the recorded entries for the pools it asks
 *    about (each entry exactly as CoinGecko sent it).
 *  - simple token price. A request for some of the mints of a recorded price call is answered with that call's
 *    prices for those mints (the first such call recorded).
 */
export function replayFetch(exchanges: Exchange[], onMiss?: (url: string) => void): FetchLike {
  const byKey = new Map<string, Exchange[]>();
  for (const e of exchanges) byKey.set(e.key, [...(byKey.get(e.key) ?? []), e]);
  const pools = new Map<string, unknown>();
  for (const e of exchanges) {
    const data =
      e.what.includes("/pools/multi/") && e.status === 200
        ? (e.body as { data?: { attributes?: { address?: string } }[] })?.data
        : null;
    for (const p of data ?? []) if (p.attributes?.address) pools.set(p.attributes.address, p);
  }
  const used = new Map<string, number>();
  return async (url, init) => {
    const key = requestKey(url, init);
    const list = byKey.get(key);
    const asked = !list ? POOLS_MULTI.exec(url)?.[1]?.split(",") : null;
    if (asked) {
      // Pools CoinGecko did not return at record time are left out, as CoinGecko does.
      return new Response(JSON.stringify({ data: asked.filter((a) => pools.has(a)).map((a) => pools.get(a)) }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    const priced = !list ? TOKEN_PRICE.exec(url)?.[1]?.split(",") : null;
    const subset = priced ? exchanges.map((e) => pricesFor(e, priced)).find((b) => b !== null) : null;
    if (subset) {
      return new Response(JSON.stringify(subset), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (!list) {
      onMiss?.(url);
      return new Response(JSON.stringify({ error: "not in the recording" }), {
        status: 599,
        headers: { "content-type": "application/json" },
      });
    }
    const i = used.get(key) ?? 0;
    used.set(key, i + 1);
    const e = list[Math.min(i, list.length - 1)]!;
    return new Response(typeof e.body === "string" ? e.body : JSON.stringify(e.body), {
      status: e.status,
      headers: e.headers,
    });
  };
}
