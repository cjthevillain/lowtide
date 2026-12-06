/**
 * "Recently checked": the last three Check results on this device (localStorage, like Watch's ids), newest first, one
 * per token. Only what the chip shows is kept: the token's name, symbol and logo, the amount put in, what came back,
 * Dead or No buyers when no route came back, and when. No address of the person; nothing is sent anywhere.
 *
 * Every check run in this tab also notes the token's Dead or No buyers status (or none), so the market lists can show
 * it in place of the volume (a check whose buy found no route is not a Recently checked entry, but it is noted here).
 */
import { useSyncExternalStore } from "react";
import { isSolanaAddress, type RoundTripCheck } from "@/contracts/client";

export type RecentCheck = {
  mint: string;
  name: string;
  symbol: string;
  logoUrl: string | null;
  inUsd: number;
  backUsd: number;
  /** What comes back, in percent (the check's own figure). */
  pct: number;
  at: string;
  /** Dead or No buyers, when the check found no route (RoundTripCheck.noRouteStatus). */
  status?: NoRouteStatus;
};

export type NoRouteStatus = NonNullable<RoundTripCheck["noRouteStatus"]>;
const isNoRouteStatus = (v: unknown): v is NoRouteStatus => v === "dead" || v === "no_buyers";

const KEY = "lowtide.recentChecks";
export const RECENT_MAX = 3;
const listeners = new Set<() => void>();
let cache: RecentCheck[] | null = null;
/** Goes up on every change, for useCheckedStatus. */
let version = 0;
const changed = () => {
  version++;
  listeners.forEach((f) => f());
};
const NONE: RecentCheck[] = [];

const okEntry = (v: unknown): v is RecentCheck => {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.mint === "string" &&
    isSolanaAddress(r.mint) &&
    typeof r.name === "string" &&
    r.name.length > 0 &&
    r.name.length <= 80 &&
    typeof r.symbol === "string" &&
    r.symbol.length <= 40 &&
    (r.logoUrl === null || (typeof r.logoUrl === "string" && r.logoUrl.startsWith("https://"))) &&
    typeof r.inUsd === "number" &&
    r.inUsd > 0 &&
    typeof r.backUsd === "number" &&
    r.backUsd >= 0 &&
    typeof r.pct === "number" &&
    Number.isFinite(r.pct) &&
    typeof r.at === "string" &&
    Number.isFinite(Date.parse(r.at)) &&
    (r.status === undefined || isNoRouteStatus(r.status))
  );
};

export function readRecent(): RecentCheck[] {
  if (cache) return cache;
  let list: RecentCheck[] = [];
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(v)) list = v.filter(okEntry).slice(0, RECENT_MAX);
  } catch {
    /* storage blocked or garbled: nothing stored */
  }
  return (cache = list);
}

function write(list: RecentCheck[]) {
  cache = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage blocked: the list holds for this visit */
  }
  changed();
}

/** The entry a check result makes: its selected amount, when both quotes came back. */
export function recentOf(check: RoundTripCheck): RecentCheck | null {
  const row = check.rows.find((r) => r.putInUsd === check.selectedUsd);
  if (!row || row.backOutUsd.value === null || row.comesBackPct.value === null) return null;
  const t = check.token;
  const entry: RecentCheck = {
    mint: t.mint,
    name: t.name,
    symbol: t.symbol,
    logoUrl: t.logoUrl,
    inUsd: row.putInUsd,
    backUsd: row.backOutUsd.value,
    pct: row.comesBackPct.value,
    at: check.snapshotAt,
  };
  return check.noRouteStatus ? { ...entry, status: check.noRouteStatus } : entry;
}

/** This tab's checks: token -> Dead, No buyers, or null (a route came back). The newest check of a token wins. */
const inTab = new Map<string, NoRouteStatus | null>();

/** Put a result first (a token keeps one entry: its newest), keeping the last RECENT_MAX; note its status in this tab. */
export function rememberCheck(check: RoundTripCheck) {
  const status = check.noRouteStatus ?? null;
  if (!inTab.has(check.token.mint) || inTab.get(check.token.mint) !== status) {
    inTab.set(check.token.mint, status);
    changed();
  }
  const entry = recentOf(check);
  if (!entry) return;
  const list = readRecent();
  if (list[0] && list[0].mint === entry.mint && list[0].inUsd === entry.inUsd && list[0].at === entry.at) return;
  write([entry, ...list.filter((r) => r.mint !== entry.mint)].slice(0, RECENT_MAX));
}

export function useRecentChecks(): RecentCheck[] {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    readRecent,
    () => NONE,
  );
}

/**
 * Dead or No buyers for a token already checked (in this tab, else in Recently checked), or null when it has not been
 * checked or a route came back.
 */
export function checkedStatusOf(mint: string): NoRouteStatus | null {
  if (inTab.has(mint)) return inTab.get(mint) ?? null;
  return readRecent().find((r) => r.mint === mint)?.status ?? null;
}

/** Re-renders when a check is noted; read each token with checkedStatusOf. */
export function useCheckedStatus(): (mint: string) => NoRouteStatus | null {
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => version,
    () => -1,
  );
  return checkedStatusOf;
}
