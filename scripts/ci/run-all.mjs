#!/usr/bin/env node
// Local CI runner. Runs every step in order, keeps going after a failure and prints a PASS/FAIL summary with timings.
// Exit code is 1 if any step failed. Set CI_ONLY=lint,unit to run a subset.
import { spawn } from "node:child_process";
import { root } from "./lib.mjs";

const env = { LOWTIDE_OFFLINE: "1", CI: "1" };
const steps = [
  ["lint", "npm run lint"],
  ["format", "npm run format:check"],
  ["typecheck", "npm run typecheck"],
  ["unit", "npm test"],
  ["hygiene:secrets", "npm run hygiene:secrets"],
  ["hygiene:strings", "npm run hygiene:strings"],
  ["hygiene:addresses", "npm run hygiene:addresses"],
  ["hygiene:attribution", "npm run hygiene:attribution"],
  ["hygiene:typography", "npm run hygiene:typography"],
  ["hygiene:design", "npm run hygiene:design"],
  ["build", "npm run ci:build"],
  ["hygiene:demo-data", "npm run hygiene:demo"],
  ["budget:bundle", "npm run budget:bundle"],
  ["e2e:browsers", "npx playwright install chromium"],
  ["e2e", "npm run e2e"],
  ["lighthouse", "npm run lighthouse"],
];
const only = process.env.CI_ONLY?.split(",");
const results = [];
for (const [name, cmd] of steps) {
  if (only && !only.includes(name)) continue;
  console.log(`\n\n===== ${name}: ${cmd} =====`);
  const t0 = Date.now();
  const code = await new Promise((resolve) => {
    const p = spawn(cmd, { cwd: root, shell: true, stdio: "inherit", env: { ...process.env, ...env } });
    p.on("exit", (c) => resolve(c ?? 1));
  });
  results.push({ name, ok: code === 0, secs: (Date.now() - t0) / 1000 });
}
const w = Math.max(...results.map((r) => r.name.length));
console.log("\n\n==================== CI summary ====================");
for (const r of results)
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name.padEnd(w)}  ${r.secs.toFixed(1).padStart(7)}s`);
const failed = results.filter((r) => !r.ok);
console.log(
  `\n${results.length - failed.length}/${results.length} passed${failed.length ? "; failed: " + failed.map((f) => f.name).join(", ") : ""}`,
);
process.exit(failed.length ? 1 : 0);
