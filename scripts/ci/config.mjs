// The ONE place that knows how the app is built and started, and which ports CI may use. Every other CI script reads
// from here. Stack: TanStack Start + Vite 8 + Nitro (node-server preset) -> .output/
import path from 'node:path';
import { root } from './lib-root.mjs';

/** Build command (also available as `npm run ci:build`). */
export const buildCommand = 'npm run ci:build';

/**
 * Ports this project may use on the shared machine: 4310-4314 (inclusive). The dev server takes 4310; CI servers and
 * the Lighthouse Chromium take the first free ones. Override with LOWTIDE_PORTS=4320-4324 on another machine.
 */
export const portRange = (process.env.LOWTIDE_PORTS || '4310-4314').split('-').map(Number);

/** Spawn spec for the production server on a given port: [executable, args, extra env]. Listens on 127.0.0.1:<port>. */
export function startSpec(port) {
  return [process.execPath, [path.join(root, '.output/server/index.mjs')], { PORT: String(port), HOST: '127.0.0.1' }];
}

/** Build output folders (relative to the repo root) scanned by the no-demo-data check (client AND server output). */
export const buildOutputDirs = ['.output'];

/** Client asset folders for the bundle budget (override with BUNDLE_DIR or a CLI argument). */
export const clientAssetDirs = ['.output/public'];

/**
 * Start writes the per-route first-load chunk lists (root entry + route chunks) into this server manifest.
 * Used for a route-accurate budget (a Vite manifest only has one client entry).
 */
export const startManifestDir = '.output/server';
export const startManifestPattern = /^_tanstack-start-manifest_v-.*\.mjs$/;

/** Files that must exist after a build, or the build step is considered broken. */
export const buildMarkers = ['.output/server/index.mjs'];

/** Env for every CI server: offline (no outside calls, no keys). */
export const ciServerEnv = { LOWTIDE_OFFLINE: '1', COINGECKO_PRO_API_KEY: '' };
