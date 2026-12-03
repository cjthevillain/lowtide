import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  // Dev server: ports 4310-4314 are reserved for this project on the shared machine (see docs/ARCHITECTURE.md).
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
    // Node server build: `node .output/server/index.mjs` (honours PORT and HOST). The plugin starts the Watch loop on
    // boot (off when offline or without VAPID keys).
    nitro({ preset: "node-server", plugins: ["./src/server/plugins/watcher.ts"], compressPublicAssets: { gzip: true, brotli: true } }),
    viteReact(),
    tailwindcss(),
  ],
});
