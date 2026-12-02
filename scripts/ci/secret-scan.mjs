#!/usr/bin/env node
// Secret scan over tracked files (git ls-files) plus untracked-not-ignored files. Run it before every commit.
// Uses gitleaks when a binary is on PATH (or GITLEAKS_BIN); always also runs the built-in regex scan,
// so the check works offline on any machine with only git + node.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root } from './lib.mjs';

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const files = [...new Set([...git('ls-files').split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')])].filter(Boolean);
const problems = [];

// 1. env files and key files must never be tracked
for (const f of files) {
  const base = path.basename(f);
  if (/^\.env(\..*)?$/.test(base) && base !== '.env.example') problems.push(`${f}: env file in repository`);
  if (/\.(pem|key|p12|pfx)$/i.test(base) || /^id_(rsa|ed25519)$/.test(base)) problems.push(`${f}: key file in repository`);
}

// 2. .env.example holds names only: every assignment must be empty.
if (fs.existsSync(path.join(root, '.env.example'))) {
  fs.readFileSync(path.join(root, '.env.example'), 'utf8').split('\n').forEach((line, i) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m && m[2].trim() !== '') problems.push(`.env.example:${i + 1}: ${m[1]} has a value (names only)`);
  });
}

// 3. content patterns
const B58 = '[1-9A-HJ-NP-Za-km-z]';
const rules = [
  ['CoinGecko API key', /\bCG-[A-Za-z0-9]{20,}\b/],
  ['CoinGecko key header with a value', /x-cg-(?:pro|demo)-api-key['"]?\s*[:=]\s*['"][A-Za-z0-9-]{10,}['"]/i],
  ['private key block', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
  ['base58 64-byte keypair (87-88 chars)', new RegExp(`(?<![1-9A-HJ-NP-Za-km-z])${B58}{86,88}(?![1-9A-HJ-NP-Za-km-z])`)],
  ['Solana keypair JSON (array of 64 bytes)', /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['RPC URL with an api key', /https?:\/\/[^\s'"]*[?&](?:api[-_]?key|apikey|key)=[A-Za-z0-9-]{12,}/i],
  ['generic secret assignment', /(?:api[_-]?key|secret|token|passwd|password)\s*[:=]\s*['"][A-Za-z0-9_-]{24,}['"]/i],
];
const SKIP = /(^|\/)(package-lock\.json|.*\.(png|jpg|jpeg|gif|ico|webp|woff2?))$/;
for (const f of files) {
  if (SKIP.test(f) || !fs.existsSync(path.join(root, f))) continue;
  let text;
  try { text = fs.readFileSync(path.join(root, f), 'utf8'); } catch { continue; }
  if (text.includes('\0')) continue;
  // A line can opt out with the marker `secret-scan: allow` on the same line, for PUBLIC values only. Never for real secrets.
  const lines = text.split('\n');
  for (const [name, re] of rules) {
    for (const line of lines) {
      if (line.includes('secret-scan: allow')) continue;
      const m = line.match(re);
      if (m) { problems.push(`${f}: ${name} (${m[0].slice(0, 6)}...redacted)`); break; }
    }
  }
}

// 4. gitleaks when available
const gl = process.env.GITLEAKS_BIN || 'gitleaks';
const probe = spawnSync(gl, ['version'], { encoding: 'utf8' });
if (probe.status === 0) {
  const r = spawnSync(gl, ['detect', '--source', root, '--no-banner', '--redact'], { stdio: 'inherit' });
  if (r.status !== 0) problems.push('gitleaks reported findings (see above)');
  console.log('gitleaks: ran');
} else {
  console.log('gitleaks: not installed, using built-in regex scan only');
}

if (problems.length) {
  console.error('Secret scan FAILED:\n' + problems.map((p) => '  - ' + p).join('\n'));
  process.exit(1);
}
console.log(`Secret scan passed (${files.length} files).`);
