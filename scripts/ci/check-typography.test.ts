import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper without types
import { straightApostrophes } from "./check-typography.mjs";

const lines = (src: string) => (straightApostrophes(src) as { line: number }[]).map((x) => x.line);

describe("the typography check", () => {
  it("finds a straight apostrophe in a string, a template and JSX text", () => {
    const src = [
      `const a = "We can't see it";`,
      "const b = `It's ${n} tokens`;",
      "const C = () => <p>That's all</p>;",
      "const D = () => <p>That&apos;s all</p>;",
    ].join("\n");
    expect(lines(src)).toEqual([1, 2, 3, 4]);
  });
  it("passes curly apostrophes, comments, quotes around code and possessives that end a word", () => {
    const src = [
      `const a = "We can’t see it";`,
      "// it's a comment",
      "/* the engine's note */",
      `const sel = "[role='dialog']";`,
      `const csp = "'self' 'none'";`,
      `const b = "the holders' share";`,
    ].join("\n");
    expect(lines(src)).toEqual([]);
  });
});
