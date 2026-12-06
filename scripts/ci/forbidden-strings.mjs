#!/usr/bin/env node
// Forbidden strings.
//  1. Everywhere (tracked files, commit messages, author and committer): words that must not ship (stored hashed),
//     co-author trailers, local paths, leftovers from the earlier project.
//  2. UI copy (string literals and JSX text in src, plus README.md): no "safe" (say "protect"), no advice words,
//     no old product name.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib.mjs";
import { extractCopy } from "./copy-extract.mjs";
import { COPY } from "./copy-rules.mjs";

const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });

const EVERYWHERE = [
  [/co-authored-by/i, "co-author trailer"],
  [/generated (with|by)/i, '"Generated with/by" line'],
  [/agent-[0-9a-f]{8}-[0-9a-f]{4}/i, "local path or workspace id"],
  [/pm\.me\b/i, "private email domain"],
];

// Blocks words that must not ship (stored hashed): each entry is the SHA-256 of a word's lowercase form, so no
// readable list sits here. Every word token of a file line, a commit message, an author and a committer is checked:
// a run of letters and digits, with a version number joined by a hyphen kept on it ("name-4"). BLOCKED_WORDS hit on
// their own and with a version number ("name", "name4", "name-4"); VERSIONED_WORDS only with one ("name4", "name-4").
const BLOCKED_WORDS = new Set([
  "09cf980b5ff304ac11b7f6d2c5c263da2a867425798ef5cc5d2ebcf55c4fcd23",
  "3ea125d0bff386e6754b3782b300016fc79a9cf8f8669c0a5c3db64467ddb681",
  "55569917dab57c4e2784e97e3846c66d7e782be625d30911f218a227e3751a4d",
  "57de4cf40144bdf7d00010f2f5557a7d642c2b9705309bfade167dd313e2ca93",
  "5a5110ebe1544b31e6d4207a419bc1deb148735f89ae984ff0a2ab809b51f1df",
  "5d72436256ada53828b51895a94bb8489e9f1ac4fe937a8024ef1594e7045ff6",
  "60965168ce762e949600281ba6d01fee136e5b6e8257b1f216f9025ed324474c",
  "67f2d22514622d1be30c14ee9f3cb104503a159a33a656ca91a1953aa9616429",
  "6f7ac1823da81d2e52d1a1549ee69c85bbf8bb56d06682849e7c09da2785ce3b",
  "7d3194f79e645c42e4396dda38be04766810ec6a00d00aced3ffc2a0a1f1a9ef",
  "920510199770f4d65cb8aaa2cd12bdb2b8c37f5b3907c50a734a0e3409da2823",
  "add92b9cde2bdbf3daaf65a0db79e9b1a7fa428b71b4d6ce38c742eb6dca0c1c",
  "c70eca6b0f88f44d81a41311647e50fda1ac454ec04ffd442b0eb4743a993131",
  "c857d09db23e6822e3600bc06ad8d58f92ed62bc8efd81c753f77048662cb97d",
  "c9ad8f2cc1294afa0ef22fc2c019ff7243cdd272b2147ddca3f34c5036b05768",
  "e12ce8285efc67c6d93d3a122e2589ed95089bcbb775ba5634d94e2b8385db07",
  "fc5a1047f5919892fcdf8aa79ea5d6bb6531b5c176939ef0110906cb225941c1",
]);
const VERSIONED_WORDS = new Set(["053ea4804ef1bb33d4a3d6fb024a614b6d257cebc2bc7cd915da9c9522f37ffc"]);
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const tokenSeen = new Map();
const isBlockedToken = (token) => {
  let hit = tokenSeen.get(token);
  if (hit === undefined) {
    const word = token.replace(/-?[0-9]+$/, "");
    const versioned = word !== "" && word !== token;
    hit =
      BLOCKED_WORDS.has(sha256(token)) ||
      (versioned && (BLOCKED_WORDS.has(sha256(word)) || VERSIONED_WORDS.has(sha256(word))));
    tokenSeen.set(token, hit);
  }
  return hit;
};
/** True when any word token of the text is a blocked word. */
function hasBlockedWord(text) {
  for (const [token] of text.toLowerCase().matchAll(/[a-z0-9]+(?:-[0-9]+)?/g)) if (isBlockedToken(token)) return true;
  return false;
}

// Files that state the rules themselves, the lockfile, and the router's generated route tree.
const ALLOW_FILES = new Set(["scripts/ci/forbidden-strings.mjs", "package-lock.json", "src/routeTree.gen.ts"]);
const BINARY = /\.(png|jpe?g|gif|ico|webp|woff2?)$/i;
// UI copy lives in src (not tests, not the synthetic test factory) and in the README.
const isCopyFile = (f) =>
  f === "README.md" ||
  (/^src\/.*\.(tsx?|json)$/.test(f) && !/\.test\.tsx?$|test-factory\.ts$|routeTree\.gen\.ts$/.test(f));

const problems = [];
const files = [
  ...new Set([...git("ls-files").split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")]),
].filter(Boolean);
for (const f of files) {
  if (ALLOW_FILES.has(f) || BINARY.test(f)) continue;
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, "utf8");
  text.split("\n").forEach((line, i) => {
    for (const [re, why] of EVERYWHERE)
      if (re.test(line)) problems.push(`${f}:${i + 1}: ${why}: ${line.trim().slice(0, 100)}`);
    if (hasBlockedWord(line)) problems.push(`${f}:${i + 1}: blocked word: ${line.trim().slice(0, 100)}`);
  });
  if (isCopyFile(f)) {
    const pieces =
      f.endsWith(".md") || f.endsWith(".json")
        ? text.split("\n").map((s, i) => ({ text: s, line: i + 1 }))
        : extractCopy(text);
    const srcLines = text.split("\n");
    for (const { text: s, line } of pieces) {
      // A line that holds a technical token, not words for people (e.g. a CSP keyword), opts out with this marker.
      if (srcLines[line - 1]?.includes("copy-check: not-copy")) continue;
      for (const [re, why] of COPY) if (re.test(s)) problems.push(`${f}:${line}: ${why}: "${s.trim().slice(0, 100)}"`);
    }
  }
}

// Commit messages and author/committer identities. CI_BASE_REF limits the range (e.g. main); default: whole history.
const range = process.env.CI_BASE_REF ? [`${process.env.CI_BASE_REF}..HEAD`] : ["HEAD"];
const log = git("log", ...range, "--format=%H%x1f%an <%ae>%x1f%cn <%ce>%x1f%B%x1e")
  .split("\x1e")
  .filter((s) => s.trim());
for (const rec of log) {
  const [sha, author, committer, body] = rec.trim().split("\x1f");
  for (const [where, text] of [
    ["message", body],
    ["author", author],
    ["committer", committer],
  ]) {
    if (!text) continue;
    for (const [re, why] of EVERYWHERE) if (re.test(text)) problems.push(`commit ${sha.slice(0, 8)} ${where}: ${why}`);
    if (hasBlockedWord(text)) problems.push(`commit ${sha.slice(0, 8)} ${where}: blocked word`);
  }
}

if (problems.length) {
  console.error("Forbidden strings found:\n" + problems.map((p) => "  - " + p).join("\n"));
  process.exit(1);
}
console.log(`Forbidden-strings check passed (${files.length} files, ${log.length} commits).`);
