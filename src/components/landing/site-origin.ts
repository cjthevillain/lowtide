/**
 * The site's origin ("https://example.app") for absolute links in social meta tags (Open Graph and X need absolute
 * image URLs). On the server it follows publicOrigin (VITE_SITE_URL, which production should set); in the browser it
 * is VITE_SITE_URL or the page's own origin.
 */
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest, getRequestHeader } from "@tanstack/react-start/server";
import { configuredOrigin, publicOrigin } from "@/contracts/client";

export const siteOrigin = createIsomorphicFn()
  .server((): string =>
    publicOrigin({
      url: getRequest().url,
      header: getRequestHeader,
      configured: import.meta.env.VITE_SITE_URL,
      production: import.meta.env.PROD,
    }),
  )
  .client((): string => configuredOrigin(import.meta.env.VITE_SITE_URL) ?? window.location.origin);
