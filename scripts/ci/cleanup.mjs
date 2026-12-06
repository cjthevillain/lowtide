#!/usr/bin/env node
// End-of-job cleanup for shared self-hosted runners: remove build/test output and stop stray processes that
// were started FROM THIS WORKSPACE (matched by their working directory via /proc, one PID at a time; never pkill).
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib-root.mjs";

if (process.platform === "linux") {
  for (const d of fs.readdirSync("/proc").filter((x) => /^\d+$/.test(x))) {
    const pid = Number(d);
    if (pid === process.pid || pid === process.ppid) continue;
    try {
      if (fs.readlinkSync(`/proc/${pid}/cwd`) === root) {
        const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0")[0];
        if (/node|chrome|chromium|headless_shell/.test(cmd)) {
          process.kill(pid, "SIGTERM");
          console.log("stopped stray process", pid, path.basename(cmd));
        }
      }
    } catch {
      // not ours, gone, or not readable: leave it alone
    }
  }
}
for (const d of [
  ".output",
  ".nitro",
  "dist",
  ".data",
  ".e2e",
  "test-results",
  "playwright-report",
  ".lighthouseci",
  "ci-reports",
]) {
  if (process.env.KEEP_REPORTS && ["playwright-report", ".lighthouseci", "ci-reports"].includes(d)) continue;
  fs.rmSync(path.join(root, d), { recursive: true, force: true });
}
console.log("cleanup done");
