import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  // Root at project root so src/ui and src/shared are both reachable
  root: resolve(__dirname, 'src/ui'),
  publicDir: resolve(__dirname, 'src/ui/public'),
  build: {
    outDir: resolve(__dirname, 'dist/ui'),
    emptyOutDir: true,
  },
  server: {
    port: 4738,
    host: '127.0.0.1',
    fs: {
      // Allow serving files from project root (needed for ../shared/ imports)
      allow: [resolve(__dirname)],
    },
    proxy: {
      '/api': 'http://127.0.0.1:4737',
    },
  },
});
