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
 * at random); token logos from the CoinGecko image hosts; data: URIs. Inline scripts and styles are allowed because
 * the framework streams its hydration data inline and the page has no nonce support. Keys never reach the browser: CoinGecko and Jupiter
 * are called by the server only.
 */

const PUBLIC_RPC = ['https://api.mainnet-beta.solana.com', 'wss://api.mainnet-beta.solana.com'];
/** Mobile Wallet Adapter talks to the wallet app on the same phone over a local WebSocket with a random port. */
const MOBILE_WALLET_ADAPTER = 'ws://localhost:*';
const LOGO_HOSTS = ['https://assets.geckoterminal.com', 'https://coin-images.coingecko.com', 'https://assets.coingecko.com'];
const INLINE = "'unsafe-inline'"; // copy-check: not-copy (a CSP keyword)

function rpcOrigins(env: NodeJS.ProcessEnv): string[] {
  const out: string[] = [];
  for (const raw of [env.VITE_SOLANA_RPC_URL]) {
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
      out.push(u.origin, `${u.protocol === 'https:' ? 'wss' : 'ws'}://${u.host}`);
    } catch {
      /* ignore a malformed value */
    }
  }
  return out;
}

export function contentSecurityPolicy(env: NodeJS.ProcessEnv = process.env): string {
  const connect = ["'self'", ...PUBLIC_RPC, MOBILE_WALLET_ADAPTER, ...rpcOrigins(env)];
  return [
    "default-src 'self'",
    `script-src 'self' ${INLINE}`,
    `style-src 'self' ${INLINE}`,
    `img-src 'self' data: blob: ${LOGO_HOSTS.join(' ')}`,
    "font-src 'self' data:",
    `connect-src ${[...new Set(connect)].join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "worker-src 'self'",
  ].join('; ');
}

export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), accelerometer=(), gyroscope=(), magnetometer=()';

export function withSecurityHeaders(request: Request, res: Response, env: NodeJS.ProcessEnv = process.env): Response {
  const set = (h: Headers) => {
    const put = (k: string, v: string) => {
      if (!h.has(k)) h.set(k, v);
    };
    put('x-content-type-options', 'nosniff');
    put('referrer-policy', 'strict-origin-when-cross-origin');
    put('permissions-policy', PERMISSIONS_POLICY);
    if ((h.get('content-type') ?? '').toLowerCase().startsWith('text/html')) {
      put('content-security-policy', contentSecurityPolicy(env));
      put('x-frame-options', 'DENY');
      const https = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https' || new URL(request.url).protocol === 'https:';
      if (https) put('strict-transport-security', 'max-age=15552000');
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
