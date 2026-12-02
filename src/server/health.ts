import '@tanstack/react-start/server-only';
import pkg from '../../package.json';
import { Health, type SourceHealth } from '@/contracts';
import { json } from './http';

/** Commit SHA from the usual build/deploy env vars, or null when unknown. */
function commit(): string | null {
  const c = process.env.SOURCE_COMMIT || process.env.GIT_COMMIT || process.env.COMMIT_SHA || '';
  return c.trim() ? c.trim() : null;
}

/** Source health before the engine exists: every source "unknown". The engine replaces this with live state. */
export function currentSourceHealth(): SourceHealth[] {
  return (['coingecko', 'jupiter', 'solana_rpc'] as const).map((source) => ({
    source,
    status: 'unknown',
    checkedAt: null,
    lastOkAt: null,
    message: 'Not checked yet.',
    rateLimited: false,
    showingCachedFrom: null,
  }));
}

/** GET /api/health: 200 while the process runs (container healthcheck). No keys, no paths. */
export function GET(): Response {
  const body = Health.parse({
    ok: true,
    name: 'lowtide',
    version: pkg.version,
    commit: commit(),
    uptimeSec: Math.round(process.uptime()),
    sources: currentSourceHealth(),
  });
  return json(body);
}
