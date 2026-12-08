/**
 * A browser's and a push service's side of a web push, for tests: a browser key pair and auth secret made in memory,
 * the decryption the browser does (RFC 8291, aes128gcm, one record) and the VAPID check a push service does (RFC 8292:
 * an ES256 JWT for the push service's origin, signed with the server's key). Written independently of the web-push
 * package the server uses. Used by the Watch unit tests and the real-API Watch e2e. TEST code: never imported by the app.
 */
import { createDecipheriv, createECDH, createHmac, createPublicKey, randomBytes, verify, type ECDH } from "node:crypto";

/** A browser's push keys: a P-256 key pair and a 16-byte auth secret, as `PushSubscription.toJSON()` gives them. */
export type BrowserKeys = { ua: ECDH; auth: Buffer; p256dh: string; authB64: string };

export function browserKeys(): BrowserKeys {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = randomBytes(16);
  return { ua, auth, p256dh: ua.getPublicKey().toString("base64url"), authB64: auth.toString("base64url") };
}

const hmac = (key: Buffer, data: Buffer) => createHmac("sha256", key).update(data).digest();

/** Decrypt one push body as the browser does; throws when it does not decrypt. Returns the parsed JSON payload. */
export function decryptPush(body: Buffer, ua: ECDH, auth: Buffer): unknown {
  const salt = body.subarray(0, 16);
  const idLen = body[20]!;
  const serverKey = body.subarray(21, 21 + idLen);
  const cipher = body.subarray(21 + idLen);
  const secret = ua.computeSecret(serverKey);
  const prkKey = hmac(auth, secret);
  const ikm = hmac(
    prkKey,
    Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), serverKey, Buffer.from([1])]),
  );
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  let end = plain.length - 1;
  while (end > 0 && plain[end] === 0) end--;
  if (plain[end] !== 2) throw new Error("the last record has no end delimiter");
  return JSON.parse(plain.subarray(0, end).toString("utf8"));
}

/**
 * Check a push's VAPID Authorization header ("vapid t=<jwt>, k=<key>") against the server's public key and the push
 * service URL it was sent for. Throws when anything is off; returns the JWT claims.
 */
export function vapidClaims(
  authorization: string | undefined,
  endpoint: string,
  publicKey: string,
): { aud: string; sub: string; exp: number } {
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(authorization ?? "");
  if (!m) throw new Error("no vapid authorization header");
  const [jwt, k] = [m[1]!, m[2]!];
  if (k !== publicKey) throw new Error("signed with another key");
  const [h, p, s] = jwt.split(".") as [string, string, string];
  const raw = Buffer.from(k, "base64url");
  const key = createPublicKey({
    key: {
      kty: "EC",
      crv: "P-256",
      x: raw.subarray(1, 33).toString("base64url"),
      y: raw.subarray(33).toString("base64url"),
    },
    format: "jwk",
  });
  if (!verify("sha256", Buffer.from(`${h}.${p}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")))
    throw new Error("bad VAPID signature");
  const claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8")) as { aud: string; sub: string; exp: number };
  if (claims.aud !== new URL(endpoint).origin)
    throw new Error(`audience ${claims.aud} is not ${new URL(endpoint).origin}`);
  return claims;
}
