import "@tanstack/react-start/server-only";
/**
 * Watch leases: the watcher checks only as many wallets as its share of the data limits allows, so a watch nobody
 * uses must not hold a place for good. A watch ends:
 *
 *  - when its device has not asked about it (GET, PATCH or a test alert) for WATCH_LEASE_DAYS. Opening Watch on the
 *    device renews it; renewals are saved at most once per WATCH_SEEN_SAVE_MS.
 *  - when its wallet has read empty (under WATCH_MIN_BAG_USD on screen, as the rules judge it) on every complete check
 *    for WATCH_EMPTY_DAYS: there is nothing left to alert on.
 *
 * Ended watches are deleted like any other (their device hears 404 and forgets the watch). Each network may hold at
 * most WATCH_MAX_PER_NETWORK watches; a watch remembers its creator only as a keyed hash of the network.
 */
import { createHmac } from "node:crypto";
import { WATCH_CONFIRM_CHECKS } from "@/contracts";
import type { StoredWatch, WatchStore } from "./store";

const DAY = 86_400_000;
export const WATCH_LEASE_DAYS = 30;
export const WATCH_EMPTY_DAYS = 1;
export const WATCH_SEEN_SAVE_MS = 3_600_000;
export const WATCH_MAX_PER_NETWORK = 5;

/** Complete empty checks in a row that end a watch: WATCH_EMPTY_DAYS of checks, and never fewer than the rules confirm. */
export function emptyChecksToEnd(everyMinutes: number): number {
  return Math.max(WATCH_CONFIRM_CHECKS, Math.ceil((WATCH_EMPTY_DAYS * DAY) / (everyMinutes * 60_000)));
}

/** When the device last asked about the watch (its creation for a watch saved before leases). */
export const lastSeen = (w: StoredWatch): number => Date.parse(w.lastSeenAt ?? w.createdAt);

/** Why the watch has ended, or null while it runs. */
export function leaseEnded(w: StoredWatch, now: number, everyMinutes: number): "unseen" | "empty" | null {
  if (now - lastSeen(w) > WATCH_LEASE_DAYS * DAY) return "unseen";
  if (w.emptyChecks >= emptyChecksToEnd(everyMinutes)) return "empty";
  return null;
}

/** Deletes every ended watch; returns how many. */
export async function endLeases(store: WatchStore, now: number, everyMinutes: number): Promise<number> {
  const ended = store.all().filter((w) => leaseEnded(w, now, everyMinutes));
  for (const w of ended) await store.remove(w.watchId);
  return ended.length;
}

/** The watch with its lease renewed, or null when the saved one is recent enough. */
export function renewed(w: StoredWatch, now: number): StoredWatch | null {
  return now - lastSeen(w) >= WATCH_SEEN_SAVE_MS ? { ...w, lastSeenAt: new Date(now).toISOString() } : null;
}

/** The creator as stored: a keyed hash of the client's limit key (never the address itself). */
export const creatorOf = (clientKey: string, secret: string): string =>
  createHmac("sha256", secret).update(clientKey).digest("base64url").slice(0, 22);
