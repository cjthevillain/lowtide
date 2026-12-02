import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { compressResponse } from "@/server/compress";
import { withSecurityHeaders } from "@/server/security-headers";

/**
 * Custom Start server entry: the stock handler plus security headers and gzip for HTML and JSON responses. Static
 * assets are precompressed at build time (Nitro `compressPublicAssets`); the `content-encoding` check makes the gzip
 * step a no-op behind a proxy that already compresses.
 */
export default createServerEntry({
  async fetch(request) {
    return withSecurityHeaders(request, compressResponse(request, await handler.fetch(request)));
  },
});
