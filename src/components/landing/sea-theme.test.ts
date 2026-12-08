import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { colors, contrast, lightColors } from "@/design/tokens";

/**
 * sea.css has one set of the landing's dark values, for the theme the head script sets (data-theme="dark"), for a
 * visitor without JavaScript (no data-theme: dark, as a first visit is) and for the share page (.sg-dark).
 */
const css = fs.readFileSync(path.join(process.cwd(), "src/components/landing/sea.css"), "utf8");

/** Where the first rule that starts with this exact selector begins. */
function ruleAt(selector: string): number {
  const at = [selector + " {", selector + ",\n"].map((s) => css.indexOf(s)).find((i) => i > -1) ?? -1;
  expect(at, selector).toBeGreaterThan(-1);
  return at;
}

/** That rule's selector list. */
function selectors(selector: string): string[] {
  const at = ruleAt(selector);
  return css
    .slice(at, css.indexOf("{", at))
    .split(",")
    .map((s) => s.trim());
}

/** That rule's declarations, one per line, trimmed. */
function block(selector: string): string[] {
  const at = ruleAt(selector);
  const open = css.indexOf("{", at);
  const close = css.indexOf("}", open);
  return css
    .slice(open + 1, close)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

describe("the landing theme in sea.css", () => {
  it("is dark without JavaScript, with the same values as a dark pick", () => {
    expect(block(':root[data-theme="dark"] .sg').length).toBeGreaterThan(60);
    expect(selectors(':root[data-theme="dark"] .sg')).toContain(":root:not([data-theme]) .sg");
    expect(selectors(':root[data-theme="dark"]:has(.sg)')).toContain(":root:not([data-theme]):has(.sg)");
  });

  it("dark only changes variables that light sets", () => {
    const names = (lines: string[]) => lines.filter((l) => l.startsWith("--")).map((l) => l.slice(0, l.indexOf(":")));
    const light = new Set(names(block(".sg")));
    for (const n of names(block(':root[data-theme="dark"] .sg'))) expect(light.has(n), n).toBe(true);
  });

  it("keeps the share page dark with the same values, with or without JavaScript", () => {
    expect(selectors(':root[data-theme="dark"] .sg')).toEqual([
      ':root[data-theme="dark"] .sg',
      ":root:not([data-theme]) .sg",
      ".sg.sg-dark",
    ]);
    expect(selectors(':root[data-theme="dark"]:has(.sg)')).toEqual([
      ':root[data-theme="dark"]:has(.sg)',
      ":root:not([data-theme]):has(.sg)",
      ":root:has(.sg-dark)",
    ]);
  });

  it("never follows the device by itself: only the head script's Auto does", () => {
    expect(css).not.toMatch(/prefers-color-scheme/);
  });

  it("has one accent, the app's ice-blue, for the accent, the water and the waterline; text in it reads 4.5:1", () => {
    const value = (lines: string[], name: string) =>
      lines
        .find((l) => l.startsWith(`${name}:`))
        ?.slice(name.length + 1, -1)
        .trim()
        .toUpperCase();
    // The water matches the brand files: #0E8FB3 on light (lockup-ink, mark-ink), the dark accent on dark.
    for (const [lines, accent, water] of [
      [block(".sg"), lightColors.accent, "#0E8FB3"],
      [block(':root[data-theme="dark"] .sg'), colors.accent, colors.accent],
    ] as const) {
      for (const name of ["--acc", "--wl-line", "--wl-glass", "--wl-credit"])
        expect(value(lines, name), name).toBe(accent);
      expect(value(lines, "--water")).toBe(water);
      expect(value(lines, "--pic-water")).toBe(colors.accent);
      // The water is a shape, not text: 3:1 on the page.
      expect(contrast(water, value(lines, "--page")!), `${water} on the page`).toBeGreaterThanOrEqual(3);
      // Accent text: on the page, a card, a chip, and the credits on the water band.
      for (const ground of ["--page", "--card", "--chip", "--wl-band"])
        expect(contrast(accent, value(lines, ground)!), `${accent} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    }
    // No teal left anywhere in the landing's styles.
    expect(css).not.toMatch(/#(5fd3bd|0f766e|2bb79f|7ed0be|7fe0c4|3bc4a0|0b5e57|12876f)\b/i);
  });

  it("fills its charts as the app does: kept money and the gauge in the accent, slips and no buyers in their own colours", () => {
    const value = (lines: string[], name: string) =>
      lines
        .find((l) => l.startsWith(`${name}:`))
        ?.slice(name.length + 1, -1)
        .trim();
    for (const lines of [block(".sg"), block(':root[data-theme="dark"] .sg')]) {
      expect(value(lines, "--bar-k")).toBe("var(--acc)");
      expect(value(lines, "--g-value")).toBe("var(--acc)");
    }
    // Light sets them to the same hex as its warn and down; dark points at them, so a bar matches its legend dot.
    const light = block(".sg");
    expect(value(light, "--bar-s")).toBe(value(light, "--warn-r"));
    expect(value(light, "--bar-n")).toBe(value(light, "--down-r"));
    const dark = block(':root[data-theme="dark"] .sg');
    expect(value(dark, "--bar-s")).toBe("var(--warn-r)");
    expect(value(dark, "--bar-n")).toBe("var(--down-r)");
    // The old dark slip and no-buyers fills never come back.
    expect(css).not.toMatch(/#(e0a23a|f0705f)\b/i);
  });
});
