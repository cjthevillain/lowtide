// Pulls the UI copy out of a TS/TSX source: string literals and JSX text, with comments and code left out.
// A small scanner, not a parser: good enough to keep identifiers (safeParse) and comments out of the copy checks.

/** @returns {{ text: string, line: number }[]} */
export function extractCopy(src) {
  const out = [];
  let code = "";
  let i = 0;
  let line = 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (c === "\n") line++;
    // comments
    if (c === "/" && next === "/") {
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && next === "*") {
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) {
        if (src[i] === "\n") line++;
        i++;
      }
      i += 2;
      continue;
    }
    // strings
    if (c === "'" || c === '"' || c === "`") {
      const start = line;
      let j = i + 1;
      let s = "";
      while (j < n && src[j] !== c) {
        if (src[j] === "\\") {
          s += src[j + 1] ?? "";
          j += 2;
          continue;
        }
        if (src[j] === "\n") {
          line++;
          if (c !== "`") break; // unterminated: give up on this one
        }
        s += src[j];
        j++;
      }
      // Skip module specifiers (import ... from '...').
      if (!/\b(from|import)\s*$/.test(code.slice(-12))) out.push({ text: s, line: start });
      code += ' "" ';
      i = j + 1;
      continue;
    }
    code += c;
    i++;
  }
  // JSX text: runs of words between a closing ">" and the next "<" in what is left of the code.
  let ln = 1;
  const lines = code.split("\n");
  for (const l of lines) {
    for (const m of l.matchAll(/>([^<>{}=;()]*[A-Za-z][^<>{}=;()]*)</g)) out.push({ text: m[1], line: ln });
    ln++;
  }
  // Multi-line JSX text: text on its own line inside markup.
  lines.forEach((l, idx) => {
    if (/^\s*[A-Za-z][A-Za-z ,.'’:-]*[.,!?:]?\s*$/.test(l) && /[a-z] [a-z]/i.test(l))
      out.push({ text: l, line: idx + 1 });
  });
  // JSX text wherever the lines break: after a closing ">" or an expression's "}", up to the next tag or expression
  // ("Tap {icon} then", or a sentence wrapped over several lines inside its tag). Counted at its first word's line.
  for (const m of code.matchAll(/[>}]([^<>{}=;()]*[A-Za-z][^<>{}=;()]*)(?=[<{])/g)) {
    const lead = m[1].length - m[1].trimStart().length;
    const line = code.slice(0, m.index + 1 + lead).split("\n").length;
    out.push({ text: m[1].replace(/\s+/g, " ").trim(), line });
  }
  return out;
}
