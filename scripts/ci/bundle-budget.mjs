#!/usr/bin/env node
// JS bundle budget: first-load JS per route/entry (gzip) must be <= BUDGET_KB (default 170). Never raise it to pass.
// Modes (first that applies):
//  1. TanStack Start: the server's start manifest (route-accurate: root entry + the route's chunks).
//  2. Vite: <client dir>/.vite/manifest.json or ../.vite/manifest.json; each entry's static import closure.
//  3. Fallback: every .js file under the client dir counts as its own row (largest first).
// Usage: node scripts/ci/bundle-budget.mjs [clientAssetDir]   (or BUNDLE_DIR=...). Paths come from config.mjs.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { root } from "./lib-root.mjs";
import { clientAssetDirs, startManifestDir, startManifestPattern } from "./config.mjs";

// BUDGET_KB can only make the budget stricter, never looser.
const budgetKb = Math.min(170, Number(process.env.BUDGET_KB || 170));
const gz = new Map();
const gzSize = (abs) => {
  if (!gz.has(abs)) gz.set(abs, zlib.gzipSync(fs.readFileSync(abs), { level: 9 }).length);
  return gz.get(abs);
};
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));

const arg = process.argv[2] || process.env.BUNDLE_DIR;
const clientDir = arg
  ? path.resolve(root, arg)
  : clientAssetDirs.map((d) => path.resolve(root, d)).find((d) => fs.existsSync(d));
let rows = [];
let mode;

const manifestDir = path.join(root, startManifestDir);
const startManifest =
  !arg && fs.existsSync(manifestDir) ? fs.readdirSync(manifestDir).find((f) => startManifestPattern.test(f)) : null;
if (startManifest && clientDir) {
  mode = "start manifest";
  // The file is `var tsrStartManifest = () => ({ routes: {...} })`.
  const { routes } = new Function(
    `${fs.readFileSync(path.join(manifestDir, startManifest), "utf8").replace(/^export .*$/m, "")}\nreturn tsrStartManifest();`,
  )();
  const rootPreloads = routes.__root__.preloads ?? [];
  for (const [route, r] of Object.entries(routes)) {
    // Page routes only: they have preloads and are not API/asset routes.
    if (route === "__root__" || !r.preloads || /\/routes\/api\//.test(r.filePath)) continue;
    const files = [...new Set([...rootPreloads, ...r.preloads])]
      .map((p) => path.join(clientDir, p))
      .filter((f) => f.endsWith(".js") && fs.existsSync(f));
    rows.push({
      route,
      chunks: files.length,
      raw: files.reduce((n, f) => n + fs.statSync(f).size, 0),
      gzip: files.reduce((n, f) => n + gzSize(f), 0),
    });
  }
} else if (clientDir && fs.existsSync(clientDir)) {
  const manifestPath = [
    path.join(clientDir, ".vite/manifest.json"),
    path.join(clientDir, "../.vite/manifest.json"),
    path.join(clientDir, "manifest.json"),
  ].find((p) => fs.existsSync(p));
  if (manifestPath) {
    mode = "vite manifest";
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    for (const [key, entry] of Object.entries(manifest)) {
      if (!entry.isEntry) continue;
      const seen = new Set();
      const visit = (k) => {
        if (seen.has(k) || !manifest[k]) return;
        seen.add(k);
        for (const i of manifest[k].imports ?? []) visit(i);
      };
      visit(key);
      const files = [...seen]
        .map((k) => path.join(clientDir, manifest[k].file))
        .filter((f) => f.endsWith(".js") && fs.existsSync(f));
      rows.push({
        route: entry.name || key,
        chunks: files.length,
        raw: files.reduce((n, f) => n + fs.statSync(f).size, 0),
        gzip: files.reduce((n, f) => n + gzSize(f), 0),
      });
    }
  } else {
    mode = "all client js files";
    rows = walk(clientDir)
      .filter((f) => f.endsWith(".js"))
      .map((f) => ({ route: path.relative(clientDir, f), chunks: 1, raw: fs.statSync(f).size, gzip: gzSize(f) }));
  }
}
if (!rows.length) {
  console.error('No client bundle found. Run "npm run ci:build" first (or pass the client asset dir).');
  process.exit(2);
}
rows.sort((a, b) => b.gzip - a.gzip);

const kb = (n) => (n / 1024).toFixed(1).padStart(7) + " KB";
const w = Math.max(5, ...rows.map((r) => r.route.length));
console.log(`First-load JS per route (budget ${budgetKb} KB gzip, source: ${mode})`);
console.log(`${"Route".padEnd(w)}  ${"gzip".padStart(10)}  ${"raw".padStart(10)}  chunks  status`);
let failed = 0;
for (const r of rows) {
  const over = r.gzip > budgetKb * 1024;
  if (over) failed++;
  console.log(
    `${r.route.padEnd(w)}  ${kb(r.gzip)}  ${kb(r.raw)}  ${String(r.chunks).padStart(6)}  ${over ? "FAIL (+" + ((r.gzip - budgetKb * 1024) / 1024).toFixed(1) + " KB)" : "ok"}`,
  );
}
fs.mkdirSync(path.join(root, "ci-reports"), { recursive: true });
fs.writeFileSync(path.join(root, "ci-reports/bundle-budget.json"), JSON.stringify({ budgetKb, mode, rows }, null, 2));
if (failed) {
  console.error(`\n${failed} route(s) exceed the ${budgetKb} KB gzip first-load JS budget.`);
  process.exit(1);
}
console.log("\nAll routes within budget.");
