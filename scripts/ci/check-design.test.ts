import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper without types
import { designIssues } from "./check-design.mjs";

type Issue = { line: number; rule: string };
const rules = (file: string, src: string) => (designIssues(file, src) as Issue[]).map((x) => `${x.line} ${x.rule}`);

const LANDING = "src/components/landing/sea.css";
const APP_CSS = "src/styles.css";
const TSX = "src/components/app/Example.tsx";

describe("the design check", () => {
  it("fails on a third type weight in a class", () => {
    const src = [
      `const a = <p className="text-body font-light">x</p>;`,
      `const b = <p className="md:font-medium text-fg-1">x</p>;`,
      `const c = "font-bold";`,
    ].join("\n");
    expect(rules(TSX, src)).toEqual(["1 font-light", "2 font-medium", "3 font-bold"]);
  });
  it("fails on font-weight 300, 500, 700 and bold in CSS", () => {
    const src = [
      ".a {",
      "  font-weight: 300;",
      "}",
      ".b { font-weight: 500; }",
      ".c { font-weight: 700 }",
      ".d { font-weight: bold; }",
    ].join("\n");
    expect(rules(APP_CSS, src)).toEqual([
      "2 font-weight 300",
      "4 font-weight 500",
      "5 font-weight 700",
      "6 font-weight bold",
    ]);
  });
  it("fails on a radius outside 0, 12, 20, 28 and pill, in CSS, a token or a class", () => {
    const css = [
      ".a { border-radius: 16px; }",
      ".b { border-radius: 24px 24px 0 0; }",
      ".c { border-top-left-radius: 6px; }",
      ":root { --radius-tile: 14px; }",
    ].join("\n");
    expect(rules(APP_CSS, css)).toEqual([
      "1 border-radius 16px",
      "2 border-radius 24px 24px 0 0",
      "3 border-radius 6px",
      "4 radius token 14px",
    ]);
    expect(rules(TSX, `const a = <div className="rounded-[16px] p-4" />;`)).toEqual(["1 rounded-[16px]"]);
  });
  it("fails on a radial gradient in landing CSS, outside the share card's glows", () => {
    const src = [".sg-blob {", "  background: radial-gradient(closest-side, red, transparent);", "}"].join("\n");
    expect(rules(LANDING, src)).toEqual(["2 radial-gradient"]);
    expect(rules("src/components/how/how.css", src)).toEqual(["2 radial-gradient"]);
  });
  it("passes the two weights, the radius family, the share card's glows and comments", () => {
    const css = [
      "/* font-weight: 500; border-radius: 16px; radial-gradient */",
      ".a { font-weight: 400; border-radius: 12px; }",
      ".b { font-weight: 600; border-radius: 20px 20px 0 0; }",
      ".c { border-radius: 999px; }",
      ".d { border-radius: var(--radius-card); }",
      ".sg-card-square .sg-card-glow {",
      "  background: radial-gradient(260px 220px at 0 0, red, transparent);",
      "}",
    ].join("\n");
    expect(rules(LANDING, css)).toEqual([]);
    const tsx = [
      "// font-medium was here",
      `const a = <p className="font-regular rounded-tile md:font-semibold">x</p>;`,
      `const b = <div className="rounded-[999px]" />;`,
    ].join("\n");
    expect(rules(TSX, tsx)).toEqual([]);
  });
});
