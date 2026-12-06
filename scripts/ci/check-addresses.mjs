#!/usr/bin/env node
// No wallet addresses of real third parties anywhere in the repo.
//  - JSON under fixtures/: an address may only sit under a field that names a token, pool, route or program
//    (mint, address, ammKey, ...). Owner-type fields (owner, pubkey, authority, tx_from_address, ...) fail.
//  - Every other file: each address must be listed, with what it is, in scripts/ci/public-addresses.json.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ADDR, PUBLIC_KEYS, fieldOf, isAddress } from "./address-rules.mjs";
import { root } from "./lib.mjs";

const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
const files = [
  ...new Set([...git("ls-files").split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")]),
].filter(Boolean);
const allow = JSON.parse(fs.readFileSync(path.join(root, "scripts/ci/public-addresses.json"), "utf8"));

const BINARY = /\.(png|jpe?g|gif|ico|webp|woff2?|svg)$/i;

const problems = [];
function walkJson(v, keyPath, file) {
  if (typeof v === "string") {
    for (const m of v.matchAll(ADDR)) {
      if (!isAddress(m[0])) continue;
      const key = fieldOf(keyPath);
      if (!PUBLIC_KEYS.test(key) && !allow[m[0]])
        problems.push(`${file}: address under "${keyPath.join(".")}" is not a token, pool or program field`);
    }
  } else if (Array.isArray(v)) v.forEach((x, i) => walkJson(x, [...keyPath, i], file));
  else if (v && typeof v === "object") {
    // In our own payloads `address` is the WALLET: it must be the example placeholder or a generated test key.
    const ours = typeof v.kind === "string" && /^(wallet_report|token_detail|round_trip_check)$/.test(v.kind);
    for (const [k, x] of Object.entries(v)) {
      if (ours && k === "address" && typeof x === "string" && isAddress(x) && !allow[x]) {
        problems.push(
          `${file}: wallet address at "${[...keyPath, k].join(".")}" (use the example placeholder or a generated test key)`,
        );
        continue;
      }
      walkJson(x, [...keyPath, k], file);
    }
  }
}

let seen = 0;
for (const f of files) {
  if (BINARY.test(f) || f === "package-lock.json" || f === "scripts/ci/public-addresses.json") continue;
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, "utf8");
  if (f.startsWith("fixtures/") && f.endsWith(".json")) {
    walkJson(JSON.parse(text), [], f);
    continue;
  }
  text.split("\n").forEach((line, i) => {
    for (const m of line.matchAll(ADDR)) {
      if (!isAddress(m[0])) continue;
      seen++;
      if (!allow[m[0]])
        problems.push(`${f}:${i + 1}: ${m[0].slice(0, 6)}... is not in scripts/ci/public-addresses.json`);
    }
  });
}

if (problems.length) {
  console.error(
    "Address check FAILED (no third-party wallet addresses in the repo):\n" +
      [...new Set(problems)].map((p) => "  - " + p).join("\n"),
  );
  process.exit(1);
}
console.log(`Address check passed (${files.length} files, ${seen} listed addresses in source).`);
