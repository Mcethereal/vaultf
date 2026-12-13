#!/usr/bin/env node
/**
 * Adds VaultF to an agent's MCP config.
 *
 *   node scripts/connect-agent.mjs claude-desktop   Claude Desktop (claude_desktop_config.json)
 *   node scripts/connect-agent.mjs antigravity      Google Antigravity (~/.gemini/config/mcp_config.json)
 *   node scripts/connect-agent.mjs claude-code      Claude Code CLI (claude mcp add-json, user scope)
 *
 * Asks for the agent key (or reads VAULTF_AGENT_KEY), checks it against the
 * running VaultF server through the same stdio bridge the agent will use,
 * backs up the existing config, merges in a "vaultf" server entry and keeps
 * every other server.
 *
 * Give each agent its own key (e.g. "claude-code", "antigravity"): the key's
 * name is how agents address each other on the agent board.
 *
 * Test hooks: CLAUDE_CONFIG_DIRS (paths separated by ";") replaces the Claude
 * Desktop search; ANTIGRAVITY_CONFIG_FILES (";") replaces the Antigravity one.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { homedir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRIDGE = join(ROOT, 'dist', 'mcp', 'stdio.js');
const CLAUDE_CONFIG_NAME = 'claude_desktop_config.json';

const CLIENTS = {
  'claude-desktop': { name: 'Claude Desktop', keyHint: 'claude-desktop' },
  antigravity: { name: 'Google Antigravity', keyHint: 'antigravity' },
  'claude-code': { name: 'Claude Code', keyHint: 'claude-code' },
};

function say(msg = '') { process.stdout.write(msg + '\n'); }
function fail(msg) { say(''); say('  [ERROR] ' + msg); process.exit(1); }

function claudeDesktopFiles() {
  return claudeDesktopDirs().map((d) => join(d, CLAUDE_CONFIG_NAME));
}

function claudeDesktopDirs() {
  if (process.env.CLAUDE_CONFIG_DIRS) return process.env.CLAUDE_CONFIG_DIRS.split(';').filter(Boolean);
  const dirs = [];
  const appData = process.env.APPDATA;
  const local = process.env.LOCALAPPDATA;
  if (process.platform === 'win32') {
    if (appData && existsSync(join(appData, 'Claude'))) dirs.push(join(appData, 'Claude'));
    if (local && existsSync(join(local, 'Packages'))) {
      for (const pkg of readdirSync(join(local, 'Packages'))) {
        if (!/^Claude_/i.test(pkg)) continue;
        const d = join(local, 'Packages', pkg, 'LocalCache', 'Roaming', 'Claude');
        if (existsSync(d)) dirs.push(d);
      }
    }
    if (!dirs.length && appData) dirs.push(join(appData, 'Claude'));
  } else if (process.platform === 'darwin') {
    dirs.push(join(process.env.HOME ?? '', 'Library', 'Application Support', 'Claude'));
  } else {
    dirs.push(join(process.env.HOME ?? '', '.config', 'Claude'));
  }
  return dirs;
}

/**
 * Antigravity reads ~/.gemini/config/mcp_config.json (the global config in
 * its MCP docs). Earlier builds read ~/.gemini/antigravity/mcp_config.json,
 * so that file is updated too when it already exists.
 */
function antigravityFiles() {
  if (process.env.ANTIGRAVITY_CONFIG_FILES) return process.env.ANTIGRAVITY_CONFIG_FILES.split(';').filter(Boolean);
  const home = process.env.USERPROFILE || process.env.HOME || homedir();
  const files = [join(home, '.gemini', 'config', 'mcp_config.json')];
  const legacy = join(home, '.gemini', 'antigravity', 'mcp_config.json');
  if (existsSync(legacy)) files.push(legacy);
  return files;
}

