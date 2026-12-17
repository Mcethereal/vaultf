#!/usr/bin/env node
/**
 * Adds VaultF to an agent's MCP config from a terminal. The easier way is the
 * UI: Agents > Connect an agent, which makes the key for you and never shows it.
 *
 *   node scripts/connect-agent.mjs claude-desktop   Claude Desktop (claude_desktop_config.json)
 *   node scripts/connect-agent.mjs antigravity      Google Antigravity (~/.gemini/config/mcp_config.json)
 *   node scripts/connect-agent.mjs claude-code      Claude Code CLI (claude mcp add-json, user scope)
 *   node scripts/connect-agent.mjs freebuff         Freebuff CLI (~/.agents/mcp.json)
 *   node scripts/connect-agent.mjs custom <path>    Any mcp.json file path
 *
 * Asks for an agent key (or reads VAULTF_AGENT_KEY), checks it against the
 * running VaultF server through the same stdio bridge the agent will use,
 * backs up the existing config, merges in a "vaultf" server entry and keeps
 * every other server. The logic lives in src/connect/clients.ts, shared with
 * the UI wizard.
 *
 * Test hooks: CLAUDE_CONFIG_DIRS (paths separated by ";") replaces the Claude
 * Desktop search; ANTIGRAVITY_CONFIG_FILES (";") replaces the Antigravity one;
 * FREEBUFF_CONFIG_FILES (";") replaces the Freebuff one.
 */

import { existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRIDGE = join(ROOT, 'dist', 'mcp', 'stdio.js');
const LIB = join(ROOT, 'dist', 'connect', 'clients.js');
const PORT = process.env.PORT || '4737';

function say(msg = '') { process.stdout.write(msg + '\n'); }
function fail(msg) { say(''); say('  [ERROR] ' + msg); process.exit(1); }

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

async function main() {
  const clientId = (process.argv[2] ?? 'claude-desktop').toLowerCase();
  const configPath = process.argv[3];

  if (!existsSync(BRIDGE) || !existsSync(LIB)) {
    say('  Building VaultF (dist/)...');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const r = spawnSync(npm, ['run', 'build:server'], { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
    if (r.status !== 0 || !existsSync(BRIDGE) || !existsSync(LIB)) fail('Build failed. Run "npm run build:server" in ' + ROOT + ' to see why.');
  }
  const lib = await import(pathToFileURL(LIB).href);
  if (!lib.isClientId(clientId)) fail(`Unknown agent "${clientId}". Use one of: ${Object.keys(lib.CLIENTS).join(', ')}`);
  if (clientId === 'custom' && !configPath) fail('Provide the path to the mcp.json file: node scripts/connect-agent.mjs custom <path-to-mcp.json>');
  const client = lib.CLIENTS[clientId];

  say('');
  say(`  VaultF: connect ${client.name}`);
  say('  ' + '-'.repeat(17 + client.name.length));
  say('');
  say(`  Easier: open http://127.0.0.1:${PORT} > Agents > Connect an agent. It makes the key,`);
  say('  writes this config and checks the connection, and you never handle the key.');
  say('');
  say(`  To do it here instead: in VaultF open Agents > New agent key, name it "${client.keyHint}",`);
  say('  tick its profiles, copy the key and paste it below (right-click pastes in this window).');
  say('');
  let key = process.env.VAULTF_AGENT_KEY ?? '';
  if (!key) key = await askHidden('  Agent key: ');
  key = key.replace(/^["']|["']$/g, '').trim();
  if (!/^[0-9a-f]{80}$/i.test(key)) fail('That does not look like a VaultF agent key (80 letters and digits, 0-9 and a-f). Copy it again from VaultF.');

  say('');
  say('  Checking the key with VaultF...');
  const check = await lib.checkKey(key);
  if (check.ok) {
    say(`  OK. The key works and can use: ${check.profiles.join(', ') || '(no profiles)'}`);
  } else if (/invalid agent key/i.test(check.message)) {
    fail('VaultF does not know this key. It may have been revoked, or copied incompletely. Make a new key and try again.');
  } else {
    say(`  Could not verify the key: ${check.message}`);
    say(`  Saving it anyway. Make sure VaultF is running (http://127.0.0.1:${PORT}) and unlocked.`);
  }

  let written;
  try { written = lib.writeClientConfig(clientId, key, configPath ? { configPath } : undefined); }
  catch (e) { fail(e instanceof Error ? e.message : String(e)); }

  say('');
  say('  Added VaultF to:');
  for (const f of written.files) say('    ' + f);
  say('');
  say('  Last step:');
  for (const s of lib.nextSteps(clientId)) say('  - ' + s);
  say(`  Keep VaultF running and unlocked (http://127.0.0.1:${PORT}) while the agent uses it.`);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
