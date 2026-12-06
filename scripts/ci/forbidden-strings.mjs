#!/usr/bin/env node
// Forbidden strings.
//  1. Everywhere (tracked files, commit messages, author and committer): co-author trailers and "Generated with/by"
//     lines, plus an optional private list (below).
//  2. UI copy (string literals and JSX text in src, plus README.md): no "safe" (say "protect"), no advice words,
//     no old product name.
//
// The private list is a plain-text file outside the repo, named by FORBIDDEN_STRINGS_FILE. When the variable is not
// set, that part is skipped with a note; when it is set but the file cannot be read, the check fails. Hits from the
// private list are reported by place only, so the list never reaches a log. One entry per line ("#" starts a comment):
//
//   word <w>        a word on its own or with a version number ("w", "w4", "w-4")
//   versioned <w>   a word only with a version number
//   pattern <re>    a regular expression, case-insensitive, tested on each line
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib.mjs";
import { extractCopy } from "./copy-extract.mjs";
import { COPY } from "./copy-rules.mjs";

const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });

const EVERYWHERE = [
  [/co-authored-by/i, "co-author trailer"],
  [/generated (with|by)/i, '"Generated with/by" line'],
];

/** The private list from FORBIDDEN_STRINGS_FILE, or null when the variable is not set. */
function privateList(file = process.env.FORBIDDEN_STRINGS_FILE?.trim()) {
  if (!file) return null;
  let text;
  try {
    text = fs.readFileSync(path.resolve(file), "utf8");
  } catch (e) {
    console.error(`FORBIDDEN_STRINGS_FILE is set but cannot be read (${e.code ?? "error"}).`);
    process.exit(1);
  }
  const list = { words: new Set(), versioned: new Set(), patterns: [] };
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const [kind, ...rest] = line.split(/\s+/);
    const value = rest.join(" ");
    if (kind === "word" && value) list.words.add(value.toLowerCase());
    else if (kind === "versioned" && value) list.versioned.add(value.toLowerCase());
    else if (kind === "pattern" && value) list.patterns.push(new RegExp(value, "i"));
    else {
      console.error(`FORBIDDEN_STRINGS_FILE line ${i + 1}: expected "word", "versioned" or "pattern" and a value.`);
      process.exit(1);
    }
  });
  return list;
}

const list = privateList();
const tokenSeen = new Map();
const isListedToken = (token) => {
  let hit = tokenSeen.get(token);
  if (hit === undefined) {
    const word = token.replace(/-?[0-9]+$/, "");
    const versioned = word !== "" && word !== token;
    hit = list.words.has(token) || (versioned && (list.words.has(word) || list.versioned.has(word)));
    tokenSeen.set(token, hit);
  }
  return hit;
};
/** True when the text holds an entry of the private list. */
function isListed(text) {
  if (!list) return false;
  if (list.patterns.some((re) => re.test(text))) return true;
  for (const [token] of text.toLowerCase().matchAll(/[a-z0-9]+(?:-[0-9]+)?/g)) if (isListedToken(token)) return true;
  return false;
}

// The file that states the rules, the lockfile, and the router's generated route tree.
const ALLOW_FILES = new Set(["scripts/ci/forbidden-strings.mjs", "package-lock.json", "src/routeTree.gen.ts"]);
const BINARY = /\.(png|jpe?g|gif|ico|webp|avif|woff2?|ttf|otf|mp4|webm)$/i;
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
    if (isListed(line)) problems.push(`${f}:${i + 1}: an entry of the private list`);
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
    if (isListed(text)) problems.push(`commit ${sha.slice(0, 8)} ${where}: an entry of the private list`);
  }
}

if (problems.length) {
  console.error("Forbidden strings found:\n" + problems.map((p) => "  - " + p).join("\n"));
  process.exit(1);
}
const scope = `${files.length} files, ${log.length} commits`;
if (list) console.log(`Forbidden-strings check passed (${scope}, private list included).`);
else
  console.log(
    `Forbidden-strings check passed (${scope}). The private list was skipped: set FORBIDDEN_STRINGS_FILE to include it.`,
  );
