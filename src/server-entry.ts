import { randomBytes } from "node:crypto";
import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { apiRefusal } from "@/server/api-routes";
import { compressResponse } from "@/server/compress";
import { mediaResponse } from "@/server/media";
import { previewGate, withNoindex } from "@/server/preview-gate";
import { withSecurityHeaders } from "@/server/security-headers";

/**
 * Custom Start server entry: the stock handler plus security headers and gzip for HTML and JSON responses. Static
 * assets are precompressed at build time (Nitro `compressPublicAssets`); the `content-encoding` check makes the gzip
 * step a no-op behind a proxy that already compresses.
 *
 * Every request gets a fresh CSP nonce (128 random bits, base64). The router puts it on every inline script it renders
 * (src/router.tsx reads it from the request context) and the CSP header of the same response allows exactly that
 * nonce (src/server/security-headers.ts), so no inline script needs 'unsafe-inline'.
 *
 * Under /api/ a path with no API route answers a JSON 404 and a method the route does not take a JSON 405 with an
 * Allow header (src/server/api-routes.ts), before the page renderer could answer HTML.
 *
 * /media/<name> streams the hero video from media/ with byte ranges (src/server/media.ts): Safari plays video only
 * from a server that answers ranges, and the static files in .output/public are sent whole. Not compressed.
 *
 * With PREVIEW_PASSWORD set (a private preview deployment) the preview gate runs first: every request except the
 * healthcheck and a few public files needs the password, and every response carries `X-Robots-Tag: noindex`
 * (src/server/preview-gate.ts). Unset, the gate does nothing.
 */
export default createServerEntry({
  async fetch(request) {
    const gated = await previewGate(request);
    if (gated) return withNoindex(withSecurityHeaders(request, gated));
    const media = await mediaResponse(request);
    if (media) return withNoindex(withSecurityHeaders(request, media));
    const refused = apiRefusal(request.method, new URL(request.url).pathname);
    if (refused) return withNoindex(withSecurityHeaders(request, compressResponse(request, refused)));
    const nonce = randomBytes(16).toString("base64");
    const res = await handler.fetch(request, { context: { nonce } });
    return withNoindex(withSecurityHeaders(request, compressResponse(request, res), process.env, nonce));
  },
});
