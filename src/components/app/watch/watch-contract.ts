/**
 * LOCAL MIRROR of the Watch API types (watch-api-spec.md, 3 Dec 2026), until they land in
 * src/contracts/watch.ts. At the merge these schemas are swapped for the contract ones and this file goes away.
 *
 * App code imports TYPES ONLY from here (`import type`), so zod stays out of the browser bundle. The schemas are for
 * the e2e tests, which check every mocked Watch answer against them.
 */
import { z } from "zod";
import { IsoUtc, WalletAddress, WatchAlert, WatchRules, WatchSubscription } from "@/contracts";

/** How many alerts a WatchState carries at most. */
export const WATCH_ALERTS_MAX = 20;
/** A watchId: 22+ random URL-safe characters (at least 128 bits), the only key to manage a watch. */
export const WATCH_ID = /^[A-Za-z0-9_-]{22,}$/;

/** GET /api/watch/config */
export const WatchConfig = z.object({
  push: z.enum(["ready", "not_configured"]),
  vapidPublicKey: z.string().nullable(),
  checkEveryMinutes: z.number(),
});
export type WatchConfig = z.infer<typeof WatchConfig>;

/** POST /api/watch body. */
export const WatchCreateRequest = z.object({
  address: WalletAddress,
  rules: WatchRules,
  push: z.object({
    endpoint: z.string().url().startsWith("https://"),
    keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
  }),
});
export type WatchCreateRequest = z.infer<typeof WatchCreateRequest>;

/** PATCH /api/watch/$watchId body. */
export const WatchUpdateRequest = z.object({ enabled: z.boolean().optional(), rules: WatchRules.optional() });
export type WatchUpdateRequest = z.infer<typeof WatchUpdateRequest>;

/** 201 from POST /api/watch, 200 from GET and PATCH /api/watch/$watchId. */
export const WatchState = z
  .object({
    watchId: z.string().regex(WATCH_ID),
    subscription: WatchSubscription,
    /** Newest first, at most 20, never examples. */
    alerts: z.array(WatchAlert).max(WATCH_ALERTS_MAX),
    lastCheckedAt: IsoUtc.nullable(),
    checkEveryMinutes: z.number(),
  })
  .refine((s) => s.alerts.every((a) => !a.example), { message: "a watch's alerts are never examples", path: ["alerts"] })
  .refine((s) => s.alerts.every((a, i) => i === 0 || Date.parse(s.alerts[i - 1]!.at) >= Date.parse(a.at)), { message: "alerts go newest first", path: ["alerts"] });
export type WatchState = z.infer<typeof WatchState>;
