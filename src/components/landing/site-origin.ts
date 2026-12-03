/**
 * The site's origin ("https://example.app") for absolute links in social meta tags (Open Graph and X need absolute
 * image URLs). VITE_SITE_URL wins when it is set. Otherwise, on the server it is read from the request, honouring a
 * proxy's x-forwarded-proto and x-forwarded-host; in the browser it is the page's own origin.
 */
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader, getRequestUrl } from "@tanstack/react-start/server";

const first = (v: string | undefined) => v?.split(",")[0]?.trim() || undefined;

function configured(): string | null {
  const raw = import.meta.env.VITE_SITE_URL;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export const siteOrigin = createIsomorphicFn()
  .server((): string => {
    const set = configured();
    if (set) return set;
    const url = getRequestUrl();
    const proto = first(getRequestHeader("x-forwarded-proto")) ?? url.protocol.replace(":", "");
    const host = first(getRequestHeader("x-forwarded-host")) ?? url.host;
    return `${proto === "https" ? "https" : "http"}://${host}`;
  })
  .client((): string => configured() ?? window.location.origin);
