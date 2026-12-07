#!/usr/bin/env node
// The production build must contain no recorded example data and no synthetic test data. Greps .output (server and
// client). The live "example basket" feature ships token mints and example amounts only; its numbers are quoted live.
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib-root.mjs";
import { buildOutputDirs } from "./config.mjs";

const FORBIDDEN = [
  "example-basket.json", // the recorded fixture file name
  "real quotes recorded", // the recorded fixture's label
  "fixtures/recorded", // raw recorded responses
  "snap_test_", // synthetic unit-test snapshot ids
  "Test token ", // synthetic unit-test token names
];
FORBIDDEN.push("round-trip-check.json"); // the recorded round trip (tests only)
FORBIDDEN.push("example-messy.json", "fixtures/messy"); // the recorded messy example and its raw responses
// Also the recorded fixtures' own snapshot ids (unique per recording).
for (const f of ["fixtures/example-basket.json", "fixtures/example-messy.json", "fixtures/round-trip-check.json"]) {
  const fixture = path.join(root, f);
  if (!fs.existsSync(fixture)) continue;
  const id = JSON.parse(fs.readFileSync(fixture, "utf8")).snapshotId;
  if (typeof id === "string") FORBIDDEN.push(id);
}
const dirs = (process.argv[2] || process.env.BUILD_DIR ? [process.argv[2] || process.env.BUILD_DIR] : buildOutputDirs)
  .map((d) => path.resolve(root, d))
  .filter((d) => fs.existsSync(d));
if (!dirs.length) {
  console.error('No build output found. Run "npm run ci:build" first.');
  process.exit(2);
}
const hits = [];
let scanned = 0;
const skip = /(^|\/)(cache|trace|diagnostics|types|dev)(\/|$)/;
for (const dir of dirs) {
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p);
      if (skip.test(rel)) continue;
      if (e.isDirectory()) walk(p);
      else if (/\.(js|mjs|cjs|json|html|css|txt|map)$/.test(e.name)) {
        scanned++;
        const text = fs.readFileSync(p, "utf8");
        const found = FORBIDDEN.filter((s) => text.includes(s));
        if (found.length) hits.push(`${rel}: ${found.length} marker(s), e.g. "${found[0].slice(0, 40)}"`);
      }
    }
  })(dir);
}
if (hits.length) {
  console.error(
    "Production build contains example or test data:\n" +
      [...new Set(hits)]
        .slice(0, 40)
        .map((h) => "  - " + h)
        .join("\n"),
  );
  process.exit(1);
}
console.log(`No recorded example or test data in the production build (${scanned} files scanned).`);
