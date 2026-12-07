/**
 * The recorders' address rules, shared by record-engine.ts and record-round-trip.ts (the same rule as
 * record-example-basket.mjs): an address under a field that could name a person (an authority, a creator, free text)
 * becomes "[address removed]"; token, pool, route and program fields and listed public addresses are kept. Numbers are
 * never changed.
 */
// @ts-expect-error plain .mjs module shared with the CI checks
import { ADDR, PUBLIC_KEYS, fieldOf, isAddress } from "../ci/address-rules.mjs";

export type Removed = { key: string; path: string };

/** A scrubbed copy of a recorded body; every removal is pushed to `removed`. */
export function scrubBody(
  v: unknown,
  keyPath: (string | number)[],
  key: string,
  listed: Record<string, string>,
  removed: Removed[],
): unknown {
  if (typeof v === "string") {
    if (PUBLIC_KEYS.test(fieldOf(keyPath))) return v;
    return v.replace(ADDR, (m: string) => {
      if (!isAddress(m) || listed[m]) return m;
      removed.push({ key, path: keyPath.join(".") });
      return "[address removed]";
    });
  }
  if (Array.isArray(v)) return v.map((x, i) => scrubBody(x, [...keyPath, i], key, listed, removed));
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, scrubBody(x, [...keyPath, k], key, listed, removed)]),
    );
  return v;
}

/** A call, for people: host plus the RPC method or the path, with addresses that are not listed as {address}. */
export function describeCall(url: string, body: string | null, listed: Record<string, string>): string {
  const u = new URL(url);
  const pathPart = (u.pathname + (u.search ? "?" + u.searchParams.toString() : "")).replace(
    /[1-9A-HJ-NP-Za-km-z]{32,44}/g,
    (m: string) => (listed[m] ? m : "{address}"),
  );
  const method = body ? (JSON.parse(body).method as string) : null;
  return `${u.hostname.split(".").slice(-2).join(".")} ${method ?? pathPart}`.slice(0, 300);
}
