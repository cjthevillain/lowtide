import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** Files reached from client.ts through runtime (non-type) imports and re-exports. */
function runtimeGraph(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const src = fs.readFileSync(entry, 'utf8');
  for (const m of src.matchAll(/^(import|export)\s+(?!type\b)[^;]*?from\s+['"](\.[^'"]+)['"]/gm)) {
    const file = path.resolve(path.dirname(entry), m[2]!) + '.ts';
    if (fs.existsSync(file)) runtimeGraph(file, seen);
  }
  return seen;
}

describe('contracts/client', () => {
  it('pulls in no zod at runtime, so UI bundles stay small', () => {
    const files = [...runtimeGraph(path.join(import.meta.dirname, 'client.ts'))];
    expect(files.length).toBeGreaterThan(3);
    for (const f of files) expect(fs.readFileSync(f, 'utf8'), path.basename(f)).not.toMatch(/from ['"]zod['"]/);
  });
});
