/**
 * Patches libsodium-wrappers-sumo's exports map to always use the CJS build.
 * The ESM bundle references libsodium-sumo.mjs which is not distributed.
 * Run via postinstall so it survives npm install.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = join(root, 'node_modules', 'libsodium-wrappers-sumo', 'package.json');

try {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.exports = {
    '.': {
      require: './dist/modules-sumo/libsodium-wrappers.js',
      default:  './dist/modules-sumo/libsodium-wrappers.js',
    },
  };
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), 'utf8');
  console.log('[postinstall] Patched libsodium-wrappers-sumo to use CJS build.');
} catch (e) {
  console.warn('[postinstall] Could not patch libsodium-wrappers-sumo:', e.message);
}

// Make shell scripts executable on Unix
try {
  const { chmodSync } = await import('node:fs');
  chmodSync(join(root, 'run.sh'), 0o755);
  chmodSync(join(root, 'setup.sh'), 0o755);
} catch { /* Windows — ignore */ }
