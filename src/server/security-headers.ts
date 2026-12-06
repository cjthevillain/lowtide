/**
 * Security headers for every response.
 *
 *  - Every response: nosniff, a strict Referrer-Policy, and a Permissions-Policy that turns off sensors and payment
 *    features the app never uses (clipboard stays on: the Paste button needs it).
 *  - HTML pages also get a Content-Security-Policy, frame protection and, over HTTPS, HSTS.
 *  - JSON and images are fetched, never framed, so they get only the first group and keep their own CORS headers.
 *
 * The CSP allows: this origin; the public Solana RPC (https and wss) plus VITE_SOLANA_RPC_URL when set; the local
 * WebSocket Mobile Wallet Adapter opens to the wallet app on the same Android phone (ws://localhost on a port it picks
 * at random); token logos from the CoinGecko image hosts; data: URIs.
 *
 * Scripts: this origin's files, and inline scripts only with this response's nonce ('nonce-...', never
 * 'unsafe-inline'). The server entry makes a fresh nonce for every request (128 random bits) and the router puts it
 * on every inline script it renders: the wallet pages' early report request (earlyWalletScript), the hydration data
 * the framework streams, scroll restoration. A page with a nonce is `private, no-cache`, so no shared cache ever hands
 * the same nonce to someone else. An HTML response without a nonce allows no inline script at all.
 * Styles keep 'unsafe-inline' (React style attributes and the landing's inline styles). Keys never reach the browser:
 * CoinGecko and Jupiter are called by the server only.
 */

const PUBLIC_RPC = ["https://api.mainnet-beta.solana.com", "wss://api.mainnet-beta.solana.com"];
/** Mobile Wallet Adapter talks to the wallet app on the same phone over a local WebSocket with a random port. */
const MOBILE_WALLET_ADAPTER = "ws://localhost:*";
const LOGO_HOSTS = [
  "https://assets.geckoterminal.com",
  "https://coin-images.coingecko.com",
  "https://assets.coingecko.com",
];
const INLINE = "'unsafe-inline'"; // copy-check: not-copy (a CSP keyword)

function rpcOrigins(env: NodeJS.ProcessEnv): string[] {
  const out: string[] = [];
  for (const raw of [env.VITE_SOLANA_RPC_URL]) {
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (u.protocol !== "https:" && u.protocol !== "http:") continue;
      out.push(u.origin, `${u.protocol === "https:" ? "wss" : "ws"}://${u.host}`);
    } catch {
      /* ignore a malformed value */
    }
  }
  return out;
}

/** A CSP nonce as the server entry makes it: base64 of at least 16 random bytes. */
const NONCE = /^[A-Za-z0-9+/]{22,}={0,2}$/;

export function contentSecurityPolicy(env: NodeJS.ProcessEnv = process.env, nonce?: string): string {
  const connect = ["'self'", ...PUBLIC_RPC, MOBILE_WALLET_ADAPTER, ...rpcOrigins(env)];
  const scripts = nonce && NONCE.test(nonce) ? `script-src 'self' 'nonce-${nonce}'` : "script-src 'self'";
  return [
    "default-src 'self'",
    scripts,
    `style-src 'self' ${INLINE}`,
    `img-src 'self' data: blob: ${LOGO_HOSTS.join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${[...new Set(connect)].join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self'",
  ].join("; ");
}

export const PERMISSIONS_POLICY =
  "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), accelerometer=(), gyroscope=(), magnetometer=()";

/** `nonce` is the one the router put on this response's inline scripts (the server entry makes one per request). */
export function withSecurityHeaders(
  request: Request,
  res: Response,
  env: NodeJS.ProcessEnv = process.env,
  nonce?: string,
): Response {
  const set = (h: Headers) => {
    const put = (k: string, v: string) => {
      if (!h.has(k)) h.set(k, v);
    };
    put("x-content-type-options", "nosniff");
    put("referrer-policy", "strict-origin-when-cross-origin");
    put("permissions-policy", PERMISSIONS_POLICY);
    if ((h.get("content-type") ?? "").toLowerCase().startsWith("text/html")) {
      put("content-security-policy", contentSecurityPolicy(env, nonce));
      // The nonce is for this response only: never kept by a shared cache (no-store stays as it is).
      if (nonce && !/\bno-store\b/i.test(h.get("cache-control") ?? "")) h.set("cache-control", "private, no-cache");
      put("x-frame-options", "DENY");
      const https =
        request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ||
        new URL(request.url).protocol === "https:";
      if (https) put("strict-transport-security", "max-age=15552000");
    }
  };
  try {
    set(res.headers);
    return res;
  } catch {
    const headers = new Headers(res.headers);
    set(headers);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}
