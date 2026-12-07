#!/usr/bin/env node
// Copy uses typographic apostrophes: "can’t", not "can't". Static check over the UI's components and pages, the labels,
// the Watch rules and the engine's and server's messages: a straight ' between a letter and a lower-case letter inside a string, a template
// or JSX text fails. Comments are not copy and are skipped; so are tests (their names are not shown to anyone).
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib.mjs";

const ROOTS = [
  "src/components",
  "src/routes",
  "src/contracts/labels.ts",
  "src/contracts/rules.ts",
  "src/engine",
  "src/server",
];
const SOURCE = /\.(ts|tsx)$/;
const TEST = /\.test\.(ts|tsx)$/;

const walk = (p) => {
  const abs = path.join(root, p);
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return [p];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => walk(path.join(p, e.name)));
};

const letter = (c) => /[A-Za-z]/.test(c ?? "");
const lower = (c) => /[a-z]/.test(c ?? "");

/** Straight apostrophes inside words in copy: [{ line, text }]. A small scanner, not a parser. */
export function straightApostrophes(src) {
  const found = [];
  let state = "code"; // code | line | block | dq | sq | tpl
  let line = 1;
  const lines = src.split("\n");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    const next = src[i + 1];
    if (c === "\n") {
      line++;
      // A line comment ends here; so does a stray quote (strings in this code never span lines).
      if (state === "line" || state === "sq" || state === "dq") state = "code";
      continue;
    }
    if (state === "line") continue;
    if (state === "block") {
      if (c === "*" && next === "/") {
        state = "code";
        i++;
      }
      continue;
    }
    if (state === "dq" || state === "sq" || state === "tpl") {
      if (c === "\\") {
        i++;
        continue;
      }
      if ((state === "dq" && c === '"') || (state === "sq" && c === "'") || (state === "tpl" && c === "`")) {
        state = "code";
        continue;
      }
      if (c === "'" && letter(src[i - 1]) && lower(next)) found.push({ line, text: lines[line - 1].trim() });
      continue;
    }
    // code (JSX text included)
    if (c === "&" && src.startsWith("&apos;", i) && letter(src[i - 1]) && lower(src[i + 6]))
      found.push({ line, text: lines[line - 1].trim() });
    else if (c === "/" && next === "/") state = "line";
    else if (c === "/" && next === "*") state = "block";
    else if (c === '"') state = "dq";
    else if (c === "`") state = "tpl";
    else if (c === "'") {
      // In JSX text, a ' between letters is an apostrophe; anywhere else it opens a string.
      if (letter(src[i - 1]) && lower(next)) found.push({ line, text: lines[line - 1].trim() });
      else state = "sq";
    }
  }
  return found;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = ROOTS.flatMap(walk).filter((f) => SOURCE.test(f) && !TEST.test(f));
  const bad = files.flatMap((f) =>
    straightApostrophes(fs.readFileSync(path.join(root, f), "utf8")).map((x) => `  ${f}:${x.line}  ${x.text}`),
  );
  if (bad.length) {
    console.error("Straight apostrophes in copy (use ’):\n" + bad.join("\n"));
    process.exit(1);
  }
  console.log(`Typography check passed (${files.length} files).`);
}
