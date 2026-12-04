import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * sea.css keeps two copies of the landing's dark values: one for the theme the head script sets (data-theme="dark")
 * and one for a visitor without JavaScript (no data-theme, the device's prefers-color-scheme). They must never drift.
 */
const css = fs.readFileSync(path.join(process.cwd(), 'src/components/landing/sea.css'), 'utf8');

/** The declarations of the first rule with this exact selector, one per line, trimmed. */
function block(selector: string): string[] {
  const at = css.indexOf(selector + ' {');
  expect(at, selector).toBeGreaterThan(-1);
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return css
    .slice(open + 1, close)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

describe('the landing theme in sea.css', () => {
  it('has the same dark values for a pick and for no JavaScript', () => {
    const picked = block(':root[data-theme="dark"] .sg');
    const noScript = block(':root:not([data-theme]) .sg');
    expect(picked.length).toBeGreaterThan(70);
    expect(noScript).toEqual(picked);
    expect(block(':root:not([data-theme]):has(.sg)')).toEqual(block(':root[data-theme="dark"]:has(.sg)'));
  });

  it('dark only changes variables that light sets', () => {
    const names = (lines: string[]) => lines.filter((l) => l.startsWith('--')).map((l) => l.slice(0, l.indexOf(':')));
    const light = new Set(names(block('.sg')));
    for (const n of names(block(':root[data-theme="dark"] .sg'))) expect(light.has(n), n).toBe(true);
  });

  it('follows the device only where no theme is set', () => {
    const media = [...css.matchAll(/@media \(prefers-color-scheme: dark\) \{\s*([^{]+)\{/g)].map((m) => m[1]!.trim());
    expect(media).toEqual([':root:not([data-theme]):has(.sg)', ':root:not([data-theme]) .sg']);
  });
});
