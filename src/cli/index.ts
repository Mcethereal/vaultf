#!/usr/bin/env node
/**
 * vaultf: command-line helper for a local VaultF install.
 *
 *   vaultf status              is the server up, is the vault unlocked
 *   vaultf doctor              check everything an agent needs, with fixes
 *   vaultf mcp-config          print a ready-to-paste MCP config for an agent
 *   vaultf providers           services VaultF recognises (logos, grouping)
 *
 * It never handles secret values or the passphrase: unlocking stays in the UI,
 * and agent keys stay in the agent's own config.
 */
import 'dotenv/config';
import { Command } from 'commander';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDataDir, getSaltPath, getSessionsDir } from '../server/paths.js';
import { PROVIDERS } from '../shared/providers.js';

const PORT = parseInt(process.env['PORT'] ?? '4737', 10);
const API = `http://127.0.0.1:${PORT}`;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BRIDGE = join(ROOT, 'dist', 'mcp', 'stdio.js');

// ─── Output helpers ───────────────────────────────────────────────────────────

const color = process.stdout.isTTY && !process.env['NO_COLOR'];
const paint = (code: string) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const c = {
  dim: paint('2'), bold: paint('1'), green: paint('32'), red: paint('31'),
  yellow: paint('33'), cyan: paint('36'), violet: paint('35'),
};
const OK = c.green('✔'), BAD = c.red('✖'), WARN = c.yellow('▲');

function banner() {
  console.log(`${c.violet('◆')} ${c.bold('VaultF')} ${c.dim('· local-first credential vault for AI agents')}`);
}

interface Status { locked: boolean; initialized: boolean; profiles_count: number; auto_lock_at: number | null }

async function fetchStatus(): Promise<Status | null> {
  try {
    const r = await fetch(`${API}/api/status`, { signal: AbortSignal.timeout(2500) });
    const body = (await r.json()) as { ok: boolean; data: Status };
    return body.ok ? body.data : null;
  } catch {
    return null;
  }
}

function claudeConfigPaths(): string[] {
  const out: string[] = [];
  const name = 'claude_desktop_config.json';
  if (process.platform === 'win32') {
    const appData = process.env['APPDATA'], local = process.env['LOCALAPPDATA'];
    if (appData) out.push(join(appData, 'Claude', name));
    if (local && existsSync(join(local, 'Packages'))) {
      for (const pkg of readdirSync(join(local, 'Packages'))) {
        if (/^Claude_/i.test(pkg)) out.push(join(local, 'Packages', pkg, 'LocalCache', 'Roaming', 'Claude', name));
      }
    }
  } else if (process.platform === 'darwin') {
    out.push(join(process.env['HOME'] ?? '', 'Library', 'Application Support', 'Claude', name));
  } else {
    out.push(join(process.env['HOME'] ?? '', '.config', 'Claude', name));
  }
  return out.filter(existsSync);
}

// ─── Commands ─────────────────────────────────────────────────────────────────

const program = new Command()
  .name('vaultf')
  .description('Command-line helper for a local VaultF vault')
  .version('0.1.0');

