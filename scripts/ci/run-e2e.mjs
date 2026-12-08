#!/usr/bin/env node
// Runs Playwright against the production server (`.output/server/index.mjs`, offline, no keys) on a port from the
// project range. The servers are started and stopped by their PIDs here. Run `npm run build` first. Arguments go
// straight to `playwright test`: `npm run e2e -- e2e/wallet --project=mobile`, `npm run e2e -- --repeat-each=3`.
//
// A second instance of the same build serves the real-API Watch test (e2e/watch/real-api.spec.ts): still offline, with
// a VAPID pair made here in memory (passed to that server through its environment only: never written, never
// printed), a temporary data folder that is deleted afterwards, and the push test hook pointing at a local mock push
// service (push-sink.mjs), so no push ever reaches a real push service.
//
// Both servers sign share links with a SHARE_SECRET made here for this run (random, in memory, never written or
// printed). Playwright gets the same value as E2E_SHARE_SECRET, so its test reports carry signed leaks the server
// accepts.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import webpush from "web-push";
import { buildMarkers, ciServerEnv } from "./config.mjs";
import { freePort, root, startServer, waitForUrl } from "./lib.mjs";
import { startPushSink } from "./push-sink.mjs";

// No build, no server: say so now rather than after the wait for a server that never comes up.
const missing = buildMarkers.filter((f) => !fs.existsSync(path.join(root, f)));
if (missing.length) {
  console.error(`No build found (${missing.join(", ")} is missing). Run \`npm run build\` first, then npm run e2e.`);
  process.exit(1);
}

const shareSecret = randomBytes(32).toString("hex");
const port = await freePort();
const server = startServer(port, { ...ciServerEnv, SHARE_SECRET: shareSecret });
let watchServer = null;
let sink = null;
let dataDir = null;
let code = 1;
try {
  const sinkPort = await freePort();
  sink = await startPushSink(sinkPort);
  const watchPort = await freePort();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lowtide-e2e-watch-"));
  const vapid = webpush.generateVAPIDKeys();
  watchServer = startServer(watchPort, {
    ...ciServerEnv,
    SHARE_SECRET: shareSecret,
    VAPID_PUBLIC_KEY: vapid.publicKey,
    VAPID_PRIVATE_KEY: vapid.privateKey,
    VAPID_SUBJECT: "https://lowtide.test/e2e",
    LOWTIDE_DATA_DIR: dataDir,
    LOWTIDE_E2E_PUSH_SINK: sink.url,
  });
  await waitForUrl(`http://127.0.0.1:${port}/api/health`);
  await waitForUrl(`http://127.0.0.1:${watchPort}/api/health`);
  code = await new Promise((resolve) => {
    const t = spawn(
      process.execPath,
      [path.join(root, "node_modules/@playwright/test/cli.js"), "test", ...process.argv.slice(2)],
      {
        cwd: root,
        stdio: "inherit",
        env: {
          ...process.env,
          E2E_BASE_URL: `http://127.0.0.1:${port}`,
          E2E_WATCH_BASE_URL: `http://127.0.0.1:${watchPort}`,
          E2E_PUSH_SINK_URL: sink.url,
          E2E_SHARE_SECRET: shareSecret,
        },
      },
    );
    t.on("exit", (c) => resolve(c ?? 1));
  });
} catch (e) {
  console.error(e.message);
} finally {
  await Promise.all([server.stop(), watchServer?.stop()]);
  await sink?.close();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
}
process.exit(code);
