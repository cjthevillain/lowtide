import path from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

/**
 * The layer rules in eslint.config.mjs, checked by linting one-line probe files through the ESLint API. Each probe
 * sits in a layer's folder and imports one path; the rule must report it, or must not.
 */
const eslint = new ESLint({ cwd: path.resolve(import.meta.dirname, "../..") });

async function blocked(filePath: string, spec: string): Promise<boolean> {
  const [result] = await eslint.lintText(`import probe from "${spec}";\nexport default probe;\n`, { filePath });
  expect(result!.messages.filter((m) => m.fatal)).toEqual([]);
  return result!.messages.some((m) => m.ruleId === "no-restricted-imports");
}

const BLOCKED: [from: string, spec: string][] = [
  ["src/lib/probe.ts", "../engine"],
  ["src/lib/probe.ts", "../engine/report"],
  ["src/lib/probe.ts", "../../engine"],
  ["src/lib/probe.ts", "../server"],
  ["src/lib/probe.ts", "../server/api"],
  ["src/lib/probe.ts", "@/server"],
  ["src/lib/probe.ts", "../contracts"],
  ["src/lib/probe.ts", "@/contracts"],
  ["src/lib/probe.ts", "@/contracts/wallet-report"],
  ["src/components/app/probe.tsx", "../../engine"],
  ["src/components/app/probe.tsx", "../../contracts"],
  ["src/engine/probe.ts", "../server"],
  ["src/engine/probe.ts", "@/server/api"],
  ["src/engine/probe.ts", "../routes"],
  ["src/engine/probe.ts", "@/components/x"],
  ["src/engine/probe.ts", "@/lib/format"],
  ["src/server/probe.ts", "@/components/x"],
  ["src/server/probe.ts", "../components"],
  ["src/server/probe.ts", "../routes/x"],
  ["src/server/watch/probe.ts", "../../routes"],
  ["src/server/probe.ts", "@/lib/format"],
  ["src/server/probe.ts", "../lib/format"],
  ["src/contracts/probe.ts", "../engine"],
  ["src/contracts/probe.ts", "../server"],
  ["src/contracts/probe.ts", "@/components/x"],
  ["src/contracts/probe.ts", "../lib/format"],
];

const ALLOWED: [from: string, spec: string][] = [
  ["src/lib/probe.ts", "../contracts/client"],
  ["src/lib/probe.ts", "@/contracts/client"],
  ["src/components/app/probe.tsx", "../../contracts/client"],
  ["src/components/app/probe.tsx", "@/server/fns"],
  ["src/components/app/probe.tsx", "../../server/fns"],
  ["src/routes/probe.tsx", "@/server/lab"],
  ["src/engine/probe.ts", "@/contracts"],
  ["src/engine/probe.ts", "@/contracts/format"],
  ["src/server/probe.ts", "@/engine/engine"],
  ["src/server/probe.ts", "@/contracts/format"],
  ["src/server/probe.ts", "@/routeTree.gen"],
  ["src/engine/probe.ts", "some-package/lib/server"],
];

describe("lint layer rules", () => {
  it.each(BLOCKED)("%s may not import %s", async (from, spec) => {
    expect(await blocked(from, spec)).toBe(true);
  });

  it.each(ALLOWED)("%s may import %s", async (from, spec) => {
    expect(await blocked(from, spec)).toBe(false);
  });
});
