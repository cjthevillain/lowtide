#!/usr/bin/env node
// Runs Playwright against the production server (`.output/server/index.mjs`, offline, no keys) on a port from the
// project range. The server is started and stopped by its PID here. Run `npm run build` first.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ciServerEnv } from './config.mjs';
import { freePort, root, startServer, waitForUrl } from './lib.mjs';

const port = await freePort();
const server = startServer(port, ciServerEnv);
let code = 1;
try {
  await waitForUrl(`http://127.0.0.1:${port}/api/health`);
  code = await new Promise((resolve) => {
    const t = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', ...process.argv.slice(2)], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, E2E_BASE_URL: `http://127.0.0.1:${port}` },
    });
    t.on('exit', (c) => resolve(c ?? 1));
  });
} catch (e) {
  console.error(e.message);
} finally {
  await server.stop();
}
process.exit(code);
