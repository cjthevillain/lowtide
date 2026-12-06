/**
 * Watch: alerts about pools a wallet holds (the old recorder becomes the watcher) and the rules a person turns on.
 * Alerts on the landing page are marked `example: true` and labelled "Example alert".
 *
 * The Watch API (3 Dec 2026; docs/ARCHITECTURE.md, Watch) adds the request and answer shapes below:
 * WatchId, WatchPush, WatchCreateRequest, WatchUpdateRequest, WatchConfig, WatchState and WatchPushPayload.
 */
import { z } from "zod";
import { HttpsUrl, IsoUtc, PlainText, SourceId, TokenRef, Usd, WalletAddress } from "./primitives";
import { WATCH_ALERTS_MAX, WATCH_ID_PATTERN, WATCH_PUSH_TITLE } from "./rules";

export const WatchAlertKind = z.enum([
  "pool_emptied",
  "pool_down",
  "pool_up",
  "no_buyers",
  "buyers_returned",
  "pct_real_below",
  "token_left",
  "wallet_emptied",
]);
export type WatchAlertKind = z.infer<typeof WatchAlertKind>;

/** Alerts about the whole wallet, with no token: % real under the line, and the wallet emptied. */
export const WALLET_WIDE_ALERT_KINDS: readonly WatchAlertKind[] = ["pct_real_below", "wallet_emptied"];

export const WatchAlert = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/),
    kind: WatchAlertKind,
    /** True for alerts shown as examples (landing). The UI labels them "Example alert". */
    example: z.boolean(),
    address: WalletAddress.nullable(),
    /** Null exactly for wallet-wide alerts (pct_real_below, wallet_emptied). */
    token: TokenRef.nullable(),
    /**
     * Before and after the change: the pools' value, the full sale, % real, the bag on screen and the balance read
     * (token_left: 0 from the RPC), or the wallet's screen value (wallet_emptied).
     */
    from: Usd,
    to: Usd,
    changePct: z.number().nullable(),
    windowMinutes: z.number().int().positive(),
    at: IsoUtc,
    /** Plain English, e.g. "$16,659 to $0.39 in one hour". */
    text: PlainText,
    source: SourceId,
  })
  .refine((a) => WALLET_WIDE_ALERT_KINDS.includes(a.kind) === (a.token === null), {
    message: "only wallet-wide alerts have no token",
    path: ["token"],
  });
export type WatchAlert = z.infer<typeof WatchAlert>;

const HHMM = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);

export const WatchRules = z.object({
  noBuyers: z.boolean(),
  poolDropsByHalf: z.boolean(),
  /**
   * Tokens leave this wallet: token_left and wallet_emptied. Added on 3 Dec; a request or a stored watch without
   * it reads as on.
   */
  tokensLeave: z.boolean().default(true),
  /** Alert when % real falls below this; null = off. */
  pctRealBelow: z.number().int().min(1).max(99).nullable(),
  quietHours: z.object({ from: HHMM, to: HHMM, timeZone: z.literal("UTC") }).nullable(),
});
export type WatchRules = z.infer<typeof WatchRules>;

export const WatchSubscription = z.object({
  address: WalletAddress,
  enabled: z.boolean(),
  rules: WatchRules,
  /** Web push state on this device. iOS needs 16.4+ and the app installed. */
  push: z.enum(["on", "off", "unsupported", "denied"]),
});
export type WatchSubscription = z.infer<typeof WatchSubscription>;

// ---------------------------------------------------------------- Watch API

/**
 * The key to one watch: 22 to 64 random URL-safe characters (the server makes 24, 144 random bits). There are no
 * accounts: whoever holds the id manages the watch, so the device keeps it (localStorage) and never shows it.
 */
export const WatchId = z.string().regex(WATCH_ID_PATTERN, "a watch id is 22 to 64 letters, digits, - or _");
export type WatchId = z.infer<typeof WatchId>;

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/;
const bytesOf = (s: string) => Math.floor((s.replace(/=+$/, "").length * 3) / 4);

