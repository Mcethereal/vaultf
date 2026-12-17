/**
 * Writes VaultF into an agent app's MCP config and checks that the key works.
 * Used by the UI's "Connect an agent" wizard (POST /api/connect) and by
 * scripts/connect-agent.mjs (connect-*.bat).
 *
 * The agent key goes straight from VaultF into the app's own config file (or
 * `claude mcp add-json` over stdin). It is never returned to the browser,
 * never printed, and never passed on a command line.
 *
 * Test hooks: CLAUDE_CONFIG_DIRS (";"-separated) replaces the Claude Desktop
 * search, ANTIGRAVITY_CONFIG_FILES (";") the Antigravity one,
 * FREEBUFF_CONFIG_FILES (";") the Freebuff one, and VAULTF_CLAUDE_CLI the path
 * of the claude command.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';

export type ClientId = 'claude-desktop' | 'claude-code' | 'antigravity' | 'freebuff' | 'custom';

export const CLIENTS: Record<ClientId, { name: string; keyHint: string }> = {
  'claude-desktop': { name: 'Claude Desktop', keyHint: 'claude-desktop' },
  'claude-code': { name: 'Claude Code', keyHint: 'claude-code' },
  antigravity: { name: 'Google Antigravity', keyHint: 'antigravity' },
  freebuff: { name: 'Freebuff', keyHint: 'freebuff' },
  custom: { name: 'Other MCP app', keyHint: 'my-agent' },
};

export function isClientId(v: unknown): v is ClientId {
  return typeof v === 'string' && v in CLIENTS;
}

/** The repository root (the folder with package.json), from src/ or dist/. */
export function projectRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    if (existsSync(join(dir, 'package.json'))) return dir;
    dir = resolve(dir, '..');
  }
  return process.cwd();
}

export function bridgePath(): string {
  return join(projectRoot(), 'dist', 'mcp', 'stdio.js');
}

const CLAUDE_CONFIG_NAME = 'claude_desktop_config.json';

function home(): string {
  return process.env['USERPROFILE'] || process.env['HOME'] || homedir();
}

export function claudeDesktopDirs(): string[] {
  if (process.env['CLAUDE_CONFIG_DIRS']) return process.env['CLAUDE_CONFIG_DIRS'].split(';').filter(Boolean);
  const dirs: string[] = [];
  const appData = process.env['APPDATA'];
  const local = process.env['LOCALAPPDATA'];
  if (process.platform === 'win32') {
    if (appData && existsSync(join(appData, 'Claude'))) dirs.push(join(appData, 'Claude'));
    // Microsoft Store build keeps its config in a virtualised AppData
    if (local && existsSync(join(local, 'Packages'))) {
      for (const pkg of readdirSync(join(local, 'Packages'))) {
        if (!/^Claude_/i.test(pkg)) continue;
        const d = join(local, 'Packages', pkg, 'LocalCache', 'Roaming', 'Claude');
        if (existsSync(d)) dirs.push(d);
      }
    }
    if (!dirs.length && appData) dirs.push(join(appData, 'Claude'));
  } else if (process.platform === 'darwin') {
    dirs.push(join(home(), 'Library', 'Application Support', 'Claude'));
  } else {
    dirs.push(join(home(), '.config', 'Claude'));
  }
  return dirs;
}

export function claudeDesktopFiles(): string[] {
  return claudeDesktopDirs().map((d) => join(d, CLAUDE_CONFIG_NAME));
}

/**
 * Antigravity reads ~/.gemini/config/mcp_config.json. Earlier builds read
 * ~/.gemini/antigravity/mcp_config.json, so that one is updated too when it exists.
 */
export function antigravityFiles(): string[] {
  if (process.env['ANTIGRAVITY_CONFIG_FILES']) return process.env['ANTIGRAVITY_CONFIG_FILES'].split(';').filter(Boolean);
  const files = [join(home(), '.gemini', 'config', 'mcp_config.json')];
  const legacy = join(home(), '.gemini', 'antigravity', 'mcp_config.json');
  if (existsSync(legacy)) files.push(legacy);
  return files;
}

