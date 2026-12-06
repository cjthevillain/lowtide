#!/usr/bin/env node
// Starts the production server (offline, no keys) on a port from the project range, starts Chromium ourselves with a
// remote debugging port from the same range, runs Lighthouse (Node API, mobile defaults) 3x per route, prints a
// per-route median table, fails on any budget, and stops everything by PID.
//
// Why not `lhci autorun`: its chrome-launcher picks its own ports and, under WSL, Windows paths. Launching Chromium
// ourselves and handing Lighthouse the port works the same on plain Linux, WSL and macOS.
// Budgets and routes live in lighthouserc.cjs (single source of truth). Do not loosen them to pass.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import lighthouse from "lighthouse";
import { ciServerEnv } from "./config.mjs";
import { chromePath, freePort, root, startServer, waitForUrl } from "./lib.mjs";

const require = createRequire(import.meta.url);
const rc = require(path.join(root, "lighthouserc.cjs")).ci;
const ROUTES = rc.collect.url.map((u) => new URL(u).pathname);
const RUNS = Number(process.env.LHCI_RUNS || rc.collect.numberOfRuns || 3);
const A = rc.assert.assertions;
const limits = {
  perf: A["categories:performance"][1].minScore,
  a11y: A["categories:accessibility"][1].minScore,
  bp: A["categories:best-practices"][1].minScore,
  lcp: A["largest-contentful-paint"][1].maxNumericValue,
  cls: A["cumulative-layout-shift"][1].maxNumericValue,
  tbt: A["total-blocking-time"][1].maxNumericValue,
};

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const server = startServer(port, ciServerEnv);

let chrome;
let profile;
let code = 1;
try {
  await waitForUrl(base + "/api/health");
  const outDir = path.join(root, ".lighthouseci");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const debugPort = await freePort();
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "lowtide-lh-"));
  chrome = spawn(
    await chromePath(),
    [
      `--remote-debugging-port=${debugPort}`,
      "--headless=new",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  await waitForUrl(`http://127.0.0.1:${debugPort}/json/version`);

  const byRoute = new Map();
  for (const route of ROUTES) {
    for (let i = 1; i <= RUNS; i++) {
      const res = await lighthouse(base + route, {
        port: debugPort,
        output: "json",
        logLevel: "error",
        onlyCategories: ["performance", "accessibility", "best-practices"],
      });
      const lhr = res?.lhr;
      if (!lhr || lhr.runtimeError)
        throw new Error(`Lighthouse failed on ${route}: ${lhr?.runtimeError?.message ?? "no result"}`);
      fs.writeFileSync(path.join(outDir, `lhr-${route.replace(/\W+/g, "_") || "root"}-${i}.json`), JSON.stringify(lhr));
      (byRoute.get(route) ?? byRoute.set(route, []).get(route)).push(lhr);
      console.log(`Lighthouse ${route} run ${i}/${RUNS} done`);
    }
  }
  code = summarize(byRoute) ? 0 : 1;
} catch (e) {
  console.error(e?.stack || e);
} finally {
  await stopChild(chrome);
  await server.stop();
  // Chromium can still be flushing its profile for a moment after exit: retry, and never let clean-up fail the step.
  if (profile) {
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (e) {
      console.warn(`Could not remove the temporary Chromium profile ${profile}: ${e.code || e.message}`);
    }
  }
}
process.exit(code);

/** Stop one child by its PID (SIGTERM, then SIGKILL after 5 s) and wait until it has exited. */
function stopChild(child) {
  return new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once("exit", () => resolve());
    child.kill("SIGTERM");
    setTimeout(() => child.exitCode === null && child.signalCode === null && child.kill("SIGKILL"), 5000).unref();
  });
}

function summarize(byRoute) {
  const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const rows = [];
  for (const [route, l] of byRoute) {
    const g = (fn) => med(l.map(fn));
    rows.push({
      route,
      runs: l.length,
      perf: g((x) => x.categories.performance.score),
      a11y: g((x) => x.categories.accessibility.score),
      bp: g((x) => x.categories["best-practices"].score),
      lcp: g((x) => x.audits["largest-contentful-paint"].numericValue),
      cls: g((x) => x.audits["cumulative-layout-shift"].numericValue),
      tbt: g((x) => x.audits["total-blocking-time"].numericValue),
    });
  }
  const ok = (r) => ({
    perf: r.perf >= limits.perf,
    a11y: r.a11y >= limits.a11y,
    bp: r.bp >= limits.bp,
    lcp: r.lcp <= limits.lcp,
    cls: r.cls <= limits.cls,
    tbt: r.tbt <= limits.tbt,
  });
  const mark = (v) => (v ? " " : "!");
  console.log('\nLighthouse (mobile, median of runs). "!" = over budget');
  const rw = Math.max(12, ...rows.map((r) => r.route.length));
  console.log(`${"route".padEnd(rw)} perf(>=.90)  a11y(>=.95)  bp(>=.95)  LCP ms(<=2500)  CLS(<=.05)  TBT ms(<=200)`);
  let pass = true;
  for (const r of rows) {
    const o = ok(r);
    if (Object.values(o).some((v) => !v)) pass = false;
    console.log(
      `${r.route.padEnd(rw)} ${mark(o.perf)}${r.perf.toFixed(2).padStart(10)}  ${mark(o.a11y)}${r.a11y.toFixed(2).padStart(10)}  ${mark(o.bp)}${r.bp.toFixed(2).padStart(8)}  ${mark(o.lcp)}${Math.round(r.lcp).toString().padStart(12)}  ${mark(o.cls)}${r.cls.toFixed(3).padStart(9)}  ${mark(o.tbt)}${Math.round(r.tbt).toString().padStart(11)}`,
    );
  }
  fs.mkdirSync(path.join(root, "ci-reports"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "ci-reports/lighthouse-summary.json"),
    JSON.stringify({ limits, rows, pass }, null, 2),
  );
  console.log(pass ? "\nLighthouse budgets: PASS" : "\nLighthouse budgets: FAIL");
  return pass;
}
