import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import path from "node:path";

/**
 * A week of cache for each file in public/landing (the landing pictures and the hero poster). Not a year: these keep
 * their names when they change (the hero poster carries the media version in its URL, so it changes with the video).
 * One rule per file rather than /landing/**, so a missing name still gets the 404 page's own no-cache header. Hashed
 * /assets/ files keep Nitro's year.
 */
function landingCacheRules() {
  const dir = path.resolve(import.meta.dirname, "public/landing");
  const headers = { "cache-control": "public, max-age=604800" };
  return Object.fromEntries(fs.readdirSync(dir).map((f) => [`/landing/${f}`, { headers }]));
}

export default defineConfig({
  // Dev server: port 4310, the first of the project's port range (LOWTIDE_PORTS, see the README's "Run it locally").
  server: { port: 4310, strictPort: true },
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  // The share card renderer uses a native image library (.node binary): keep it out of the dependency optimizer and
  // out of the server bundle, so it loads from node_modules at runtime.
  optimizeDeps: { exclude: ["@resvg/resvg-js"] },
  ssr: { external: ["@resvg/resvg-js"] },
  plugins: [
    // Order matters: Start first, then Nitro (server output), then React.
    tanstackStart({
      server: { entry: "server-entry" },
      // Route code splitting (autoCodeSplitting) is on by default in Start 1.170: one chunk per route.
    }),
    // Node server build: `node .output/server/index.mjs` (honours PORT and HOST). On boot the plugins start the Watch
    // loop (off when offline or without VAPID keys), say when VITE_SITE_URL is missing, and say whether share links may
    // carry the biggest leak.
    nitro({
      preset: "node-server",
      plugins: [
        "./src/server/plugins/watcher.ts",
        "./src/server/plugins/site-url.ts",
        "./src/server/plugins/share-secret.ts",
      ],
      compressPublicAssets: { gzip: true, brotli: true },
      routeRules: landingCacheRules(),
    }),
    viteReact(),
    tailwindcss(),
  ],
});
