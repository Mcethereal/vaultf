/**
 * VaultF server entry point.
 * Binds exclusively to 127.0.0.1.
 */

import 'dotenv/config';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { loopbackOnly, loopbackHostOnly, securityHeaders } from './middleware.js';
import routes from './routes.js';
import { mountMcpHttp } from '../mcp/http.js';
import { getDb } from './db.js';
import { isVaultInitialized } from './auth.js';

const PORT        = parseInt(process.env['PORT'] ?? '4737', 10);
const UI_ENABLED  = process.env['UI_ENABLED'] !== 'false';
const INIT_ONLY   = process.argv.includes('--init-only');

const __dirname = dirname(fileURLToPath(import.meta.url));

const app = express();

// ─── Global middleware ────────────────────────────────────────────────────────
app.set('trust proxy', false);
app.use(loopbackOnly);
app.use(loopbackHostOnly);
app.use(securityHeaders);
app.use(express.json({ limit: '1mb' }));

// ─── API routes ───────────────────────────────────────────────────────────────
app.use(routes);

// ─── MCP (Streamable HTTP) — used by agents and by the stdio bridge ──────────
mountMcpHttp(app);

// ─── Serve UI (optional) ──────────────────────────────────────────────────────
if (UI_ENABLED) {
  // In dev (tsx watch): Vite serves the UI on a separate port proxied here
  // In prod (after build): serve static from dist/ui
  const uiDistPath = join(__dirname, '../../dist/ui');
  if (existsSync(uiDistPath)) {
    app.use(express.static(uiDistPath));
    // SPA fallback
    app.get('*', (_req, res) => {
      res.sendFile(join(uiDistPath, 'index.html'));
    });
  } else {
    // Dev mode: redirect to Vite dev server
    const VITE_PORT = PORT + 1;
    app.get('/', (_req, res) => res.redirect(`http://127.0.0.1:${VITE_PORT}`));
  }
}

// ─── Startup ──────────────────────────────────────────────────────────────────

function start() {
  // Ensure DB exists
  getDb();

  if (INIT_ONLY) {
    console.log('VaultF: DB initialized at', process.env['VAULT_DATA_DIR'] ?? '%LOCALAPPDATA%\\VaultF');
    console.log('Vault initialized:', isVaultInitialized());
    process.exit(0);
  }

  const server = app.listen(PORT, '127.0.0.1', () => {
    const ui = UI_ENABLED ? ` | UI: http://127.0.0.1:${PORT}` : ' | UI disabled';
    console.log(`\n🔐 VaultF running on http://127.0.0.1:${PORT}${ui}`);
    console.log(`   MCP:      http://127.0.0.1:${PORT}/mcp  (stdio bridge: dist/mcp/stdio.js)`);
    console.log(`   Initialized: ${isVaultInitialized()}\n`);
  });

  // Graceful shutdown
  process.on('SIGINT', () => { server.close(); process.exit(0); });
  process.on('SIGTERM', () => { server.close(); process.exit(0); });
}

start();