/**
 * Freebuff loads global MCP servers from ~/.agents/mcp.json.
 * (~/.freebuff/mcp.json is Freebuff's internal manifest cache.)
 */
export function freebuffFiles(): string[] {
  if (process.env['FREEBUFF_CONFIG_FILES']) return process.env['FREEBUFF_CONFIG_FILES'].split(';').filter(Boolean);
  return [join(home(), '.agents', 'mcp.json')];
}

export function isFreebuffDetected(): boolean {
  if (process.env['FREEBUFF_CONFIG_FILES']) return true;
  return [
    join(home(), '.freebuff'),
    join(home(), '.config', 'manicode', 'freebuff.exe'),
    join(home(), '.config', 'manicode', 'freebuff-metadata.json'),
    join(home(), '.agents', 'mcp.json'),
  ].some((p) => existsSync(p));
}

export function resolveCustomConfigPath(rawPath: string): string {
  const trimmed = rawPath.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  if (!trimmed || !/\.json$/i.test(trimmed)) {
    throw new ConnectError('Give the full path to a .json MCP config file (for example ~/.cursor/mcp.json).');
  }
  const expanded = /^~(?:[\\/]|$)/.test(trimmed)
    ? join(home(), trimmed.slice(1).replace(/^[\\/]+/, ''))
    : trimmed;
  return resolve(expanded);
}

export class ConnectError extends Error {}

/** Merge mcpServers.vaultf into a JSON config file, keeping everything else. Returns the backup path, if any. */
export function mergeInto(file: string, entry: Record<string, unknown>): string | null {
  let config: Record<string, unknown> = {};
  let backup: string | null = null;
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8').replace(/^﻿/, '');
    if (raw.trim()) {
      try { config = JSON.parse(raw) as Record<string, unknown>; }
      catch { throw new ConnectError(`${file} is not valid JSON, so it was left untouched. Fix or delete it, then try again.`); }
    }
    backup = `${file}.bak-${Date.now()}`;
    copyFileSync(file, backup);
  } else {
    mkdirSync(dirname(file), { recursive: true });
  }
  if (typeof config !== 'object' || config === null || Array.isArray(config)) config = {};
  const servers = (typeof config['mcpServers'] === 'object' && config['mcpServers'] !== null && !Array.isArray(config['mcpServers']))
    ? config['mcpServers'] as Record<string, unknown> : {};
  servers['vaultf'] = entry;
  config['mcpServers'] = servers;
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n', 'utf8'); // no BOM
  return backup;
}

/** True when the file already has a vaultf server entry. */
export function hasVaultfEntry(file: string): boolean {
  try {
    const c = JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, '')) as { mcpServers?: Record<string, unknown> };
    return Boolean(c.mcpServers && 'vaultf' in c.mcpServers);
  } catch { return false; }
}

/** Path of the claude CLI, or null. */
export function findClaudeCli(): string | null {
  if (process.env['VAULTF_CLAUDE_CLI']) return process.env['VAULTF_CLAUDE_CLI'];
  const r = process.platform === 'win32'
    ? spawnSync('where', ['claude'], { encoding: 'utf8', windowsHide: true })
    : spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const lines = String(r.stdout).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Prefer the native .exe, then the npm .cmd shim
  return lines.find((l) => /\.exe$/i.test(l)) ?? lines.find((l) => /\.cmd$/i.test(l)) ?? lines[0] ?? null;
}

