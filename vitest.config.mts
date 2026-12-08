import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // The real marker is only meaningful inside the Start build (import protection); tests run plain Node.
      "@tanstack/react-start/server-only": path.resolve(import.meta.dirname, "src/test/server-only-stub.ts"),
    },
  },
  test: {
    environment: "node",
    // No signing secret from the shell: a test that signs a share link passes its own.
    env: { SHARE_SECRET: "" },
    // e2e/support/*.test.ts check the screen tests' own data (its contracts, its alerts); the Playwright specs are *.spec.ts.
    include: ["src/**/*.test.ts", "scripts/**/*.test.ts", "fixtures/**/*.test.ts", "e2e/**/*.test.ts"],
  },
});