/** A browser push subscription as `PushSubscription.toJSON()` gives it: where to send, and the keys to encrypt with. */
export const WatchPush = z.object({
  /** The push service URL for this browser (https). The server only sends to the known browser push services. */
  endpoint: HttpsUrl.refine((u) => u.length <= 2048, "endpoint is too long"),
  keys: z.object({
    /** The browser's P-256 public key, base64url (65 bytes). */
    p256dh: z
      .string()
      .regex(BASE64URL, "p256dh is base64url")
      .refine((s) => bytesOf(s) === 65, "p256dh is a 65-byte key"),
    /** The browser's auth secret, base64url (16 bytes). */
    auth: z
      .string()
      .regex(BASE64URL, "auth is base64url")
      .refine((s) => bytesOf(s) === 16, "auth is a 16-byte secret"),
  }),
});
export type WatchPush = z.infer<typeof WatchPush>;

/** POST /api/watch: start watching a wallet (or the example basket) with these rules, pushing to this browser. */
export const WatchCreateRequest = z.object({ address: WalletAddress, rules: WatchRules, push: WatchPush });
export type WatchCreateRequest = z.infer<typeof WatchCreateRequest>;

/** PATCH /api/watch/$watchId: pause or resume, and/or replace the rules. At least one of the two. */
export const WatchUpdateRequest = z
  .object({ enabled: z.boolean().optional(), rules: WatchRules.optional() })
  .refine((u) => u.enabled !== undefined || u.rules !== undefined, { message: "send enabled, rules or both" });
export type WatchUpdateRequest = z.infer<typeof WatchUpdateRequest>;

/**
 * GET /api/watch/config. `not_configured` when the server has no VAPID keys: the UI then says alerts are not switched
 * on yet and offers no subscribe button.
 */
export const WatchConfig = z
  .object({
    push: z.enum(["ready", "not_configured"]),
    /** The server's VAPID public key (base64url) for `PushManager.subscribe({ applicationServerKey })`. */
    vapidPublicKey: z.string().regex(BASE64URL).nullable(),
    /** How often the server checks each watched wallet. */
    checkEveryMinutes: z.number().int().min(1).max(60),
  })
  .refine((c) => (c.push === "ready") === (c.vapidPublicKey !== null), {
    message: "a VAPID key exactly when push is ready",
    path: ["vapidPublicKey"],
  });
export type WatchConfig = z.infer<typeof WatchConfig>;

/**
 * One watch, as the server answers it (POST, GET, PATCH and the test push). `subscription.push` is `'on'` while the
 * server holds this browser's push subscription. When a push service says the subscription is gone (404 or 410), the
 * server deletes the watch, and GET answers 404.
 */
export const WatchState = z
  .object({
    watchId: WatchId,
    subscription: WatchSubscription,
    /** Newest first, at most WATCH_ALERTS_MAX, never examples. */
    alerts: z.array(WatchAlert).max(WATCH_ALERTS_MAX),
    /** The last check that read the wallet; null until the first one. */
    lastCheckedAt: IsoUtc.nullable(),
    checkEveryMinutes: z.number().int().min(1).max(60),
  })
  .superRefine((w, ctx) => {
    w.alerts.forEach((a, i) => {
      if (a.example)
        ctx.addIssue({ code: "custom", message: "a watch never lists example alerts", path: ["alerts", i, "example"] });
      if (a.address !== w.subscription.address)
        ctx.addIssue({
          code: "custom",
          message: "an alert is about the watch's wallet",
          path: ["alerts", i, "address"],
        });
      if (i > 0 && Date.parse(a.at) > Date.parse(w.alerts[i - 1]!.at))
        ctx.addIssue({ code: "custom", message: "alerts are newest first", path: ["alerts", i, "at"] });
    });
  });
export type WatchState = z.infer<typeof WatchState>;

/** What the service worker receives in a push: it shows `title` and `body` and opens `url` on click. */
export const WatchPushPayload = z.object({
  title: z.literal(WATCH_PUSH_TITLE),
  /** The alert's text (or the test text). */
  body: PlainText,
  /** A same-site path, "/watch". */
  url: z.string().regex(/^\/(?![/\\])[A-Za-z0-9/_?=&.-]*$/, "a same-site path"),
  /** The alert's id (a newer push with the same tag replaces the shown one). */
  tag: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/),
});
export type WatchPushPayload = z.infer<typeof WatchPushPayload>;
