import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      // Force the CJS build — the ESM bundle references libsodium.mjs which isn't distributed
      'libsodium-wrappers-sumo': resolve('./node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js'),
    },
  },
  test: {
    globals: false,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
    sequence: { concurrent: false },
  },
});
