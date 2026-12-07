import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { colors, contrast, contrastRules, lightColors, radii, solid, type } from "./tokens";

const css = fs.readFileSync(path.join(import.meta.dirname, "../styles.css"), "utf8");

describe("design tokens", () => {
  it("styles.css and tokens.ts carry the same colours", () => {
    for (const [name, value] of Object.entries(colors))
      expect(valueIn(css, name), `--color-${name}`).toBe(value.toUpperCase());
  });

  it("styles.css and tokens.ts carry the same type scale and radii", () => {
    for (const [name, t] of Object.entries(type)) {
      expect(css).toContain(`--text-${name}: ${t.size}px;`);
      expect(css).toContain(`--text-${name}--line-height: ${t.lineHeight}px;`);
    }
    for (const [name, px] of Object.entries(radii)) expect(css).toContain(`--radius-${name}: ${px}px;`);
  });

  it("every text colour reaches 4.5:1 on the background and all three surfaces", () => {
    const grounds = [colors.bg, colors["surface-1"], colors["surface-2"], colors["surface-3"]];
    for (const fg of [
      colors["fg-1"],
      colors["fg-2"],
      colors["fg-3"],
      colors.accent,
      colors.up,
      colors.down,
      colors.warn,
    ]) {
      for (const bg of grounds) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(contrastRules.text);
    }
  });

  it("pills reach 4.5:1 on their own tint over the page and every surface, and text on light fills reaches 4.5:1", () => {
    for (const k of ["up", "warn", "down", "accent"] as const)
      for (const ground of [colors.bg, colors["surface-1"], colors["surface-2"], colors["surface-3"]])
        expect(contrast(colors[k], solid(colors[`${k}-tint`], ground)), `${k} on ${ground}`).toBeGreaterThanOrEqual(
          4.5,
        );
    expect(contrast(colors["fg-2"], colors["surface-3"])).toBeGreaterThanOrEqual(4.5);
    for (const fill of [colors["fg-1"], colors.pressed, colors.accent])
      expect(contrast(colors["on-light"], fill)).toBeGreaterThanOrEqual(4.5);
  });

  it("dimmed decimals reach 3:1 on every surface (Display size only) and control edges reach 3:1", () => {
    for (const bg of [colors.bg, colors["surface-1"], colors["surface-2"], colors["surface-3"]]) {
      expect(contrast(colors["fg-dim"], bg)).toBeGreaterThanOrEqual(contrastRules.dimDecimalsAtDisplay);
    }
    expect(contrast(colors.control, colors.bg)).toBeGreaterThanOrEqual(contrastRules.controlEdge);
    expect(contrast(colors.control, colors["surface-1"])).toBeGreaterThanOrEqual(contrastRules.controlEdge);
  });

  it("status colours on bare #000 reach 4.5:1: the freshness dot, the gap figure and the 24h change at 390", () => {
    expect(colors.bg).toBe("#000000");
    for (const k of ["up", "warn", "down", "accent"] as const)
      expect(contrast(colors[k], "#000000"), k).toBeGreaterThanOrEqual(contrastRules.text);
  });

  it("the tints are 10% of their colour: the ratios measured on #000 and on a card", () => {
    const measured = { up: [11.3, 10.0], warn: [11.7, 10.3], down: [8.1, 7.2], accent: [11.9, 10.4] } as const;
    for (const [k, [onPage, onCard]] of Object.entries(measured) as [keyof typeof measured, readonly number[]][]) {
      expect(contrast(colors[k], solid(colors[`${k}-tint`], colors.bg)), `${k} on #000`).toBeCloseTo(onPage!, 1);
      expect(contrast(colors[k], solid(colors[`${k}-tint`], colors["surface-1"])), `${k} on a card`).toBeCloseTo(
        onCard!,
        1,
      );
    }
    expect(solid(colors["up-tint"])).toBe("#09170F");
  });

  it("matches the ratios measured on the design system sheet", () => {
    expect(contrast(colors["fg-1"], colors.bg)).toBeCloseTo(19.12, 1);
    expect(contrast(colors["fg-dim"], colors["surface-3"])).toBeCloseTo(3.14, 1);
  });
});