program
  .command('status')
  .description('Show whether the server is running and the vault is unlocked')
  .option('--json', 'machine-readable output')
  .action(async (opts: { json?: boolean }) => {
    const s = await fetchStatus();
    if (opts.json) { console.log(JSON.stringify({ running: !!s, ...s })); process.exitCode = s ? 0 : 1; return; }
    banner();
    if (!s) {
      console.log(`${BAD} Server not reachable on ${API}. Start it with ${c.cyan('run.bat')} / ${c.cyan('./run.sh')} / ${c.cyan('npm run dev')}.`);
      process.exitCode = 1;
      return;
    }
    console.log(`${OK} Server running on ${API}`);
    if (!s.initialized) console.log(`${WARN} Vault not set up yet: open ${c.cyan(`http://127.0.0.1:${PORT + 1}`)} and choose a passphrase.`);
    else if (s.locked) console.log(`${WARN} Vault ${c.bold('locked')}: agents get no access until you unlock it in the UI.`);
    else {
      const until = s.auto_lock_at ? ` (auto-locks ${new Date(s.auto_lock_at).toLocaleTimeString()})` : '';
      console.log(`${OK} Vault ${c.green('unlocked')}, ${s.profiles_count} profile${s.profiles_count === 1 ? '' : 's'}${c.dim(until)}`);
    }
  });

program
  .command('doctor')
  .description('Check everything an agent needs to reach the vault, and say how to fix what is missing')
  .action(async () => {
    banner();
    let problems = 0;
    const check = (good: boolean, okMsg: string, badMsg: string, warnOnly = false) => {
      if (good) console.log(`${OK} ${okMsg}`);
      else { console.log(`${warnOnly ? WARN : BAD} ${badMsg}`); if (!warnOnly) problems++; }
    };

    const major = parseInt(process.versions.node.split('.')[0] ?? '0', 10);
    check(major >= 22, `Node ${process.versions.node}`, `Node ${process.versions.node}: VaultF needs Node 22 or newer (https://nodejs.org).`);

    const dataDir = getDataDir();
    check(existsSync(getSaltPath()), `Vault data in ${c.dim(dataDir)}`, `No vault in ${dataDir} yet: start VaultF and set a passphrase in the UI.`);

    const s = await fetchStatus();
    check(!!s, `Server answering on ${API}`, `Server not reachable on ${API}: run ${c.cyan('run.bat')} (Windows) or ${c.cyan('./run.sh')}.`);
    if (s) check(!s.locked, 'Vault unlocked', 'Vault is locked: unlock it in the UI so agents can authenticate.', true);

    check(existsSync(BRIDGE), `MCP bridge built (${c.dim('dist/mcp/stdio.js')})`, `MCP bridge missing: run ${c.cyan('npm run build:server')}.`);

    const sess = getSessionsDir();
    const hasSession = existsSync(sess) && readdirSync(sess).length > 0;
    check(hasSession || !s || s.locked, 'Session handshake file present', `No session file in ${sess}: lock and unlock the vault once.`, true);

    const configs = claudeConfigPaths();
    const wired = configs.filter(p => {
      try { return !!(JSON.parse(readFileSync(p, 'utf8')) as { mcpServers?: Record<string, unknown> }).mcpServers?.['vaultf']; }
      catch { return false; }
    });
    check(wired.length > 0, `Claude Desktop config has a "vaultf" server`,
      configs.length
        ? `Claude Desktop found but VaultF is not in its config: run ${c.cyan('connect-claude.bat')} or ${c.cyan('node scripts/connect-agent.mjs claude-desktop')}.`
        : `Claude Desktop not found (fine if you use another agent: ${c.cyan('vaultf mcp-config')}).`,
      true);

    console.log('');
    console.log(problems ? `${BAD} ${problems} problem${problems === 1 ? '' : 's'} to fix.` : `${OK} ${c.green('All good.')} Agents can connect.`);
    process.exitCode = problems ? 1 : 0;
  });

program
  .command('mcp-config')
  .description('Print an MCP server entry for an agent (the key stays a placeholder)')
  .option('-c, --client <name>', 'claude | claude-code | antigravity | cursor | vscode | codex', 'claude')
  .option('--http', 'Streamable HTTP endpoint instead of the stdio bridge')
  .action((opts: { client: string; http?: boolean }) => {
    const env: Record<string, string> = { VAULTF_AGENT_KEY: '<paste-your-agent-key>' };
    if (process.env['VAULT_DATA_DIR']) env['VAULT_DATA_DIR'] = process.env['VAULT_DATA_DIR'];
    if (PORT !== 4737) env['PORT'] = String(PORT);
    const stdio = { command: 'node', args: [BRIDGE], env };
    const http = { url: `${API}/mcp` };
    const entry = opts.http ? http : stdio;

    const client = opts.client.toLowerCase();
    let out: string;
    if (client === 'codex') {
      out = opts.http
        ? `[mcp_servers.vaultf]\nurl = "${http.url}"`
        : `[mcp_servers.vaultf]\ncommand = "node"\nargs = [${JSON.stringify(BRIDGE)}]\n[mcp_servers.vaultf.env]\n${Object.entries(env).map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join('\n')}`;
    } else if (client === 'vscode') {
      out = JSON.stringify({ servers: { vaultf: opts.http ? { type: 'http', ...http } : { type: 'stdio', ...stdio } } }, null, 2);
    } else if (client === 'antigravity') {
      // vaultf_board_wait can hold a call for 120 s
      out = JSON.stringify({ mcpServers: { vaultf: opts.http ? { serverUrl: http.url, timeoutSeconds: 180 } : { ...stdio, timeoutSeconds: 180 } } }, null, 2);
    } else if (client === 'claude-code') {
      const json = JSON.stringify(opts.http ? { type: 'http', ...http } : { type: 'stdio', ...stdio });
      out = `claude mcp add-json vaultf --scope user '${json}'`;
    } else if (client === 'claude' || client === 'cursor') {
      out = JSON.stringify({ mcpServers: { vaultf: entry } }, null, 2);
    } else {
      console.error(`Unknown client "${opts.client}". Use claude, claude-code, antigravity, cursor, vscode or codex.`);
      process.exitCode = 2;
      return;
    }
    const where: Record<string, string> = {
      claude: 'claude_desktop_config.json (Windows: connect-claude.bat does this for you)',
      cursor: '~/.cursor/mcp.json or .cursor/mcp.json',
      vscode: '.vscode/mcp.json',
      codex: '~/.codex/config.toml',
      antigravity: '~/.gemini/config/mcp_config.json (Windows: connect-antigravity.bat does this for you)',
      'claude-code': 'Run in a terminal (Windows: connect-claude-code.bat does this for you)',
    };
    console.error(c.dim(`# ${where[client]}. Create the key in the UI: Agents, New agent key.`));
    if (opts.http) console.error(c.dim('# Over HTTP the agent passes agent_key and session_token to authenticate itself.'));
    if (!existsSync(BRIDGE) && !opts.http) console.error(c.yellow(`# Build the bridge first: npm run build:server`));
    console.log(out);
  });

program
  .command('providers')
  .description('List the services VaultF recognises for grouping and logos')
  .action(() => {
    for (const p of PROVIDERS) console.log(`${c.bold(p.id.padEnd(14))} ${p.name}${p.hosts?.length ? c.dim(`  ${p.hosts.join(', ')}`) : ''}`);
  });

await program.parseAsync(process.argv);