/** Adds the server to Claude Code at user scope. The JSON (with the key) goes over stdin. */
export function addToClaudeCode(entry: Record<string, unknown>): { ok: true } | { ok: false; message: string } {
  const cli = findClaudeCli();
  if (!cli) return { ok: false, message: 'The claude command was not found on PATH. Install Claude Code, open a new terminal, then try again.' };
  const json = JSON.stringify({ type: 'stdio', ...entry });
  const run = (args: string[], input?: string) => (/\.cmd$/i.test(cli)
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `"${cli}" ${args.join(' ')}`], { input, encoding: 'utf8', windowsVerbatimArguments: true, windowsHide: true })
    : spawnSync(cli, args, { input, encoding: 'utf8', windowsHide: true }));
  // Remove an older entry first so the new key replaces it
  run(['mcp', 'remove', 'vaultf', '--scope', 'user']);
  const r = run(['mcp', 'add-json', 'vaultf', '-', '--scope', 'user'], json);
  if (r.status !== 0) {
    const why = String(r.stderr || r.stdout || 'unknown error').trim().split('\n')[0];
    return { ok: false, message: `claude mcp add-json failed: ${why}. Update Claude Code (claude update) and try again.` };
  }
  return { ok: true };
}

/** Tests run the TypeScript bridge through tsx: [tsx-cli, src/mcp/stdio.ts]. */
let bridgeArgsOverride: string[] | null = null;
export function setBridgeArgs(args: string[] | null): void { bridgeArgsOverride = args; }

export type KeyCheck = { ok: true; profiles: string[]; you: string | null } | { ok: false; message: string };

/**
 * Starts the stdio bridge exactly as the agent app will, signs in with the
 * key and makes a real tool call (vaultf_board_agents when the board is on,
 * else list_profiles). Proves the whole path: bridge, server, unlock, key.
 */
export function checkKey(key: string, opts: { bridge?: string; timeoutMs?: number; env?: Record<string, string> } = {}): Promise<KeyCheck> {
  const bridge = opts.bridge ?? bridgePath();
  const args = bridgeArgsOverride ?? [bridge];
  if (!bridgeArgsOverride && !existsSync(bridge)) return Promise.resolve({ ok: false, message: 'The MCP bridge (dist/mcp/stdio.js) is not built yet. Run "npm run build:server" in the VaultF folder.' });
  return new Promise((resolveCheck) => {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, ...(opts.env ?? {}), VAULTF_AGENT_KEY: key, VAULTF_AUTO_AUTH: 'false' },
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    let out = '';
    let profiles: string[] = [];
    let token = '';
    let settled = false;
    const done = (r: KeyCheck) => { if (settled) return; settled = true; clearTimeout(timer); child.kill(); resolveCheck(r); };
    const timer = setTimeout(() => done({ ok: false, message: 'The bridge did not answer within 15 seconds.' }), opts.timeoutMs ?? 15_000);
    child.on('error', (e) => done({ ok: false, message: `Could not start the bridge: ${e.message}` }));
    const send = (m: unknown) => child.stdin.write(JSON.stringify(m) + '\n');
    const textOf = (msg: { result?: { content?: Array<{ text?: string }> }; error?: { message?: string } }) =>
      msg.result?.content?.[0]?.text ?? msg.error?.message ?? '';
    child.stdout.on('data', (d: Buffer) => {
      out += d.toString('utf8');
      let nl: number;
      while ((nl = out.indexOf('\n')) >= 0) {
        const line = out.slice(0, nl); out = out.slice(nl + 1);
        let msg: { id?: number; result?: { content?: Array<{ text?: string }>; tools?: Array<{ name: string }> }; error?: { message?: string } };
        try { msg = JSON.parse(line) as typeof msg; } catch { continue; }
        if (msg.id === 1) {
          send({ jsonrpc: '2.0', method: 'notifications/initialized' });
          send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'authenticate', arguments: {} } });
        } else if (msg.id === 2) {
          const t = textOf(msg);
          let parsed: { scoped_token?: string; profiles?: string[] } = {};
          try { parsed = JSON.parse(t) as { scoped_token?: string; profiles?: string[] }; } catch { /* error text */ }
          if (!parsed.scoped_token) { done({ ok: false, message: t.replace(/^Error:\s*/, '') || 'Unknown error' }); return; }
          profiles = parsed.profiles ?? [];
          token = parsed.scoped_token;
          // A real tool call with the token, the same way the agent will make one
          send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'vaultf_board_agents', arguments: { scoped_token: token } } });
        } else if (msg.id === 3) {
          const t = textOf(msg);
          let you: string | null = null;
          try { you = (JSON.parse(t) as { you?: string }).you ?? null; } catch { /* board off */ }
          if (you || !/unknown tool|not found/i.test(t)) { done({ ok: true, profiles, you }); return; }
          send({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_profiles', arguments: { scoped_token: token } } });
        } else if (msg.id === 4) {
          done({ ok: true, profiles, you: null });
        }
      }
    });
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'vaultf-connect', version: '1' } } });
  });
}

