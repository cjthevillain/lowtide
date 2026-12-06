import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { clientIp, IpRateLimiter } from "./rate-limit";

/**
 * Private preview gate. With PREVIEW_PASSWORD unset it does nothing (local dev, CI, the public launch).
 *
 * With it set, every request needs the password, except:
 *  - GET/HEAD /api/health (the container healthcheck);
 *  - the service worker, the web manifest and the favicon, which hold nothing private and which some browsers fetch
 *    without the page's cookies (an installed home-screen app, a service worker update check).
 *
 * The password is accepted two ways:
 *  - a cookie set by the password page (POST /_preview). The cookie holds an HMAC of a fixed label keyed by the
 *    password, never the password itself, so changing PREVIEW_PASSWORD signs everyone out. HttpOnly, SameSite=Lax,
 *    Secure over HTTPS, 30 days. A cookie (not Basic auth) because an installed home-screen app keeps no Basic login.
 *  - HTTP Basic auth with any username (scripts: `npm run smoke:live` with SMOKE_BASIC_AUTH, curl).
 *
 * Without it, a page navigation gets the password page (401) and anything else a plain 401. Password tries are
 * limited per IP. Every response carries `X-Robots-Tag: noindex` while the gate is on.
 *
 * The built static files (.output/public: hashed JS/CSS, images, the hero posters) are served by the production server
 * before this entry runs, so they are not gated. They hold no data and no keys. The hero video (/media/) is answered
 * by the server entry after this gate, so it is gated like a page (the page's video requests carry its cookie).
 */

export const PREVIEW_PATH = "/_preview";
const COOKIE = "lt_preview";
const COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60;
const OPEN_FILES = new Set(["/sw.js", "/manifest.webmanifest", "/favicon.ico"]);

/** Password tries: bursts of 10, then one every 30 seconds per IP. */
const tries = new IpRateLimiter({ capacity: 10, refillPerSec: 1 / 30 });

function gatePassword(env: NodeJS.ProcessEnv): string | null {
  const p = env.PREVIEW_PASSWORD;
  return p && p.length > 0 ? p : null;
}

/** Constant-time compare: both sides are hashed first, so a length difference leaks nothing either. */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

/** The cookie value for a password. */
export function previewToken(password: string): string {
  return createHmac("sha256", password).update("lowtide-preview-v1").digest("base64url");
}

/** Password from an HTTP Basic `Authorization` header (any username), or null. */
export function basicPassword(header: string | null): string | null {
  const m = /^Basic\s+([A-Za-z0-9+/=_-]+)\s*$/i.exec(header ?? "");
  if (!m?.[1]) return null;
  const decoded = Buffer.from(m[1], "base64").toString("utf8");
  const i = decoded.indexOf(":");
  return i < 0 ? null : decoded.slice(i + 1);
}

function cookieValue(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

function isOpen(request: Request, path: string): boolean {
  const read = request.method === "GET" || request.method === "HEAD";
  return read && (path === "/api/health" || OPEN_FILES.has(path));
}

function hasAccess(request: Request, password: string): boolean {
  const cookie = cookieValue(request.headers.get("cookie"), COOKIE);
  if (cookie !== null && safeEqual(cookie, previewToken(password))) return true;
  const given = basicPassword(request.headers.get("authorization"));
  return given !== null && safeEqual(given, password);
}

function isHttps(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto === "https" || new URL(request.url).protocol === "https:";
}

/** A same-site path to return to after the password page; anything else becomes "/". */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || raw.startsWith(PREVIEW_PATH))
    return "/";
  // Control characters (codes 0–31) never belong in a return path.
  return [...raw].some((c) => c.charCodeAt(0) < 32) ? "/" : raw.slice(0, 2000);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function passwordPage(next: string, wrong: boolean, status: number): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="color-scheme" content="dark"><title>Lowtide preview</title>
<style>
*{box-sizing:border-box}html,body{height:100%;margin:0}
body{display:grid;place-items:center;padding:24px;background:#07080B;color:#F2F2F5;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:360px}h1{font-size:22px;line-height:1.25;margin:0 0 8px;font-weight:600}
p{margin:0 0 24px;color:#B4B4BC}label{display:block;font-size:14px;margin:0 0 8px;color:#D6D6DC}
input{width:100%;height:48px;padding:0 14px;border-radius:12px;border:1px solid #2A2D36;background:#0F1117;color:#F2F2F5;font:inherit}
input:focus{outline:2px solid #62E0FF;outline-offset:2px}
button{width:100%;height:48px;margin-top:16px;border:0;border-radius:12px;background:#F2F2F5;color:#07080B;font:inherit;font-weight:600;cursor:pointer}
.err{margin:12px 0 0;color:#FF9C8A;font-size:14px}
</style></head><body><main>
<h1>Lowtide preview</h1><p>This preview is private. Enter the password to open it.</p>
<form method="post" action="${PREVIEW_PATH}">
<input type="hidden" name="next" value="${esc(next)}">
<label for="pw">Password</label>
<input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
${wrong ? '<p class="err" role="alert">That password didn\'t match. Try again.</p>' : ""}
<button type="submit">Open preview</button>
</form></main></body></html>`;
  return new Response(html, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function denied(): Response {
  return new Response("Password required", {
    status: 401,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

async function unlock(request: Request, password: string): Promise<Response> {
  // Every try costs a token, right or wrong, so a limited IP can't keep guessing until one comes back as a redirect.
  const wait = tries.take(clientIp(request));
  if (wait > 0) {
    return new Response(`Too many tries. Try again in ${wait} seconds.`, {
      status: 429,
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "retry-after": String(wait),
        "cache-control": "no-store",
      },
    });
  }
  let given = "";
  let next = "/";
  try {
    const form = new URLSearchParams((await request.text()).slice(0, 4096));
    given = form.get("password") ?? "";
    next = safeNext(form.get("next"));
  } catch {
    /* treat as a wrong password */
  }
  if (given && safeEqual(given, password)) {
    const secure = isHttps(request) ? "; Secure" : "";
    return new Response(null, {
      status: 303,
      headers: {
        location: next,
        "set-cookie": `${COOKIE}=${previewToken(password)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SEC}; HttpOnly; SameSite=Lax${secure}`,
        "cache-control": "no-store",
      },
    });
  }
  return passwordPage(next, true, 401);
}

/**
 * Returns the response to send instead of the app (the password page, a 401, the unlock redirect), or null to let
 * the request through.
 */
export async function previewGate(request: Request, env: NodeJS.ProcessEnv = process.env): Promise<Response | null> {
  const password = gatePassword(env);
  if (!password) return null;
  const url = new URL(request.url);
  if (url.pathname === PREVIEW_PATH) {
    if (request.method === "POST") return unlock(request, password);
    return passwordPage(safeNext(url.searchParams.get("next")), false, 401);
  }
  if (isOpen(request, url.pathname) || hasAccess(request, password)) return null;
  const navigation =
    (request.method === "GET" || request.method === "HEAD") &&
    (request.headers.get("accept") ?? "").includes("text/html");
  return navigation ? passwordPage(safeNext(url.pathname + url.search), false, 401) : denied();
}

/** Adds `X-Robots-Tag: noindex` while the gate is on. Returns the same response when it is off. */
export function withNoindex(res: Response, env: NodeJS.ProcessEnv = process.env): Response {
  if (!gatePassword(env)) return res;
  try {
    res.headers.set("x-robots-tag", "noindex");
    return res;
  } catch {
    const headers = new Headers(res.headers);
    headers.set("x-robots-tag", "noindex");
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}
