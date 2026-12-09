/**
 * Every environment name the code reads is listed, with a comment above it: in .env.example when the app reads it at
 * run or build time (src/), else in .env.test.example (tests, screenshots, lab and CI tooling). The names are found in
 * the tracked source (git ls-files, so an untracked scratch file never changes the answer): `process.env.X`,
 * `import.meta.env.X`, an `env.X` parameter that defaults to process.env, and `env["X"]`. Unit tests are skipped: they
 * set their own names.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
const TEST = /\.test\.(ts|tsx)$/;
const ROOTS = ["src/", "scripts/", "e2e/"];
/** Names Vite sets itself on import.meta.env. */
const VITE_BUILT_IN = new Set(["DEV", "PROD", "MODE", "SSR", "BASE_URL"]);
/** Names the tools set themselves: .env.test.example says so in a comment rather than listing them to set. */
const SET_BY_TOOLS = ["NODE_ENV"];
const READS = [
  /(?:process\.env|import\.meta\.env|\benv)\??\.([A-Z][A-Z0-9_]*)\b/g,
  /(?:process\.env|\benv)\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\]/g,
];

function trackedCode(): string[] {
  const out = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" });
  return out
    .split("\0")
    .filter((f) => CODE.test(f) && !TEST.test(f) && (ROOTS.some((r) => f.startsWith(r)) || !f.includes("/")));
}

/** Every env name read in `text`. */
function envNamesIn(text: string): string[] {
  const names = new Set<string>();
  for (const re of READS) for (const m of text.matchAll(re)) if (!VITE_BUILT_IN.has(m[1]!)) names.add(m[1]!);
  return [...names];
}

/** The names .env.example lists (set or commented out), each with the comment line right above it or its group. */
function listed(example: string): Map<string, boolean> {
  const lines = example.split("\n");
  const out = new Map<string, boolean>();
  lines.forEach((line, i) => {
    const m = line.match(/^#?\s*([A-Z][A-Z0-9_]*)=/);
    if (!m) return;
    // A name may share the comment of the names right above it (PORT and HOST): walk up past them.
    let j = i - 1;
    while (j >= 0 && /^#?\s*[A-Z][A-Z0-9_]*=/.test(lines[j]!)) j--;
    out.set(m[1]!, j >= 0 && /^#\s*\S/.test(lines[j]!));
  });
  return out;
}

/** Switches src/ reads that are for tests, CI or the lab: they belong in .env.test.example. */
const TEST_ONLY_IN_SRC = new Set(["LOWTIDE_LAB", "LOWTIDE_OFFLINE", "LOWTIDE_E2E_PUSH_SINK"]);
/** Settings the built server reads itself (Nitro), not src/. */
const SERVER_RUNTIME = new Set(["PORT", "HOST"]);

describe(".env.example and .env.test.example", () => {
  const example = fs.readFileSync(path.join(root, ".env.example"), "utf8");
  const testExample = fs.readFileSync(path.join(root, ".env.test.example"), "utf8");
  const app = listed(example);
  const names = new Map([...listed(testExample), ...app]);

  it("finds the ways the code reads a name", () => {
    expect(
      envNamesIn(
        'process.env.A_ONE; import.meta.env.VITE_TWO; env.THREE; env?.FOUR; process.env["FIVE"]; import.meta.env.DEV',
      ).sort(),
    ).toEqual(["A_ONE", "FIVE", "FOUR", "THREE", "VITE_TWO"]);
    expect(envNamesIn("const environment = 1; foo.BAR; envelope.X")).toEqual([]);
  });

  it("lists every name the code reads, each under a comment", () => {
    const files = trackedCode();
    expect(files.length).toBeGreaterThan(100);
    const missing: string[] = [];
    const bare: string[] = [];
    for (const f of files) {
      for (const name of envNamesIn(fs.readFileSync(path.join(root, f), "utf8"))) {
        if (SET_BY_TOOLS.includes(name)) continue;
        if (!names.has(name)) missing.push(`${name} (read in ${f})`);
        else if (!names.get(name)) bare.push(name);
      }
    }
    expect([...new Set(missing)], "add these to .env.example or .env.test.example, with a comment").toEqual([]);
    expect([...new Set(bare)], "give these a comment").toEqual([]);
    for (const name of SET_BY_TOOLS) expect(testExample).toMatch(new RegExp(`^# ${name} is set by the tools`, "m"));
  });

  it(".env.example keeps only what the app reads (a person running it), each name once; the switches are apart", () => {
    const src = trackedCode().filter((f) => f.startsWith("src/"));
    const read = new Set(src.flatMap((f) => envNamesIn(fs.readFileSync(path.join(root, f), "utf8"))));
    const notApp = [...app.keys()].filter((n) => (!read.has(n) && !SERVER_RUNTIME.has(n)) || TEST_ONLY_IN_SRC.has(n));
    expect(notApp, "move these to .env.test.example").toEqual([]);
    const both = [...app.keys()].filter((n) => listed(testExample).has(n));
    expect(both, "listed in both files").toEqual([]);
    expect([...app.keys()].slice(0, 2)).toEqual(["COINGECKO_PRO_API_KEY", "COINGECKO_DEMO_API_KEY"]);
  });
});
