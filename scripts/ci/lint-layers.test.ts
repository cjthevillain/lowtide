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

describe("Node globals in browser code", () => {
  const flagged = async (filePath: string, code: string) => {
    const [result] = await eslint.lintText(code, { filePath });
    expect(result!.messages.filter((m) => m.fatal)).toEqual([]);
    return result!.messages.some((m) => m.ruleId === "no-restricted-globals");
  };

  it.each([
    ["src/routes/probe.tsx", "export const k = process.env.KEY;\n"],
    ["src/routes/_app/probe.tsx", "export const b = Buffer.from([1]);\n"],
    ["src/components/probe.tsx", "export const d = __dirname;\n"],
    ["src/lib/probe.ts", "export const g = global;\n"],
  ])("%s may not use them", async (from, code) => {
    expect(await flagged(from, code)).toBe(true);
  });

  it.each([
    ["src/routes/api/probe.ts", "export const k = process.env.KEY;\n"],
    ["src/server/probe.ts", "export const k = process.env.KEY;\n"],
    ["src/routes/probe.tsx", "export const k = import.meta.env.VITE_SITE_URL;\n"],
    ["src/lib/probe.test.ts", "export const k = process.env.KEY;\n"],
  ])("%s may", async (from, code) => {
    expect(await flagged(from, code)).toBe(false);
  });
});
