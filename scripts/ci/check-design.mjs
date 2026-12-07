#!/usr/bin/env node
// The studio design bar, held by a static check so it can't slip back:
// - two type weights, 400 and 600: no font-light, font-medium or font-bold classes, and no font-weight 300, 500 or 700
//   (or bold) in the CSS;
// - one radius family, 0, 12, 20, 28 and pill (999): every border-radius in the CSS and every rounded-[…] class;
// - a flat page ground on the landing: no radial-gradient in its CSS.
// Comments are skipped, and so are tests (their names are not shown to anyone).
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib.mjs";

const CODE = /\.(ts|tsx)$/;
const TEST = /\.test\.(ts|tsx)$/;
const LANDING_CSS = /^src\/components\/(landing|how)\//;
const RADII = new Set(["0", "0px", "12px", "20px", "28px", "999px"]);

/**
 * Allowed exceptions: [file, selector part, rule, reason]. Keep this short.
 * The share card's two glows stay until the share card itself goes flat: the landing's copy must match the card
 * that is posted.
 */
const ALLOW = [
  ["src/components/landing/sea.css", ".sg-card-glow", "radial-gradient", "matches the posted share card's glows"],
];

/** Blank out comments, keeping line breaks so line numbers hold. A `//` after a colon or a quote is a URL, not a comment. */
const blank = (m) => m.replace(/[^\n]/g, " ");
function stripComments(src, css) {
  const out = src.replace(/\/\*[\s\S]*?\*\//g, blank);
  return css ? out : out.replace(/(^|[^:"'`\\])\/\/[^\n]*/gm, (m, pre) => pre + blank(m.slice(pre.length)));
}

/** The selector of the rule that holds the character at `at` (the text before the nearest unmatched `{`). */
function selectorAt(src, at) {
  let depth = 0;
  for (let i = at; i >= 0; i--) {
    const c = src[i];
    if (c === "}") depth++;
    else if (c === "{") {
      if (depth === 0) {
        const start = Math.max(src.lastIndexOf("}", i - 1), src.lastIndexOf(";", i - 1), src.lastIndexOf("{", i - 1));
        return src.slice(start + 1, i).trim();
      }
      depth--;
    }
  }
  return "";
}

const lineOf = (src, at) => src.slice(0, at).split("\n").length;
const allowed = (file, src, at, rule) =>
  ALLOW.some(([f, sel, r]) => f === file && r === rule && selectorAt(src, at).includes(sel));

/** Design-bar breaks in one file: [{ line, rule, text }]. `file` is relative to the repo root, with forward slashes. */
export function designIssues(file, raw) {
  const found = [];
  const css = file.endsWith(".css");
  const src = stripComments(raw, css);
  const lines = raw.split("\n");
  const add = (at, rule) => {
    if (allowed(file, src, at, rule)) return;
    const line = lineOf(src, at);
    found.push({ line, rule, text: lines[line - 1].trim() });
  };
  if (css) {
    for (const m of src.matchAll(/font-weight\s*:\s*(300|500|700|bold|bolder|lighter)\b/g))
      add(m.index, `font-weight ${m[1]}`);
    for (const m of src.matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius\s*:\s*([^;}]+)/g)) {
      const values = m[1]
        .replace(/!important/, "")
        .trim()
        .split(/\s+|\//)
        .filter(Boolean);
      if (values.some((v) => !RADII.has(v) && !/^var\(--radius-(tile|card|sheet|pill)\)$/.test(v)))
        add(m.index, `border-radius ${m[1].trim()}`);
    }
    for (const m of src.matchAll(/--radius-[a-z]+\s*:\s*([^;]+)/g))
      if (!RADII.has(m[1].trim()) && m[1].trim() !== "initial") add(m.index, `radius token ${m[1].trim()}`);
    if (LANDING_CSS.test(file)) for (const m of src.matchAll(/radial-gradient/g)) add(m.index, "radial-gradient");
  } else {
    for (const m of src.matchAll(/(?<![\w-])(?:[a-z0-9-]+:)*font-(light|medium|bold)(?![\w-])/g))
      add(m.index, `font-${m[1]}`);
    for (const m of src.matchAll(/(?<![\w-])(?:[a-z0-9-]+:)*rounded(?:-[trblse]{1,2})?-\[([^\]]+)\]/g))
      if (!RADII.has(m[1])) add(m.index, `rounded-[${m[1]}]`);
  }
  return found;
}

const walk = (p) => {
  const abs = path.join(root, p);
  if (!fs.existsSync(abs)) return [];
  if (fs.statSync(abs).isFile()) return [p];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => walk(path.posix.join(p, e.name)));
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = walk("src").filter((f) => f.endsWith(".css") || (CODE.test(f) && !TEST.test(f)));
  const bad = files.flatMap((f) =>
    designIssues(f, fs.readFileSync(path.join(root, f), "utf8")).map((x) => `  ${f}:${x.line}  ${x.rule}  ${x.text}`),
  );
  if (bad.length) {
    console.error(
      "Off the design bar (weights 400 and 600; radii 0, 12, 20, 28 and pill; no radial glows on the landing):\n" +
        bad.join("\n"),
    );
    process.exit(1);
  }
  console.log(`Design check passed (${files.length} files).`);
}
