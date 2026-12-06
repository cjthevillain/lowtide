import "@tanstack/react-start/server-only";
/**
 * Web Push with VAPID. The keys come from the environment only (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT;
 * never committed, never logged). Without them push is `not_configured`. The web-push package encrypts the payload
 * (aes128gcm) and signs the VAPID header; the request itself goes through an injectable fetch, so tests use a mock
 * push service and never a real one.
 *
 * Sends go only to the known browser push services (an allowlist, so a watch cannot make the server call any URL).
 * A push service that answers 404 or 410 says the subscription is gone: the caller deletes the watch.
 *
 * TEST HOOK (end-to-end tests only, off by default): LOWTIDE_E2E_PUSH_SINK names a local mock push service, and every
 * push is then delivered there instead of to the browser's push service (see pushSinkFromEnv). The production deploy
 * never sets it, and no request can.
 */
import { createECDH } from "node:crypto";
import webpush from "web-push";
import type { WatchPush, WatchPushPayload } from "@/contracts";

export type Vapid = { publicKey: string; privateKey: string; subject: string };

/** The VAPID keys from the environment, checked; null when any is missing or unusable (the reason goes to the log). */
export function vapidFromEnv(env: NodeJS.ProcessEnv = process.env): { vapid: Vapid | null; problem: string | null } {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? "";
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? "";
  const subject = env.VAPID_SUBJECT?.trim() ?? "";
  if (!publicKey && !privateKey && !subject) return { vapid: null, problem: null };
  if (!publicKey || !privateKey || !subject)
    return { vapid: null, problem: "VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must all be set" };
  if (!/^(mailto:\S+@\S+|https:\/\/\S+)$/.test(subject))
    return { vapid: null, problem: "VAPID_SUBJECT must be a mailto: address or an https URL" };
  const keysProblem = "the VAPID keys are not P-256 keys in base64url";
  if (!/^[A-Za-z0-9_-]{87}$/.test(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey))
    return { vapid: null, problem: keysProblem };
  try {
    const pub = Buffer.from(publicKey, "base64url");
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    if (!ecdh.getPublicKey().equals(pub))
      return { vapid: null, problem: "VAPID_PUBLIC_KEY does not belong to VAPID_PRIVATE_KEY" };
  } catch {
    return { vapid: null, problem: keysProblem };
  }
  return { vapid: { publicKey, privateKey, subject }, problem: null };
}

/** Hosts of the browser push services (Chrome and others on FCM, Firefox, Edge, Safari). */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
];

/** Whether an endpoint is a known browser push service (https, default port, no credentials). */
export function isPushService(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    u.protocol === "https:" && u.port === "" && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname))
  );
}

/** Whether the browser's key is a real P-256 point (an invalid one would fail every send). */
export function isUsableKey(p256dh: string): boolean {
  try {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    ecdh.computeSecret(Buffer.from(p256dh, "base64url"));
    return true;
  } catch {
    return false;
  }
}

export type SendResult = { ok: true; status: number } | { ok: false; gone: boolean; status: number | null };
export type PushSender = (sub: WatchPush, payload: WatchPushPayload, opts?: { ttlSec?: number }) => Promise<SendResult>;
export type PushFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: Uint8Array; signal: AbortSignal; redirect: "manual" },
) => Promise<{ status: number }>;

/** How long a push service keeps an alert for a device that is offline. */
export const ALERT_TTL_SEC = 6 * 3600;
const SEND_TIMEOUT_MS = 10_000;

export function createPushSender(
  vapid: Vapid,
  fetchImpl: PushFetch = (u, i) => fetch(u, i as unknown as RequestInit),
): PushSender {
  return async (sub, payload, opts = {}) => {
    if (!isPushService(sub.endpoint)) return { ok: false, gone: true, status: null };
    let details: ReturnType<typeof webpush.generateRequestDetails>;
    try {
      details = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), {
        vapidDetails: vapid,
        TTL: opts.ttlSec ?? ALERT_TTL_SEC,
        contentEncoding: "aes128gcm",
        urgency: "normal",
      });
    } catch {
      // A subscription whose keys cannot encrypt can never be delivered.
      return { ok: false, gone: true, status: null };
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(details.headers))
      if (k.toLowerCase() !== "content-length") headers[k] = String(v);
    try {
      const res = await fetchImpl(details.endpoint, {
        method: "POST",
        headers,
        body: details.body as Uint8Array,
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        redirect: "manual",
      });
      if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
      return { ok: false, gone: res.status === 404 || res.status === 410, status: res.status };
    } catch {
      return { ok: false, gone: false, status: null };
    }
  };
}

// ---------------------------------------------------------------- test hook: a local mock push service

/** The environment variable of the test hook. Set only by the end-to-end runner (scripts/ci/run-e2e.mjs). */
export const PUSH_SINK_ENV = "LOWTIDE_E2E_PUSH_SINK";

/**
 * The local mock push service the end-to-end tests run, from LOWTIDE_E2E_PUSH_SINK: `http://127.0.0.1:<port>` or
 * `http://localhost:<port>` and nothing else (no other host, no https, no path, query or credentials). Unset: null, no
 * problem (the normal case, and production). Set to anything else: refused, with the reason (the caller then sends no
 * push at all, so a typo in a test never reaches a real push service).
 */
export function pushSinkFromEnv(env: NodeJS.ProcessEnv = process.env): { sink: string | null; problem: string | null } {
  const raw = env[PUSH_SINK_ENV]?.trim();
  if (!raw) return { sink: null, problem: null };
  const refused = {
    sink: null,
    problem: `${PUSH_SINK_ENV} must be http://127.0.0.1:<port> or http://localhost:<port>`,
  };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return refused;
  }
  const loopback = u.hostname === "127.0.0.1" || u.hostname === "localhost";
  if (
    u.protocol !== "http:" ||
    !loopback ||
    u.port === "" ||
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash
  )
    return refused;
  return { sink: u.origin, problem: null };
}

/**
 * Delivers to the local sink instead: POST <sink>/push with the same headers and encrypted body, plus the push service
 * URL it was for (x-push-endpoint). The sender still checks that URL against the push services allowlist first.
 */
export function sinkFetch(
  sink: string,
  fetchImpl: PushFetch = (u, i) => fetch(u, i as unknown as RequestInit),
): PushFetch {
  return (url, init) => fetchImpl(`${sink}/push`, { ...init, headers: { ...init.headers, "x-push-endpoint": url } });
}

/** A sender that sends nothing (offline, or a refused test hook): every push fails without a call. */
export const sendNothing: PushSender = async () => ({ ok: false, gone: false, status: null });

/**
 * The push sender for this process: none without VAPID keys; the local sink when the test hook is on; nothing at all
 * when the hook is refused or the server is offline; else the browser push services.
 */
export function pushSenderFor(
  vapid: Vapid | null,
  opts: { offline: boolean; env?: NodeJS.ProcessEnv; fetchImpl?: PushFetch; log?: (msg: string) => void },
): PushSender | null {
  if (!vapid) return null;
  const { sink, problem } = pushSinkFromEnv(opts.env);
  if (problem) {
    opts.log?.(`test push sink refused, no push will be sent: ${problem}`);
    return sendNothing;
  }
  if (sink) {
    opts.log?.(
      `TEST HOOK ON (${PUSH_SINK_ENV}): every push goes to the local mock push service at ${sink}, never to a browser push service`,
    );
    return createPushSender(vapid, sinkFetch(sink, opts.fetchImpl));
  }
  if (opts.offline) return sendNothing;
  return createPushSender(vapid, opts.fetchImpl);
}
