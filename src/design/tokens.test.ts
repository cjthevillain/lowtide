import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { colors, contrast, contrastRules, radii, type } from './tokens';

const css = fs.readFileSync(path.join(import.meta.dirname, '../styles.css'), 'utf8');

describe('design tokens', () => {
  it('styles.css and tokens.ts carry the same colours', () => {
    for (const [name, hex] of Object.entries(colors)) {
      const m = css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`));
      expect(m?.[1]?.toUpperCase(), `--color-${name}`).toBe(hex.toUpperCase());
    }
  });

  it('styles.css and tokens.ts carry the same type scale and radii', () => {
    for (const [name, t] of Object.entries(type)) {
      expect(css).toContain(`--text-${name}: ${t.size}px;`);
      expect(css).toContain(`--text-${name}--line-height: ${t.lineHeight}px;`);
    }
    for (const [name, px] of Object.entries(radii)) expect(css).toContain(`--radius-${name}: ${px}px;`);
  });

  it('every text colour reaches 4.5:1 on the background and all three surfaces', () => {
    const grounds = [colors.bg, colors['surface-1'], colors['surface-2'], colors['surface-3']];
    for (const fg of [colors['fg-1'], colors['fg-2'], colors['fg-3'], colors.accent, colors.up, colors.down, colors.warn]) {
      for (const bg of grounds) expect(contrast(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(contrastRules.text);
    }
  });

  it('pills reach 4.5:1 on their own tint, and text on light fills reaches 4.5:1', () => {
    expect(contrast(colors.up, colors['up-tint'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.warn, colors['warn-tint'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.down, colors['down-tint'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.accent, colors['accent-tint'])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors['fg-2'], colors['surface-3'])).toBeGreaterThanOrEqual(4.5);
    for (const fill of [colors['fg-1'], colors.pressed, colors.accent]) expect(contrast(colors['on-light'], fill)).toBeGreaterThanOrEqual(4.5);
  });

  it('dimmed decimals reach 3:1 on every surface (Display size only) and control edges reach 3:1', () => {
    for (const bg of [colors.bg, colors['surface-1'], colors['surface-2'], colors['surface-3']]) {
      expect(contrast(colors['fg-dim'], bg)).toBeGreaterThanOrEqual(contrastRules.dimDecimalsAtDisplay);
    }
    expect(contrast(colors.control, colors.bg)).toBeGreaterThanOrEqual(contrastRules.controlEdge);
    expect(contrast(colors.control, colors['surface-1'])).toBeGreaterThanOrEqual(contrastRules.controlEdge);
  });

  it('matches the ratios measured on the design system sheet', () => {
    expect(contrast(colors['fg-1'], colors.bg)).toBeCloseTo(19.12, 1);
    expect(contrast(colors['fg-dim'], colors['surface-3'])).toBeCloseTo(3.14, 1);
  });
});
