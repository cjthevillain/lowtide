// Shared helpers for CI scripts: ports from the project range and PID-scoped server management (never pkill by pattern).
import net from "node:net";
import { spawn } from "node:child_process";

import { portRange, startSpec } from "./config.mjs";
import { root } from "./lib-root.mjs";
export { root };

const claimed = new Set();

function canListen(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

/** The first free port in the project range (4310-4314 by default). Ports handed out by this process are not reused. */
export async function freePort() {
  const [lo, hi] = portRange;
  for (let p = lo; p <= hi; p++) {
    if (claimed.has(p)) continue;
    if (await canListen(p)) {
      claimed.add(p);
      return p;
    }
  }
  throw new Error(`No free port in ${lo}-${hi}. Stop the process using it (by its PID) or set LOWTIDE_PORTS.`);
}

/** Start the production server (see config.mjs) on a port. Returns { child, stop }. stop() signals only that child. */
export function startServer(port, env = {}) {
  const [bin, args, specEnv = {}] = startSpec(port);
  const child = spawn(bin, args, {
    cwd: root,
    env: { ...process.env, NODE_ENV: "production", ...specEnv, ...env },
    stdio: ["ignore", "inherit", "inherit"],
  });
  const stop = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.once("exit", () => resolve());
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 5000).unref();
    });
  return { child, stop };
}

export async function waitForUrl(url, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {
      /* not up yet: retry */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

/** Path of the Playwright-installed chromium (used for e2e and Lighthouse), or CHROME_PATH if set. */
export async function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const { chromium } = await import("@playwright/test");
  return chromium.executablePath();
}
