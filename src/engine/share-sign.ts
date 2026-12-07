/**
 * Signs and checks the biggest leak in a share link, so a link can never put a leak under Lowtide's name that the
 * server did not make. HMAC-SHA256 with SHARE_SECRET (server only, never logged), over the facts the card shows
 * (leakSigningText); the link keeps the first 16 hex characters. Without a secret, links never carry a leak.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { SHARE_SIG_PATTERN, leakFits, leakSigningText, type LeakFacts, type SignedLeak } from "@/contracts";

/** A secret shorter than this is not used: 32 or more random characters. */
export const SHARE_SECRET_MIN = 32;

type Env = Record<string, string | undefined>;

/** The signing secret, or null when it is not set or too short (the leak line is then off). */
export function shareSecret(env: Env = process.env): string | null {
  const v = env.SHARE_SECRET?.trim();
  return v && v.length >= SHARE_SECRET_MIN ? v : null;
}

/** One line for the server log at start: whether the leak line is on. Never the value. */
export function shareSecretNote(env: Env = process.env): string {
  const v = env.SHARE_SECRET?.trim();
  if (!v) return "SHARE_SECRET is not set: share cards show the % real only, without the biggest-leak line.";
  if (v.length < SHARE_SECRET_MIN)
    return `SHARE_SECRET is shorter than ${SHARE_SECRET_MIN} characters, so it is not used: share cards show the % real only.`;
  return "SHARE_SECRET is set: share links may carry the biggest-leak line, signed.";
}

type Facts = { pct: number; example: boolean; about: boolean };

/** The 16-hex signature of a leak on a card with these facts. */
export function signLeak(secret: string, f: Facts, l: LeakFacts): string {
  return createHmac("sha256", secret).update(leakSigningText(f, l), "utf8").digest("hex").slice(0, 16);
}

/**
 * The leak when its signature checks out (compared in constant time) and it fits every rule at these facts; else null,
 * and the card is the plain one. Never throws.
 */
export function verifiedLeak(secret: string | null, f: Facts, l: SignedLeak | null): SignedLeak | null {
  if (!secret || !l || !SHARE_SIG_PATTERN.test(l.sig) || !leakFits(f.pct, f.about, l)) return null;
  const want = Buffer.from(signLeak(secret, f, l), "utf8");
  const got = Buffer.from(l.sig, "utf8");
  return want.length === got.length && timingSafeEqual(want, got) ? l : null;
}