/** The config entry an app needs: node + the bridge + the key in env. */
export function serverEntry(key: string, client: ClientId): Record<string, unknown> {
  const env: Record<string, string> = { VAULTF_AGENT_KEY: key };
  if (process.env['PORT'] && process.env['PORT'] !== '4737') env['PORT'] = process.env['PORT'];
  if (process.env['VAULT_DATA_DIR']) env['VAULT_DATA_DIR'] = process.env['VAULT_DATA_DIR'];
  const entry: Record<string, unknown> = { command: process.execPath, args: [bridgePath()], env };
  // vaultf_board_wait holds a call open for up to 120 s; give Antigravity room for it
  if (client === 'antigravity') entry['timeoutSeconds'] = 180;
  return entry;
}

export interface WriteResult { files: string[]; backups: string[] }

/** Writes the key into the app's config. Throws ConnectError with a readable message. */
export function writeClientConfig(client: ClientId, key: string, opts: { configPath?: string } = {}): WriteResult {
  const entry = serverEntry(key, client);
  if (client === 'claude-code') {
    const r = addToClaudeCode(entry);
    if (!r.ok) throw new ConnectError(r.message);
    return { files: ['Claude Code user settings (claude mcp, user scope)'], backups: [] };
  }
  if (client === 'custom') {
    if (!opts.configPath) throw new ConnectError("Enter the path to the app's mcp.json file");
    const target = resolveCustomConfigPath(opts.configPath);
    const backup = mergeInto(target, entry);
    return { files: [target], backups: backup ? [backup] : [] };
  }
  const files = client === 'antigravity'
    ? antigravityFiles()
    : client === 'freebuff'
      ? freebuffFiles()
      : claudeDesktopFiles();
  const backups: string[] = [];
  for (const f of files) {
    const b = mergeInto(f, entry);
    if (b) backups.push(b);
  }
  return { files, backups };
}

/** What the wizard says to do after writing the config. */
export function nextSteps(client: ClientId): string[] {
  if (client === 'claude-desktop') return [
    'Fully quit Claude Desktop: right-click its icon in the system tray (bottom right, near the clock) and choose Quit. Closing the window is not enough, it keeps running in the tray.',
    'Open Claude Desktop again and start a new chat. VaultF shows "connected" here the moment it signs in.',
  ];
  if (client === 'claude-code') return [
    'Start a new Claude Code session (sessions that are already open keep their old servers). Run /mcp to see vaultf.',
  ];
  if (client === 'freebuff') return [
    'Start a new Freebuff session (or restart it). VaultF was added to ~/.agents/mcp.json.',
    'If Freebuff prompts you to approve or enable the vaultf MCP server, accept it (or enable it via /mcp).',
  ];
  if (client === 'custom') return [
    'Restart the app (or reload its MCP servers) so it loads the new vaultf entry from that config file.',
  ];
  return [
    'In Antigravity open the MCP servers panel (... > MCP Servers) and press refresh or restart on "vaultf", or restart Antigravity.',
  ];
}

// ─── What is installed ───────────────────────────────────────────────────────

