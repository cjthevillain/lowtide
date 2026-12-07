#!/usr/bin/env node
// The studio design bar, held by a static check so it can't slip back:
// - two type weights, 400 and 600: no font-light, font-medium or font-bold classes, and no font-weight 300, 500 or 700
//   (or bold) in the CSS;
// - one radius family, 0, 12, 20, 28 and pill (999): every border-radius in the CSS and every rounded-[…] class;
// - a flat page ground on the landing: no radial-gradient in its CSS, with no exceptions;
// - labels in sentence-case Geist on the landing, as in the app: no uppercase and no Geist Mono;
// - flat data marks: no drop-shadow filter and no SVG linear gradient (a fade or shade under a chart) anywhere.
// The server-drawn images (the link previews and the share card) are styled inline for their SVG renderer, so inline
// styles are held too: fontWeight, borderRadius and fontSize literals in any code, and no radial glows in the images.
// Comments are skipped, and so are tests (their names are not shown to anyone).
import fs from "node:fs";
import path from "node:path";
import { root } from "./lib.mjs";

const CODE = /\.(ts|tsx)$/;
const TEST = /\.test\.(ts|tsx)$/;
const LANDING_CSS = /^src\/components\/(landing|how)\//;
/** The code that draws the server's images: the link previews and the share card (also the Share sheet's preview). */
const IMAGE_ART = /^src\/(routes\/api\/og|components\/share)\//;
const RADII = new Set(["0", "0px", "12px", "20px", "28px", "999px"]);
const INLINE_RADII = new Set(["0", "12", "20", "28", "999"]);
const WEIGHTS = new Set(["400", "600"]);
const MIN_TEXT = 11;

/**
 * Allowed exceptions: [file, where, rule, reason]. `where` is part of the CSS selector, or the name of the top-level
 * function or const in code. Keep this short: today there are none, and the share card is flat too.
 */
const ALLOW = [];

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

/** The name of the top-level function or const that holds the character at `at` in code. */
function declarationAt(src, at) {
  let name = "";
  for (const m of src
    .slice(0, at)
    .matchAll(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|const|let)\s+(\w+)/gm))
    name = m[1];
  return name;
}

const lineOf = (src, at) => src.slice(0, at).split("\n").length;
const allowed = (file, src, at, rule) =>
  ALLOW.some(
    ([f, where, r]) =>
      f === file &&
      r === rule &&
      (file.endsWith(".css") ? selectorAt(src, at).includes(where) : declarationAt(src, at) === where),
  );

/** The value of an inline style or JSX prop that starts at `from`: up to the next comma, closing brace or line end. */
const valueAt = (src, from) => src.slice(from).match(/^[^,}\n]*/)[0];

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
    if (LANDING_CSS.test(file)) {
      for (const m of src.matchAll(/radial-gradient/g)) add(m.index, "radial-gradient");
      for (const m of src.matchAll(/text-transform\s*:\s*uppercase\b/g)) add(m.index, "uppercase label");
      // The face itself may stay declared (it costs nothing unused); using it in a rule is the break.
      for (const m of src.matchAll(/font-family\s*:[^;}]*Geist Mono/g))
        if (!selectorAt(src, m.index).startsWith("@font-face")) add(m.index, "Geist Mono label");
    }
    for (const m of src.matchAll(/drop-shadow\(/g)) add(m.index, "drop-shadow");
  } else {
    for (const m of src.matchAll(/drop-shadow\(/g)) add(m.index, "drop-shadow");
    for (const m of src.matchAll(/<linearGradient\b/g)) add(m.index, "svg gradient");
    for (const m of src.matchAll(/(?<![\w-])(?:[a-z0-9-]+:)*font-(light|medium|bold)(?![\w-])/g))
      add(m.index, `font-${m[1]}`);
    for (const m of src.matchAll(/(?<![\w-])(?:[a-z0-9-]+:)*rounded(?:-[trblse]{1,2})?-\[([^\]]+)\]/g))
      if (!RADII.has(m[1])) add(m.index, `rounded-[${m[1]}]`);
    // Inline styles and SVG props. Only literal values are read: a variable is checked where it is set, if at all.
    // A weight's value may be a choice ("w ? 600 : 400"), so every number in it counts.
    for (const m of src.matchAll(/\bfontWeight\s*[:=]\s*\{?/g)) {
      const value = valueAt(src, m.index + m[0].length);
      for (const w of value.match(/\b\d{3}\b|\b(?:bold|bolder|lighter)\b/g) ?? [])
        if (!WEIGHTS.has(w)) add(m.index, `fontWeight ${w}`);
    }
    for (const m of src.matchAll(/\bborderRadius\s*[:=]\s*\{?\s*["'`]?(\d+(?:\.\d+)?)(?:px)?["'`]?\s*(?=[,}\n])/g))
      if (!INLINE_RADII.has(m[1])) add(m.index, `borderRadius ${m[1]}`);
    for (const m of src.matchAll(/\bfontSize\s*[:=]\s*\{?\s*["'`]?(\d+(?:\.\d+)?)(?:px)?["'`]?\s*(?=[,}\n])/g))
      if (Number(m[1]) < MIN_TEXT) add(m.index, `fontSize ${m[1]}`);
    if (IMAGE_ART.test(file))
      for (const m of src.matchAll(/radialGradient|radial-gradient|<Glows\b/g)) add(m.index, "radial glow");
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
      "Off the design bar (weights 400 and 600; radii 0, 12, 20, 28 and pill; text 11 px or more; no radial glows on " +
        "the landing or in the server's images; sentence-case Geist labels on the landing; flat data marks):\n" +
        bad.join("\n"),
    );
    process.exit(1);
  }
  console.log(`Design check passed (${files.length} files).`);
}
