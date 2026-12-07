import { definePlugin } from "nitro";
import { configuredOrigin } from "@/contracts/origin";

/**
 * Production needs VITE_SITE_URL (built in) for the absolute links in the Blink and the social meta tags. Without it
 * each request's own host is used and forwarded host headers are ignored (src/contracts/origin.ts); the boot log says
 * so once.
 */
export default definePlugin(() => {
  if (import.meta.env.PROD && !configuredOrigin(import.meta.env.VITE_SITE_URL))
    console.warn("[site] VITE_SITE_URL is not set: links use each request’s own host. Set it at build time.");
});
