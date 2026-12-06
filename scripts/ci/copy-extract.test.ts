import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper without types
import { extractCopy } from "./copy-extract.mjs";

const texts = (src: string) => (extractCopy(src) as { text: string }[]).map((p) => p.text);

describe("copy extraction for the forbidden-strings check", () => {
  it("keeps string literals and JSX text", () => {
    const src = `const a = "Stay calm";\nexport const B = () => <p className="x">Hello there</p>;`;
    expect(texts(src)).toEqual(expect.arrayContaining(["Stay calm", "Hello there"]));
  });
  it("leaves out comments, identifiers and import paths", () => {
    const src = `// a BigInt-safe comment\n/* safe block */\nimport { z } from 'zod-safe';\nconst r = Schema.safeParse(x);`;
    const all = texts(src).join(" | ");
    expect(all).not.toMatch(/safe/);
  });
  it("keeps JSX text that runs over several lines or sits between expressions", () => {
    const src = `const A = () => (\n  <p>\n    Tap {icon} then\n    Add to Home Screen\n  </p>\n);`;
    const found = extractCopy(src) as { text: string; line: number }[];
    expect(found).toEqual(
      expect.arrayContaining([
        { text: "Tap", line: 3 },
        { text: "then Add to Home Screen", line: 3 },
      ]),
    );
  });
  it("handles apostrophes inside comments and escaped quotes", () => {
    const src = `// it's fine\nconst s = 'don\\'t sell';`;
    expect(texts(src)).toContain("don't sell");
  });
});
