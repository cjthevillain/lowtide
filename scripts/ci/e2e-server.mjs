#!/usr/bin/env node
// The server Playwright's webServer block starts for a plain `npx playwright test`: the production build, offline and
// without keys, on the port it is given (PORT). It reuses the build in .output/ when there is one and builds it first
// when there is none. After changing the code, run `npm run build` (or `npm run e2e`) so the tests see the change.
// The server runs in this process, so stopping this process stops it.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { buildMarkers, ciServerEnv } from "./config.mjs";
import { root } from "./lib-root.mjs";

const built = () => buildMarkers.every((f) => fs.existsSync(path.join(root, f)));
if (!built()) {
  console.log("e2e server: no build in .output/, building it first (npm run build)...");
  const r = spawnSync("npm", ["run", "build"], { cwd: root, stdio: "inherit" });
  if (r.status !== 0 || !built()) {
    console.error("e2e server: the build failed, so there is nothing to test.");
    process.exit(1);
  }
} else {
  console.log("e2e server: using the build in .output/ (run npm run build after changing the code).");
}
Object.assign(process.env, ciServerEnv, { NODE_ENV: "production", HOST: "127.0.0.1" });
await import(pathToFileURL(path.join(root, buildMarkers[0])).href);