export interface ClientInfo {
  id: ClientId;
  name: string;
  detected: boolean;
  configured: boolean;
  where: string;
  /** Claude Desktop only: it is running and must be fully quit to load a new config. */
  running?: boolean;
}

export function detectClients(): ClientInfo[] {
  const cd = claudeDesktopFiles();
  const ag = antigravityFiles();
  const fb = freebuffFiles();
  const cli = findClaudeCli();
  return [
    {
      id: 'claude-desktop', name: CLIENTS['claude-desktop'].name,
      detected: claudeDesktopDirs().some((d) => existsSync(d)),
      configured: cd.some(hasVaultfEntry),
      where: cd.join('; '),
      running: claudeDesktopPids().length > 0,
    },
    { id: 'claude-code', name: CLIENTS['claude-code'].name, detected: cli !== null, configured: false, where: cli ?? 'claude not found on PATH' },
    {
      id: 'antigravity', name: CLIENTS.antigravity.name,
      detected: existsSync(join(home(), '.gemini')) || Boolean(process.env['ANTIGRAVITY_CONFIG_FILES']),
      configured: ag.some(hasVaultfEntry),
      where: ag.join('; '),
    },
    {
      id: 'freebuff', name: CLIENTS.freebuff.name,
      detected: isFreebuffDetected(),
      configured: fb.some(hasVaultfEntry),
      where: fb.join('; '),
    },
    {
      id: 'custom', name: CLIENTS.custom.name,
      detected: true,
      configured: false,
      where: 'Any mcp.json file path',
    },
  ];
}

// ─── Claude Desktop restart (Windows) ────────────────────────────────────────
// Claude Desktop only reads its MCP config at start, and closing the window
// leaves it running in the tray. These find the desktop app's processes (not
// the Claude Code CLI, which is also claude.exe) and restart it.

const DESKTOP_PATH = String.raw`AnthropicClaude|\\WindowsApps\\Claude_|\\Programs\\Claude\\`;

function ps(script: string, timeoutMs = 15_000): { ok: boolean; out: string } {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', windowsHide: true, timeout: timeoutMs });
  return { ok: r.status === 0, out: String(r.stdout ?? '').trim() };
}

export function claudeDesktopPids(): number[] {
  if (process.platform !== 'win32') return [];
  const r = ps(`Get-Process -Name claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -match '${DESKTOP_PATH}' } | ForEach-Object { $_.Id }`);
  return r.out.split(/\s+/).map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

/** Quits every Claude Desktop process and starts it again. Windows only. */
export function restartClaudeDesktop(): { ok: boolean; message: string } {
  if (process.platform !== 'win32') return { ok: false, message: 'Restarting Claude Desktop from VaultF works on Windows only. Quit and reopen it yourself.' };
  const script = [
    `$p = Get-Process -Name claude -ErrorAction SilentlyContinue | Where-Object { $_.Path -match '${DESKTOP_PATH}' }`,
    '$exe = ($p | Select-Object -First 1).Path',
    'if ($p) { $p | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 2 }',
    "$app = Get-StartApps | Where-Object { $_.Name -eq 'Claude' } | Select-Object -First 1",
    'if ($app) { Start-Process explorer.exe "shell:AppsFolder\\$($app.AppID)"; "started:startmenu" }',
    'elseif ($exe -and $exe -notmatch "WindowsApps") { Start-Process $exe; "started:exe" }',
    'elseif (Test-Path "$env:LOCALAPPDATA\\AnthropicClaude\\claude.exe") { Start-Process "$env:LOCALAPPDATA\\AnthropicClaude\\claude.exe"; "started:squirrel" }',
    'else { "notfound" }',
  ].join('\n');
  const r = ps(script, 30_000);
  if (/^started/m.test(r.out)) return { ok: true, message: 'Claude Desktop was restarted. Start a new chat in it.' };
  return { ok: false, message: 'Claude Desktop was closed, but VaultF could not find it to start it again. Open it from the Start menu.' };
}