function askHidden(question) {
  return new Promise((resolveAnswer) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    if (!stdin.isTTY) {
      let buf = '';
      stdin.setEncoding('utf8');
      stdin.on('data', (d) => { buf += d; });
      stdin.on('end', () => resolveAnswer(buf.trim()));
      return;
    }
    let value = '';
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData);
          process.stdout.write('\n');
          resolveAnswer(value.trim());
          return;
        }
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\u0008' || c === '\u007f') { if (value) { value = value.slice(0, -1); process.stdout.write('\b \b'); } continue; }
        value += c;
        process.stdout.write('*');
      }
    };
    stdin.on('data', onData);
  });
}

/** Run the bridge like Claude Desktop does and call authenticate + list_profiles. */
function checkKey(key) {
  return new Promise((resolveCheck) => {
    const child = spawn(process.execPath, [BRIDGE], {
      env: { ...process.env, VAULTF_AGENT_KEY: key },
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    let out = '';
    const timer = setTimeout(() => { child.kill(); resolveCheck({ ok: false, msg: 'The bridge did not answer within 15 seconds.' }); }, 15000);
    const send = (m) => child.stdin.write(JSON.stringify(m) + '\n');
    child.stdout.on('data', (d) => {
      out += d;
      let nl;
      while ((nl = out.indexOf('\n')) >= 0) {
        const line = out.slice(0, nl); out = out.slice(nl + 1);
        let msg; try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id === 1) {
          send({ jsonrpc: '2.0', method: 'notifications/initialized' });
          send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'authenticate', arguments: {} } });
        } else if (msg.id === 2) {
          clearTimeout(timer); child.kill();
          const text = msg.result?.content?.[0]?.text ?? msg.error?.message ?? '';
          let parsed = null; try { parsed = JSON.parse(text); } catch { /* error text */ }
          if (parsed?.scoped_token) resolveCheck({ ok: true, profiles: parsed.profiles ?? [] });
          else resolveCheck({ ok: false, msg: text.replace(/^Error:\s*/, '') || 'Unknown error' });
        }
      }
    });
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'connect-agent', version: '1' } } });
  });
}

/** Merge mcpServers.vaultf into a JSON config file, keeping everything else. */
function mergeInto(file, entry) {
  let config = {};
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    if (raw.trim()) {
      try { config = JSON.parse(raw); }
      catch { fail(`${file} is not valid JSON, so it was left untouched. Fix or delete it, then run this again.`); }
    }
    copyFileSync(file, `${file}.bak-${Date.now()}`);
  } else {
    mkdirSync(dirname(file), { recursive: true });
  }
  if (typeof config !== 'object' || config === null || Array.isArray(config)) config = {};
  if (typeof config.mcpServers !== 'object' || config.mcpServers === null) config.mcpServers = {};
  config.mcpServers.vaultf = entry;
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n', 'utf8'); // no BOM
}

/** Find the claude CLI. Returns the path, or null. */
function findClaudeCli() {
  const r = process.platform === 'win32'
    ? spawnSync('where', ['claude'], { encoding: 'utf8' })
    : spawnSync('sh', ['-c', 'command -v claude'], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const lines = String(r.stdout).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Prefer the native .exe, then the npm .cmd shim
  return lines.find((l) => /\.exe$/i.test(l)) ?? lines.find((l) => /\.cmd$/i.test(l)) ?? lines[0] ?? null;
}

function addToClaudeCode(entry) {
  const cli = findClaudeCli();
  const json = JSON.stringify({ type: 'stdio', ...entry });
  const manual = `claude mcp add-json vaultf --scope user '${JSON.stringify({ type: 'stdio', ...entry, env: { VAULTF_AGENT_KEY: '<your key>' } })}'`;
  if (!cli) {
    say('  The claude command was not found on PATH. Run this yourself (with your key):');
    say('    ' + manual);
    return false;
  }
  // Remove an older entry first so the new key replaces it
  const run = (args, input) => (/\.cmd$/i.test(cli)
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `"${cli}" ${args.join(' ')}`], { input, encoding: 'utf8', windowsVerbatimArguments: true })
    : spawnSync(cli, args, { input, encoding: 'utf8' }));
  run(['mcp', 'remove', 'vaultf', '--scope', 'user']);
  // Pipe the JSON on stdin ("-") so the key never shows in a process list
  let r = run(['mcp', 'add-json', 'vaultf', '-', '--scope', 'user'], json);
  if (r.status !== 0 && !/\.cmd$/i.test(cli)) r = run(['mcp', 'add-json', 'vaultf', json, '--scope', 'user']);
  if (r.status !== 0) {
    say('  claude mcp add-json failed: ' + String(r.stderr || r.stdout).trim().split('\n')[0]);
    say('  Update Claude Code, or run this yourself (with your key):');
    say('    ' + manual);
    return false;
  }
  return true;
}

