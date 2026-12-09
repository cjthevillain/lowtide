#!/usr/bin/env node
// Secret scan over tracked files (git ls-files) plus untracked-not-ignored files. Run it before every commit.
// Uses gitleaks when a binary is on PATH (or GITLEAKS_BIN); always also runs the built-in regex scan,
// so the check works offline on any machine with only git + node.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib.mjs";
import { SECRET_RULES } from "./secret-rules.mjs";

const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
const files = [
  ...new Set([...git("ls-files").split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")]),
].filter(Boolean);
const problems = [];
/** The env files that are committed: names and comments, no values. */
const EXAMPLES = [".env.example", ".env.test.example"];

// 1. env files and key files must never be tracked
for (const f of files) {
  const base = path.basename(f);
  if (/^\.env(\..*)?$/.test(base) && !EXAMPLES.includes(base)) problems.push(`${f}: env file in repository`);
  if (/\.(pem|key|p12|pfx)$/i.test(base) || /^id_(rsa|ed25519)$/.test(base))
    problems.push(`${f}: key file in repository`);
}

// 2. The example env files hold names only: every assignment must be empty.
for (const name of EXAMPLES) {
  if (!fs.existsSync(path.join(root, name))) continue;
  fs.readFileSync(path.join(root, name), "utf8")
    .split("\n")
    .forEach((line, i) => {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
      if (m && m[2].trim() !== "") problems.push(`${name}:${i + 1}: ${m[1]} has a value (names only)`);
    });
}

// 3. content patterns (secret-rules.mjs)
const SKIP = /(^|\/)(package-lock\.json|.*\.(png|jpg|jpeg|gif|ico|webp|woff2?))$/;
for (const f of files) {
  if (SKIP.test(f) || !fs.existsSync(path.join(root, f))) continue;
  let text;
  try {
    text = fs.readFileSync(path.join(root, f), "utf8");
  } catch {
    continue;
  }
  if (text.includes("\0")) continue;
  // A line can opt out with the marker `secret-scan: allow` on the same line, for PUBLIC values only. Never for real secrets.
  const lines = text.split("\n");
  for (const [name, re] of SECRET_RULES) {
    for (const line of lines) {
      if (line.includes("secret-scan: allow")) continue;
      const m = line.match(re);
      if (m) {
        problems.push(`${f}: ${name} (${m[0].slice(0, 6)}...redacted)`);
        break;
      }
    }
  }
}

// 4. gitleaks when available
const gl = process.env.GITLEAKS_BIN || "gitleaks";
const probe = spawnSync(gl, ["version"], { encoding: "utf8" });
if (probe.status === 0) {
  const r = spawnSync(gl, ["detect", "--source", root, "--no-banner", "--redact"], { stdio: "inherit" });
  if (r.status !== 0) problems.push("gitleaks reported findings (see above)");
  console.log("gitleaks: ran");
} else {
  console.log("gitleaks: not installed, using built-in regex scan only");
}

if (problems.length) {
  console.error("Secret scan FAILED:\n" + problems.map((p) => "  - " + p).join("\n"));
  process.exit(1);
}
console.log(`Secret scan passed (${files.length} files).`);
