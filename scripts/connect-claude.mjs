#!/usr/bin/env node
/**
 * Adds VaultF to Claude Desktop's MCP config (claude_desktop_config.json).
 *
 *   node scripts/connect-claude.mjs            asks for the agent key
 *   VAULTF_AGENT_KEY=... node scripts/connect-claude.mjs
 *
 * Finds every Claude Desktop config folder (the normal install and the
 * Microsoft Store install), backs up the existing file, merges in a "vaultf"
 * server entry and keeps every other server. Then it checks the key against
 * the running VaultF server through the same bridge Claude Desktop will use.
 *
 * Test hooks: CLAUDE_CONFIG_DIRS (paths separated by ";") replaces the search.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BRIDGE = join(ROOT, 'dist', 'mcp', 'stdio.js');
const CONFIG_NAME = 'claude_desktop_config.json';

function say(msg = '') { process.stdout.write(msg + '\n'); }
function fail(msg) { say(''); say('  [ERROR] ' + msg); process.exit(1); }

function configDirs() {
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
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'connect-claude', version: '1' } } });
  });
}

async function main() {
  say('');
  say('  VaultF: connect Claude Desktop');
  say('  ------------------------------');

  if (!existsSync(BRIDGE)) {
    say('  Building the MCP bridge (dist/mcp/stdio.js)...');
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const r = spawnSync(npm, ['run', 'build:server'], { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
    if (r.status !== 0 || !existsSync(BRIDGE)) fail('Build failed. Run "npm run build:server" in ' + ROOT + ' to see why.');
  }

  say('');
  say('  1. In VaultF, open Agents > New agent key.');
  say('  2. Tick "All profiles" (and write access if Claude should draft or send mail).');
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
  const written = [];
  for (const dir of configDirs()) {
    const file = join(dir, CONFIG_NAME);
    let config = {};
    if (existsSync(file)) {
      const raw = readFileSync(file, 'utf8').replace(/^﻿/, '');
      if (raw.trim()) {
        try { config = JSON.parse(raw); }
        catch { fail(`${file} is not valid JSON, so it was left untouched. Fix or delete it, then run this again.`); }
      }
      const backup = `${file}.bak-${Date.now()}`;
      copyFileSync(file, backup);
    } else {
      mkdirSync(dir, { recursive: true });
    }
    if (typeof config !== 'object' || config === null || Array.isArray(config)) config = {};
    if (typeof config.mcpServers !== 'object' || config.mcpServers === null) config.mcpServers = {};
    config.mcpServers.vaultf = entry;
    writeFileSync(file, JSON.stringify(config, null, 2) + '\n', 'utf8'); // no BOM
    written.push(file);
  }

  say('');
  say('  Added VaultF to:');
  for (const f of written) say('    ' + f);
  say('');
  say('  Last step: fully quit Claude Desktop (right-click its tray icon > Quit),');
  say('  open it again and start a new chat. Try: "List my VaultF mailboxes".');
  say('  Keep run.bat running and VaultF unlocked while Claude uses it.');
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