async function main() {
  const clientId = (process.argv[2] ?? 'claude-desktop').toLowerCase();
  const client = CLIENTS[clientId];
  if (!client) fail(`Unknown agent "${clientId}". Use one of: ${Object.keys(CLIENTS).join(', ')}`);

  say('');
  say(`  VaultF: connect ${client.name}`);
  say('  ' + '-'.repeat(17 + client.name.length));

  if (!existsSync(BRIDGE)) {
    say('  Building the MCP bridge (dist/mcp/stdio.js)...');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const r = spawnSync(npm, ['run', 'build:server'], { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
    if (r.status !== 0 || !existsSync(BRIDGE)) fail('Build failed. Run "npm run build:server" in ' + ROOT + ' to see why.');
  }

  say('');
  say(`  1. In VaultF, open Agents > New agent key. Name it "${client.keyHint}":`);
  say('     other agents use that name to send it tasks on the agent board.');
  say('  2. Tick the profiles it may use (and write access if it should draft or send mail).');
  say('  3. Copy the key, then paste it here (right-click pastes in this window).');
  say('');
  let key = process.env.VAULTF_AGENT_KEY ?? '';
  if (!key) key = await askHidden('  Agent key: ');
  key = key.replace(/^["']|["']$/g, '').trim();
  if (!/^[0-9a-f]{80}$/i.test(key)) fail('That does not look like a VaultF agent key (80 letters and digits, 0-9 and a-f). Copy it again from VaultF.');

  say('');
  say('  Checking the key with VaultF...');
  const check = await checkKey(key);
  if (check.ok) {
    say(`  OK. The key works and can use: ${check.profiles.join(', ') || '(no profiles)'}`);
  } else if (/invalid agent key/i.test(check.msg)) {
    fail('VaultF does not know this key. It may have been revoked, or copied incompletely. Make a new key and try again.');
  } else {
    say(`  Could not verify the key: ${check.msg}`);
    say('  Saving it anyway. Make sure run.bat is running and VaultF is unlocked.');
  }

  const entry = { command: process.execPath, args: [BRIDGE], env: { VAULTF_AGENT_KEY: key } };

  if (clientId === 'claude-code') {
    if (!addToClaudeCode(entry)) process.exit(1);
    say('');
    say('  Added VaultF to Claude Code (user scope, every project).');
    say('  Start a new Claude Code session and run /mcp to see it. Try: "Use vaultf_board_list to check my VaultF board".');
    say('  Keep run.bat running and VaultF unlocked while Claude Code uses it.');
    return;
  }

  // vaultf_board_wait holds a call open for up to 120 s; give Antigravity room for it
  const files = clientId === 'antigravity' ? antigravityFiles() : claudeDesktopFiles();
  const fileEntry = clientId === 'antigravity' ? { ...entry, timeoutSeconds: 180 } : entry;
  for (const f of files) mergeInto(f, fileEntry);

  say('');
  say('  Added VaultF to:');
  for (const f of files) say('    ' + f);
  say('');
  if (clientId === 'antigravity') {
    say('  Last step: in Antigravity open the MCP servers panel and restart "vaultf"');
    say('  (or restart Antigravity). It should list the vaultf tools.');
    say('  Try in the agent chat: "Use vaultf_board_list to check the VaultF board".');
  } else {
    say('  Last step: fully quit Claude Desktop (right-click its tray icon > Quit),');
    say('  open it again and start a new chat. Try: "List my VaultF mailboxes".');
  }
  say('  Keep run.bat running and VaultF unlocked while the agent uses it.');
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
