import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper without types
import { designIssues } from "./check-design.mjs";

type Issue = { line: number; rule: string };
const rules = (file: string, src: string) => (designIssues(file, src) as Issue[]).map((x) => `${x.line} ${x.rule}`);

const LANDING = "src/components/landing/sea.css";
const APP_CSS = "src/styles.css";
const TSX = "src/components/app/Example.tsx";
const OG = "src/routes/api/og/-render/cards.tsx";
const PARTS = "src/components/share/CardParts.tsx";
const ART = "src/components/share/ShareCardArt.tsx";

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
  it("fails on a radial gradient in landing CSS, the share card's old glows included", () => {
    const src = [".sg-blob {", "  background: radial-gradient(closest-side, red, transparent);", "}"].join("\n");
    expect(rules(LANDING, src)).toEqual(["2 radial-gradient"]);
    expect(rules("src/components/how/how.css", src)).toEqual(["2 radial-gradient"]);
    const glow = [
      ".sg-card-square .sg-card-glow {",
      "  background: radial-gradient(260px 220px at 0 0, red, transparent);",
      "}",
    ];
    expect(rules(LANDING, glow.join("\n"))).toEqual(["2 radial-gradient"]);
  });
  it("passes the two weights, the radius family and comments", () => {
    const css = [
      "/* font-weight: 500; border-radius: 16px; radial-gradient */",
      ".a { font-weight: 400; border-radius: 12px; }",
      ".b { font-weight: 600; border-radius: 20px 20px 0 0; }",
      ".c { border-radius: 999px; }",
      ".d { border-radius: var(--radius-card); }",
    ].join("\n");
    expect(rules(LANDING, css)).toEqual([]);
    const tsx = [
      "// font-medium was here",
      `const a = <p className="font-regular rounded-tile md:font-semibold">x</p>;`,
      `const b = <div className="rounded-[999px]" />;`,
    ].join("\n");
    expect(rules(TSX, tsx)).toEqual([]);
  });

  it("fails on a third weight, an off-family radius or text under 11 px in inline styles and SVG props", () => {
    const src = [
      `const a = <span style={{ color: "#fff", fontWeight: 500 }}>x</span>;`,
      `const b = <span style={{ fontWeight: w ? 700 : 400 }}>x</span>;`,
      `const c = <tspan fontWeight={300}>x</tspan>;`,
      `const d = { fontWeight: "bold" };`,
      `const e = { borderRadius: 16, padding: 0 };`,
      `const f = { borderRadius: "6px" };`,
      `const g = <text fontSize={10}>x</text>;`,
      `const h = { fontSize: 9.5 };`,
    ].join("\n");
    expect(rules(TSX, src)).toEqual([
      "1 fontWeight 500",
      "2 fontWeight 700",
      "3 fontWeight 300",
      "4 fontWeight bold",
      "5 borderRadius 16",
      "6 borderRadius 6",
      "7 fontSize 10",
      "8 fontSize 9.5",
    ]);
  });
  it("passes the two weights, the radius family, 11 px and up, and values it cannot read", () => {
    const src = [
      `const a = <span style={{ fontWeight: w.who ? 600 : 400 }}>x</span>;`,
      `const b = <tspan fontWeight={600}>x</tspan>;`,
      `const c = { borderRadius: 999, fontSize: 22 };`,
      `const d = { borderRadius: dot, fontSize: fs };`,
      `const e = <text fontSize={11}>x</text>;`,
    ].join("\n");
    expect(rules(TSX, src)).toEqual([]);
  });
  it("fails on a radial glow anywhere in the server's images", () => {
    const frame = [
      "function SiteFrame() {",
      `  return <div><Glows id="site" width={1200} height={630} glows={GLOWS} /></div>;`,
      "}",
    ].join("\n");
    expect(rules(OG, frame)).toEqual(["2 radial glow"]);
    const own = ["function Blob() {", `  return <svg><radialGradient id="b" /></svg>;`, "}"].join("\n");
    expect(rules(OG, own)).toEqual(["2 radial glow"]);
    expect(rules(PARTS, own)).toEqual(["2 radial glow"]);
    const css = [`const a = { background: "radial-gradient(red, transparent)" };`].join("\n");
    expect(rules(OG, css)).toEqual(["1 radial glow"]);
    // Outside the images, an SVG gradient is not a page glow.
    expect(rules(TSX, own)).toEqual([]);
  });
  it("fails on the share card's old glows where they were drawn and placed", () => {
    const parts = ["export function Glows() {", `  return <svg><radialGradient id="g" /></svg>;`, "}"].join("\n");
    expect(rules(PARTS, parts)).toEqual(["2 radial glow"]);
    const art = [
      "export function ShareCardArt() {",
      "  return <div><Glows id={id} width={width} height={height} glows={CARD_GLOWS[shape]} /></div>;",
      "}",
    ].join("\n");
    expect(rules(ART, art)).toEqual(["2 radial glow"]);
  });
  it("fails on an uppercase or Geist Mono label on the landing, but not on the face's own declaration", () => {
    const css = [
      "@font-face {",
      '  font-family: "Geist Mono";',
      '  src: url("mono.woff2") format("woff2");',
      "}",
      ".sg-rc-head {",
      '  font-family: "Geist Mono", ui-monospace, monospace;',
      "  text-transform: uppercase;",
      "}",
    ].join("\n");
    expect(rules(LANDING, css)).toEqual(["7 uppercase label", "6 Geist Mono label"]);
    expect(rules(LANDING, ".sg-rc-head { font-size: 13px; color: var(--t3); }")).toEqual([]);
  });
  it("fails on a drop-shadow or an SVG linear gradient on a data mark, in CSS or in code", () => {
    expect(rules(APP_CSS, ":root { --lt-dot-glow: drop-shadow(0 0 6px rgb(98 224 255 / 0.6)); }")).toEqual([
      "1 drop-shadow",
    ]);
    const tsx = [
      `const a = <circle r={7} style={{ filter: "drop-shadow(0 0 6px red)" }} />;`,
      `const b = <linearGradient id="door-shade" x1="0" x2="0" y1="0" y2="1" />;`,
      `const c = <rect fill="var(--color-accent)" fillOpacity={0.08} />;`,
      `const d = <div className="shadow-card backdrop-blur-xl" />;`,
    ].join("\n");
    expect(rules(TSX, tsx)).toEqual(["1 drop-shadow", "2 svg gradient"]);
    expect(rules(APP_CSS, ".card { box-shadow: 0 1px 2px rgb(0 0 0 / 0.2); backdrop-filter: blur(20px); }")).toEqual(
      [],
    );
  });
});
