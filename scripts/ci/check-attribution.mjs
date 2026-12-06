#!/usr/bin/env node
// Every page that can show data must carry the CoinGecko attribution ("Data: CoinGecko API", or the design's
// "Powered by CoinGecko API"). Static check: the page file or a component it imports must contain the text.
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib.mjs";

const ATTR = /Data: CoinGecko API|Powered by CoinGecko API/;
const read = (f) => fs.readFileSync(f, "utf8");
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const resolveImport = (from, spec) => {
  const base = spec.startsWith("@/")
    ? path.join(root, "src", spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(from), spec)
      : null;
  if (!base) return null;
  return [".tsx", ".ts", "/index.tsx", "/index.ts"].map((x) => base + x).find((f) => fs.existsSync(f)) ?? null;
};
function hasAttribution(file, seen = new Set()) {
  if (seen.has(file)) return false;
  seen.add(file);
  const src = read(file);
  if (ATTR.test(src)) return true;
  for (const m of src.matchAll(/from\s+["']([^"']+)["']/g)) {
    // The contracts define the text but render nothing: a page must import a component that shows it.
    if (m[1] === "@/contracts" || m[1].startsWith("@/contracts/")) continue;
    const f = resolveImport(file, m[1]);
    if (f && hasAttribution(f, seen)) return true;
  }
  return false;
}

// TanStack Start: every .tsx under src/routes is a page, except the root document, pathless layouts (_name.tsx, which
// only wrap pages that carry their own credit) and the dev-only lab pages (they show tokens, not market data).
const isExempt = (rel) =>
  rel.endsWith("/__root.tsx") || /\/_[^/]+\.tsx$/.test(rel) || rel.startsWith("src/routes/lab/");
const pages = walk(path.join(root, "src/routes")).filter((f) => f.endsWith(".tsx"));
const missing = [];
let checked = 0;
for (const p of pages) {
  const rel = path.relative(root, p);
  if (isExempt(rel)) continue;
  checked++;
  if (!hasAttribution(p)) missing.push(rel);
}
if (missing.length) {
  console.error("Pages without CoinGecko attribution:\n" + missing.map((m) => "  - " + m).join("\n"));
  process.exit(1);
}
console.log(`Attribution check passed (${checked} pages).`);