/** The declarations of the first rule whose selector list starts with `selector` (a plain block, no nesting). */
function block(selector: string): string {
  const at = css.indexOf(`\n${selector}`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  const open = css.indexOf("{", at);
  return css.slice(open + 1, css.indexOf("}", open));
}
const hexIn = (body: string, name: string) =>
  body.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1]?.toUpperCase();
/** A colour token's whole value (a hex or a tint's color-mix), upper-cased. */
function valueIn(body: string, name: string) {
  return body
    .match(new RegExp(`--color-${name}:\\s*([^;]+);`))?.[1]
    ?.trim()
    .toUpperCase();
}

describe("light and dark themes", () => {
  const light = block(':root[data-theme="light"],');
  const dark = block('[data-theme="dark"] {');

  it("block b (light) carries every light colour from tokens.ts, and color-scheme light", () => {
    for (const [name, hex] of Object.entries(lightColors))
      expect(hexIn(light, name), `--color-${name}`).toBe(hex.toUpperCase());
    expect(light).toContain("color-scheme: light;");
  });

  it("block c (a nested dark scope) re-declares every Midnight colour and the new tokens", () => {
    for (const [name, value] of Object.entries(colors))
      expect(valueIn(dark, name), `--color-${name}`).toBe(value.toUpperCase());
    for (const name of ["scrim", "accent-line", "accent-glow", "scrub", "logo-ring"]) {
      const inTheme = css.match(new RegExp(`--color-${name}:\\s*([^;]+);`))?.[1];
      expect(dark, name).toContain(`--color-${name}: ${inTheme};`);
      expect(light, name).toMatch(new RegExp(`--color-${name}:`));
    }
    expect(dark).toContain("color-scheme: dark;");
  });

  it("the --lt-* aliases re-resolve in every theme scope", () => {
    expect(css).toMatch(/\n:root,\n\[data-theme\] \{\n {2}--lt-bg: var\(--color-bg\);/);
  });

  it("light: every text colour reaches 4.5:1 on the page and all three surfaces", () => {
    const c = lightColors;
    for (const fg of [c["fg-1"], c["fg-2"], c["fg-3"], c.accent, c.up, c.down, c.warn]) {
      for (const bg of [c.bg, c["surface-1"], c["surface-2"], c["surface-3"]])
        expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(contrastRules.text);
    }
  });

  it("light: pills on their tints, text on filled buttons, control edges and dim cents", () => {
    const c = lightColors;
    expect(contrast(c.up, c["up-tint"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.warn, c["warn-tint"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.down, c["down-tint"])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.accent, c["accent-tint"])).toBeGreaterThanOrEqual(4.5);
    for (const fill of [c["fg-1"], c.pressed, c.accent])
      expect(contrast(c["on-light"], fill)).toBeGreaterThanOrEqual(4.5);
    for (const bg of [c.bg, c["surface-1"], c["surface-2"], c["surface-3"]])
      expect(contrast(c.control, bg)).toBeGreaterThanOrEqual(contrastRules.controlEdge);
    // Dim cents sit on the page (Display size only), as in dark.
    for (const bg of [c.bg, c["surface-1"], c["surface-2"]])
      expect(contrast(c["fg-dim"], bg)).toBeGreaterThanOrEqual(contrastRules.dimDecimalsAtDisplay);
  });

  it("light: matches the ratios on the token board (T1)", () => {
    const c = lightColors;
    expect(contrast(c["fg-1"], c["surface-3"])).toBeCloseTo(14.39, 1);
    expect(contrast(c["fg-3"], c["surface-3"])).toBeCloseTo(4.8, 1);
    expect(contrast(c.accent, c["surface-3"])).toBeCloseTo(4.69, 1);
    expect(contrast(c["on-light"], c.accent)).toBeCloseTo(6.15, 1);
    expect(contrast(c.control, c["surface-3"])).toBeCloseTo(3.23, 1);
    expect(contrast(c["fg-dim"], c.bg)).toBeCloseTo(3.54, 1);
  });
});
