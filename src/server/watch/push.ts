import '@tanstack/react-start/server-only';
/**
 * Web Push with VAPID. The keys come from the environment only (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT;
 * never committed, never logged). Without them push is `not_configured`. The web-push package encrypts the payload
 * (aes128gcm) and signs the VAPID header; the request itself goes through an injectable fetch, so tests use a mock
 * push service and never a real one.
 *
 * Sends go only to the known browser push services (an allowlist, so a watch cannot make the server call any URL).
 * A push service that answers 404 or 410 says the subscription is gone: the caller deletes the watch.
 */
import { createECDH } from 'node:crypto';
import webpush from 'web-push';
import type { WatchPush, WatchPushPayload } from '@/contracts';

export type Vapid = { publicKey: string; privateKey: string; subject: string };

/** The VAPID keys from the environment, checked; null when any is missing or unusable (the reason goes to the log). */
export function vapidFromEnv(env: NodeJS.ProcessEnv = process.env): { vapid: Vapid | null; problem: string | null } {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim() ?? '';
  const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const subject = env.VAPID_SUBJECT?.trim() ?? '';
  if (!publicKey && !privateKey && !subject) return { vapid: null, problem: null };
  if (!publicKey || !privateKey || !subject) return { vapid: null, problem: 'VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must all be set' };
  if (!/^(mailto:\S+@\S+|https:\/\/\S+)$/.test(subject)) return { vapid: null, problem: 'VAPID_SUBJECT must be a mailto: address or an https URL' };
  const keysProblem = 'the VAPID keys are not P-256 keys in base64url';
  if (!/^[A-Za-z0-9_-]{87}$/.test(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey)) return { vapid: null, problem: keysProblem };
  try {
    const pub = Buffer.from(publicKey, 'base64url');
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    if (!ecdh.getPublicKey().equals(pub)) return { vapid: null, problem: 'VAPID_PUBLIC_KEY does not belong to VAPID_PRIVATE_KEY' };
  } catch {
    return { vapid: null, problem: keysProblem };
  }
  return { vapid: { publicKey, privateKey, subject }, problem: null };
}

/** Hosts of the browser push services (Chrome and others on FCM, Firefox, Edge, Safari). */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/];

/** Whether an endpoint is a known browser push service (https, default port, no credentials). */
export function isPushService(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  return u.protocol === 'https:' && u.port === '' && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
}

/** Whether the browser's key is a real P-256 point (an invalid one would fail every send). */
export function isUsableKey(p256dh: string): boolean {
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.generateKeys();
    ecdh.computeSecret(Buffer.from(p256dh, 'base64url'));
    return true;
  } catch {
    return false;
  }
}

export type SendResult = { ok: true; status: number } | { ok: false; gone: boolean; status: number | null };
export type PushSender = (sub: WatchPush, payload: WatchPushPayload, opts?: { ttlSec?: number }) => Promise<SendResult>;
export type PushFetch = (url: string, init: { method: string; headers: Record<string, string>; body: Uint8Array; signal: AbortSignal; redirect: 'manual' }) => Promise<{ status: number }>;

/** How long a push service keeps an alert for a device that is offline. */
export const ALERT_TTL_SEC = 6 * 3600;
const SEND_TIMEOUT_MS = 10_000;

export function createPushSender(vapid: Vapid, fetchImpl: PushFetch = (u, i) => fetch(u, i as unknown as RequestInit)): PushSender {
  return async (sub, payload, opts = {}) => {
    if (!isPushService(sub.endpoint)) return { ok: false, gone: true, status: null };
    let details: ReturnType<typeof webpush.generateRequestDetails>;
    try {
      details = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), {
        vapidDetails: vapid,
        TTL: opts.ttlSec ?? ALERT_TTL_SEC,
        contentEncoding: 'aes128gcm',
        urgency: 'normal',
      });
    } catch {
      // A subscription whose keys cannot encrypt can never be delivered.
      return { ok: false, gone: true, status: null };
    }
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(details.headers)) if (k.toLowerCase() !== 'content-length') headers[k] = String(v);
    try {
      const res = await fetchImpl(details.endpoint, { method: 'POST', headers, body: details.body as Uint8Array, signal: AbortSignal.timeout(SEND_TIMEOUT_MS), redirect: 'manual' });
      if (res.status >= 200 && res.status < 300) return { ok: true, status: res.status };
      return { ok: false, gone: res.status === 404 || res.status === 410, status: res.status };
    } catch {
      return { ok: false, gone: false, status: null };
    }
  };
}
