/**
 * The site's public origin ("https://example.app") for absolute links: the Blink's links and icons, and the social
 * meta tags (Open Graph and X need absolute image URLs). One rule for the server routes and the page loaders.
 *
 * VITE_SITE_URL wins when it is set, and production should always set it. Without it:
 *  - in production, the request's own host. Forwarded host and proto headers are not trusted there: they are not part
 *    of a cache key, so one request could leave a cached page or Blink pointing at another host. The scheme is https,
 *    except for a local or private host (a build tried on this machine or a LAN), which keeps the request's own.
 *  - in development, the request as a proxy saw it (x-forwarded-proto and x-forwarded-host, e.g. a tunnel).
 * A host that is not a plain host name is ignored.
 */
export type OriginInput = {
  /** The request URL. */
  url: string;
  /** A request header by name (lower case). */
  header: (name: string) => string | null | undefined;
  /** VITE_SITE_URL as built in. */
  configured: string | undefined;
  production: boolean;
};

const HOST = /^[A-Za-z0-9.-]{1,253}(?::\d{1,5})?$/;
const LOCAL =
  /^(localhost|[^:]+\.localhost|127\.[\d.]+|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+|\[::1\])(:\d+)?$/i;
const first = (v: string | null | undefined) => v?.split(",")[0]?.trim() || undefined;

/** VITE_SITE_URL's origin, or null when it is not set or not a URL. */
export function configuredOrigin(configured: string | undefined): string | null {
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch {
    return null;
  }
}

export function publicOrigin({ url, header, configured, production }: OriginInput): string {
  const set = configuredOrigin(configured);
  if (set) return set;
  const own = new URL(url);
  const scheme = own.protocol.replace(":", "");
  if (production) return `${LOCAL.test(own.host) ? scheme : "https"}://${own.host}`;
  const proto = first(header("x-forwarded-proto")) ?? scheme;
  const fwdHost = first(header("x-forwarded-host"));
  const host = fwdHost && HOST.test(fwdHost) ? fwdHost : own.host;
  return `${proto === "https" ? "https" : "http"}://${host}`;
}
