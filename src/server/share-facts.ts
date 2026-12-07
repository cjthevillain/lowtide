import "@tanstack/react-start/server-only";
/**
 * A share link's facts as the server trusts them: the number, its two marks and the biggest leak only when its
 * signature checks out with SHARE_SECRET. A forged, truncated or out-of-rule leak (or no secret) gives the plain
 * facts, never an error: a broken link still shows its %. The social images, the share page and the Blink read links
 * through this.
 */
import { parseShareLeak, parseShareMarks, type ShareFacts } from "@/contracts";
import { shareSecret, verifiedLeak } from "@/engine/share-sign";

type Query = Record<string, unknown>;

/** The trusted facts for a valid percentage and its query. */
export function trustedShareFacts(pct: number, q: Query, secret: string | null = shareSecret()): ShareFacts {
  const marks = parseShareMarks(pct, q);
  const base = { pct, ...marks };
  return { ...base, leak: verifiedLeak(secret, base, parseShareLeak(base, q)) };
}

/** A URL's query as one value per name: the first, as URLSearchParams.get reads it. */
export function queryOf(params: URLSearchParams): Query {
  const q: Query = {};
  for (const [k, v] of params) if (!(k in q)) q[k] = v;
  return q;
}

/** The picture's cache key part for the leak: it changes with everything the leak line and its pill show. */
export function leakKey(f: ShareFacts): string {
  const l = f.leak;
  return l ? `-leak-${encodeURIComponent(l.symbol ?? "")}-${l.gapSharePct}-${l.status}-${l.tokenPctReal}` : "";
}
