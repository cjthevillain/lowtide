/**
 * The Docker image builds from the context that .dockerignore leaves, so every file the app's own code imports must
 * be in it. CI builds from the full checkout and cannot see a file the image would miss: this test reads each relative
 * import in the tracked src/ code (unit tests skipped), resolves it, and checks .dockerignore keeps it, with Docker's
 * rules: patterns match a path or any folder above it, `*` stays inside one folder, `**` crosses folders, and the
 * last matching line wins (`!` keeps).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "../..");
const CODE = /\.(ts|tsx|mts|js|mjs)$/;
const TEST = /\.test\.(ts|tsx)$/;
const IMPORT = /(?:from\s+|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g;

function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*" && glob[i + 1] === "*") {
      re += ".*";
      i++;
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/** Whether Docker leaves `file` (a repo-relative path) out of the build context. */
export function ignoredBy(rules: string[], file: string): boolean {
  const parts = file.split("/");
  const paths = parts.map((_, i) => parts.slice(0, i + 1).join("/"));
  let ignored = false;
  for (const raw of rules) {
    const keep = raw.startsWith("!");
    const glob = (keep ? raw.slice(1) : raw).replace(/^\/+|\/+$/g, "");
    const re = globToRegExp(glob);
    if (paths.some((p) => re.test(p))) ignored = !keep;
  }
  return ignored;
}

function rules(): string[] {
  return fs
    .readFileSync(path.join(root, ".dockerignore"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

function importedFiles(): string[] {
  const tracked = execFileSync("git", ["ls-files", "-z", "src"], { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((f) => CODE.test(f) && !TEST.test(f));
  const out = new Set<string>();
  for (const f of tracked) {
    for (const m of fs.readFileSync(path.join(root, f), "utf8").matchAll(IMPORT)) {
      const target = path
        .relative(root, path.resolve(root, path.dirname(f), m[1]!))
        .split(path.sep)
        .join("/");
      if (!target.startsWith("src/")) out.add(target);
    }
  }
  return [...out];
}

describe(".dockerignore", () => {
  it("follows Docker's rules: folders, one-level stars and the last matching line", () => {
    const r = ["e2e", "fixtures/*", "!fixtures/keep.json", "*.log"];
    expect(ignoredBy(r, "e2e/a/b.ts")).toBe(true);
    expect(ignoredBy(r, "fixtures/recorded/a.json")).toBe(true);
    expect(ignoredBy(r, "fixtures/keep.json")).toBe(false);
    expect(ignoredBy(r, "src/a.log")).toBe(false);
    expect(ignoredBy(r, "a.log")).toBe(true);
    expect(ignoredBy(r, "src/app.ts")).toBe(false);
  });

  it("keeps every file outside src/ that the app's code imports, such as the landing's recorded examples", () => {
    const files = importedFiles();
    expect(files).toEqual(expect.arrayContaining(["fixtures/example-basket.json", "fixtures/example-messy.json"]));
    const r = rules();
    expect(files.filter((f) => ignoredBy(r, f))).toEqual([]);
  });
});
