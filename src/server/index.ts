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
import { startDesktopNotifier, desktopNotificationsEnabled } from './notify.js';
import { startHubHousekeeping } from '../hub/manager.js';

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
// One address for everything: the API, MCP and the UI are all served on
// http://127.0.0.1:<PORT> (4737). run.bat and the autostart task build the UI
// into dist/ui first. (Contributors can still run Vite with hot reload via
// `npm run ui:dev`, which proxies /api to this server.)
if (UI_ENABLED) {
  const uiDistPath = join(__dirname, '../../dist/ui');
  if (existsSync(join(uiDistPath, 'index.html'))) {
    app.use(express.static(uiDistPath, { index: 'index.html', maxAge: 0 }));
    // SPA fallback
    app.get('*', (_req, res) => {
      res.sendFile(join(uiDistPath, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.status(503).type('html').send(`<!doctype html><meta charset="utf-8"><title>VaultF</title>
<body style="font-family:system-ui;max-width:560px;margin:80px auto;line-height:1.5">
<h2>VaultF is running, but the UI is not built yet</h2>
<p>Close this tab and start <b>run.bat</b> (Windows) or <b>./run.sh</b>, which build the UI, or run <code>npm run build:ui</code> in the VaultF folder and reload.</p>
<p>The API and MCP endpoint already work at this address.</p></body>`);
    });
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

  startDesktopNotifier();
  startHubHousekeeping();

  const server = app.listen(PORT, '127.0.0.1', () => {
    const ui = UI_ENABLED ? ` | UI: http://127.0.0.1:${PORT}` : ' | UI disabled';
    console.log(`\n🔐 VaultF running on http://127.0.0.1:${PORT}${ui}`);
    console.log(`   MCP:      http://127.0.0.1:${PORT}/mcp  (stdio bridge: dist/mcp/stdio.js)`);
    console.log(`   Desktop notifications: ${desktopNotificationsEnabled() ? 'on' : 'off'}`);
    console.log(`   Initialized: ${isVaultInitialized()}\n`);
  });

  // Graceful shutdown
  process.on('SIGINT', () => { server.close(); process.exit(0); });
  process.on('SIGTERM', () => { server.close(); process.exit(0); });
}

start();
