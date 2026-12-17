/**
 * Live updates (SSE), approvals, desktop notifications, the Connect wizard
 * and the agent teamwork features (skills, handoff, artifacts).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-live-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';
const claudeDir = join(tmpDir, 'claude-config');
process.env['CLAUDE_CONFIG_DIRS'] = claudeDir;
const freebuffFile = join(tmpDir, 'agents', 'mcp.json');
process.env['FREEBUFF_CONFIG_FILES'] = freebuffFile;

import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, unlockVault, createAgentKey, agentAuth } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { mountMcpHttp } from '../src/mcp/http.js';
import { buildMcpServer } from '../src/mcp/server.js';
import routes from '../src/server/routes.js';
import { postItem } from '../src/board/store.js';
import { publish } from '../src/server/events.js';
import { setBridgeArgs } from '../src/connect/clients.js';
import { toastXml, toastScript, notifyApproval, setToastRunner, startDesktopNotifier } from '../src/server/notify.js';

const PASS = 'live-test-pass';
let server: Server;
let base = '';
let ui = '';

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ui}` },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json() as { ok: boolean; data?: Record<string, unknown>; error?: string };
  return { status: res.status, ...json, raw: JSON.stringify(json) };
}

/** Reads the SSE stream until `until` matches an event, or times out. */
async function readEvents(until: (events: Array<{ event: string; data: Record<string, unknown> }>) => boolean, action?: () => Promise<void>, ms = 5000) {
  const ctrl = new AbortController();
  const res = await fetch(`${base}/api/events`, { headers: { Authorization: `Bearer ${ui}` }, signal: ctrl.signal });
  expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
  const reader = res.body!.getReader();
  const events: Array<{ event: string; data: Record<string, unknown> }> = [];
  let buf = '';
  const timer = setTimeout(() => ctrl.abort(), ms);
  let acted = false;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += new TextDecoder().decode(value);
      let i: number;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = /^event: (.*)$/m.exec(chunk)?.[1];
        const data = /^data: (.*)$/m.exec(chunk)?.[1];
        if (ev && data) events.push({ event: ev, data: JSON.parse(data) as Record<string, unknown> });
      }
      if (!acted && events.some((e) => e.event === 'hello')) { acted = true; if (action) await action(); }
      if (until(events)) break;
    }
  } catch { /* aborted */ }
  clearTimeout(timer);
  ctrl.abort();
  return events;
}

async function mcpAs(name: string, skills: string[] = []) {
  const { raw_key, id } = await createAgentKey(name, ['work'], true);
  const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  const srv = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '0' });
  await Promise.all([srv.connect(a), client.connect(b)]);
  const call = async (tool: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as { content: Array<{ text?: string }>; isError?: boolean };
    const text = r.content.map((c) => c.text ?? '').join('');
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* error */ }
    return { text, data, isError: r.isError === true };
  };
  if (skills.length) await call('vaultf_board_profile', { skills });
  return { id, name, raw_key, call };
}

beforeAll(async () => {
  await initVault(PASS);
  createProfile({ display: 'Work' });
  ui = await unlockVault(PASS, '127.0.0.1');
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { (req as unknown as { callerIp: string }).callerIp = '127.0.0.1'; next(); });
  app.use(routes);
  mountMcpHttp(app);
  await new Promise<void>((r) => { server = app.listen(0, '127.0.0.1', () => r()); });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  process.env['VAULTF_URL'] = `${base}/mcp`;
  setBridgeArgs([join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs'), join(process.cwd(), 'src', 'mcp', 'stdio.ts')]);
}, 30_000);

afterAll(async () => {
  setBridgeArgs(null);
  setToastRunner(null);
  delete process.env['VAULTF_URL'];
  await new Promise((r) => server.close(r));
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('live updates', () => {
  it('refuses the event stream without the owner token', async () => {
    const res = await fetch(`${base}/api/events`);
    expect(res.status).toBe(401);
  });

  it('streams board changes and new approvals', async () => {
    const agent = await mcpAs('streamer');
    const events = await readEvents(
      (ev) => ev.some((e) => e.event === 'approval') && ev.some((e) => e.event === 'board'),
      async () => { await agent.call('vaultf_board_post', { kind: 'task', to: 'owner', title: 'Pick a logo', body: 'A or B?' }); },
    );
    expect(events[0]!.event).toBe('hello');
    const approval = events.find((e) => e.event === 'approval')!;
    expect(approval.data).toMatchObject({ kind: 'board_task', agent: 'streamer', title: 'Pick a logo' });
    expect(events.some((e) => e.event === 'audit' && e.data['action'] === 'board_post')).toBe(true);
  }, 20_000);

  it('lists pending approvals in one place', async () => {
    const r = await api('GET', '/api/approvals');
    const items = (r.data!['items'] as Array<{ kind: string; title: string }>);
    expect(items.some((i) => i.kind === 'board_task' && i.title === 'Pick a logo')).toBe(true);
  });

  it('ends the stream when the vault locks', async () => {
    const events = await readEvents((ev) => ev.some((e) => e.event === 'lock'), async () => { lockVault(); });
    expect(events.some((e) => e.event === 'lock')).toBe(true);
    ui = await unlockVault(PASS, '127.0.0.1');
  }, 20_000);
});

describe('desktop notifications', () => {
  it('builds an escaped toast that opens the UI', () => {
    const xml = toastXml({ type: 'approval', kind: 'api_grant', id: 'g1', agent: 'Evil <agent>', title: 'Key "A" & B', detail: '' }, 'http://127.0.0.1:4737/#agents');
    expect(xml).toContain('launch="http://127.0.0.1:4737/#agents"');
    expect(xml).toContain('Evil &lt;agent&gt;');
    expect(xml).toContain('&quot;Key &quot;A&quot; &amp; B&quot;');
    expect(xml).not.toContain('<agent>');
    // Single quotes are doubled for the PowerShell literal
    expect(toastScript("<text>it's</text>")).toContain("LoadXml('<text>it''s</text>')");
  });

  it('shows each approval once, from published events', () => {
    const shown: string[] = [];
    setToastRunner((s) => shown.push(s));
    const stop = startDesktopNotifier(true);
    publish({ type: 'approval', kind: 'mail_draft', id: 'd1', agent: 'claude', title: 'Hello', detail: 'wants to send from a@x.org to b@y.org' });
    publish({ type: 'approval', kind: 'mail_draft', id: 'd1', agent: 'claude', title: 'Hello', detail: 'again' });
    publish({ type: 'board', rev: 1 });
    stop();
    expect(shown).toHaveLength(1);
    expect(shown[0]).toContain('approve an email');
    expect(notifyApproval({ type: 'approval', kind: 'mail_draft', id: 'd1', agent: 'x', title: 'y', detail: 'z' })).toBe(false);
  });
});

describe('connect wizard', () => {
  it('writes the config, keeps other servers, never returns the key, and checks it for real', async () => {
    mkdirSync(claudeDir, { recursive: true });
    writeFileSync(join(claudeDir, 'claude_desktop_config.json'), JSON.stringify({ mcpServers: { other: { command: 'x' } }, theme: 'dark' }));
    const r = await api('POST', '/api/connect', { client: 'claude-desktop', name: 'Claude D', profiles: ['work'], can_write: false });
    expect(r.ok).toBe(true);
    const cfg = JSON.parse(readFileSync(join(claudeDir, 'claude_desktop_config.json'), 'utf8')) as {
      theme: string; mcpServers: Record<string, { env: { VAULTF_AGENT_KEY: string } }>;
    };
    expect(cfg.theme).toBe('dark');
    expect(cfg.mcpServers['other']).toBeTruthy();
    const key = cfg.mcpServers['vaultf']!.env.VAULTF_AGENT_KEY;
    expect(key).toMatch(/^[0-9a-f]{80}$/);
    expect(r.raw).not.toContain(key);
    expect(r.data!['check']).toMatchObject({ ok: true, profiles: ['work'], you: 'Claude D' });
    expect((r.data!['backups'] as string[]).length).toBe(1);
    const audit = await api('GET', '/api/audit?limit=20');
    expect(JSON.stringify(audit.data)).toContain('agent:Claude D connected to Claude Desktop');
    expect(JSON.stringify(audit.data)).not.toContain(key);
  }, 30_000);

  it('gives an existing agent a new key and ends the old one', async () => {
    const agents = await api('GET', '/api/agents');
    const id = (agents.data as unknown as Array<{ id: string; name: string }>).find((a) => a.name === 'Claude D')!.id;
    const before = JSON.parse(readFileSync(join(claudeDir, 'claude_desktop_config.json'), 'utf8')) as { mcpServers: { vaultf: { env: { VAULTF_AGENT_KEY: string } } } };
    const oldKey = before.mcpServers.vaultf.env.VAULTF_AGENT_KEY;
    const { scoped_token: oldToken } = await agentAuth(oldKey, getSessionToken(), '127.0.0.1');
    await new Promise((r) => setTimeout(r, 1100)); // tokens carry whole seconds
    const r = await api('POST', '/api/connect', { client: 'claude-desktop', agent_id: id, profiles: ['*'], can_write: true });
    expect(r.ok).toBe(true);
    expect((r.data!['agent'] as { name: string }).name).toBe('Claude D');
    await expect(agentAuth(oldKey, getSessionToken(), '127.0.0.1')).rejects.toThrow(/invalid agent key/i);
    const { verifyAgentToken } = await import('../src/server/auth.js');
    await expect(verifyAgentToken(oldToken)).rejects.toThrow(/replaced/);
  }, 30_000);

  it('refuses a broken config file and does not leave a key behind', async () => {
    writeFileSync(join(claudeDir, 'claude_desktop_config.json'), '{ not json');
    const r = await api('POST', '/api/connect', { client: 'claude-desktop', name: 'broken-one', profiles: ['work'] });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/not valid JSON/);
    const agents = await api('GET', '/api/agents');
    expect(JSON.stringify(agents.data)).not.toContain('broken-one');
    // Name is free to use again
    writeFileSync(join(claudeDir, 'claude_desktop_config.json'), '{}');
    expect((await api('POST', '/api/connect', { client: 'claude-desktop', name: 'broken-one', profiles: ['work'] })).ok).toBe(true);
  }, 30_000);

  it('rejects unknown clients and profiles', async () => {
    expect((await api('POST', '/api/connect', { client: 'notepad', name: 'x', profiles: ['work'] })).error).toMatch(/client must be/);
    expect((await api('POST', '/api/connect', { client: 'antigravity', name: 'x', profiles: ['nope'] })).error).toMatch(/Unknown profile/);
  });

  it('connects Freebuff by writing ~/.agents/mcp.json (via FREEBUFF_CONFIG_FILES), keeps other servers, never leaks the key, and passes live check', async () => {
    mkdirSync(join(tmpDir, 'agents'), { recursive: true });
    writeFileSync(freebuffFile, JSON.stringify({ mcpServers: { obscura: { command: 'obscura', args: ['mcp'] } } }));
    const r = await api('POST', '/api/connect', { client: 'freebuff', name: 'Freebuff', profiles: ['work'], can_write: false });
    expect(r.ok).toBe(true);
    const cfg = JSON.parse(readFileSync(freebuffFile, 'utf8')) as {
      mcpServers: Record<string, { command: string; args: string[]; env: { VAULTF_AGENT_KEY: string }; timeoutSeconds?: number }>;
    };
    expect(cfg.mcpServers['obscura']).toEqual({ command: 'obscura', args: ['mcp'] });
    expect(cfg.mcpServers['vaultf']!.timeoutSeconds).toBeUndefined();
    const key = cfg.mcpServers['vaultf']!.env.VAULTF_AGENT_KEY;
    expect(key).toMatch(/^[0-9a-f]{80}$/);
    expect(r.raw).not.toContain(key);
    expect(r.data!['check']).toMatchObject({ ok: true, profiles: ['work'], you: 'Freebuff' });
  }, 30_000);

  it('connects a custom MCP app by writing the given mcp.json path and passes live check', async () => {
    const customFile = join(tmpDir, 'cursor', 'mcp.json');
    const r = await api('POST', '/api/connect', { client: 'custom', name: 'Cursor', config_path: customFile, profiles: ['work'], can_write: false });
    expect(r.ok).toBe(true);
    const cfg = JSON.parse(readFileSync(customFile, 'utf8')) as {
      mcpServers: Record<string, { env: { VAULTF_AGENT_KEY: string } }>;
    };
    const key = cfg.mcpServers['vaultf']!.env.VAULTF_AGENT_KEY;
    expect(key).toMatch(/^[0-9a-f]{80}$/);
    expect(r.raw).not.toContain(key);
    expect(r.data!['files']).toEqual([customFile]);
    expect(r.data!['check']).toMatchObject({ ok: true, profiles: ['work'], you: 'Cursor' });
  }, 30_000);

  it('rejects custom client without a valid .json config_path without leaving an agent key behind', async () => {
    const rMissing = await api('POST', '/api/connect', { client: 'custom', name: 'custom-missing', profiles: ['work'] });
    expect(rMissing.ok).toBe(false);
    expect(rMissing.error).toMatch(/mcp\.json/);
    const rInvalid = await api('POST', '/api/connect', { client: 'custom', name: 'custom-invalid', config_path: 'not-a-json-file.txt', profiles: ['work'] });
    expect(rInvalid.ok).toBe(false);
    expect(rInvalid.error).toMatch(/\.json/);
    const agents = await api('GET', '/api/agents');
    expect(JSON.stringify(agents.data)).not.toContain('custom-missing');
    expect(JSON.stringify(agents.data)).not.toContain('custom-invalid');
  });

  it('lists freebuff and custom in GET /api/connect/clients', async () => {
    const r = await api('GET', '/api/connect/clients');
    expect(r.ok).toBe(true);
    const clients = r.data!['clients'] as Array<{ id: string; detected: boolean; configured: boolean }>;
    expect(clients.find((c) => c.id === 'freebuff')).toMatchObject({ id: 'freebuff', detected: true, configured: true });
    expect(clients.find((c) => c.id === 'custom')).toMatchObject({ id: 'custom', detected: true, configured: false });
  });
});

describe('agents working together', () => {
  it('routes a task by skill, hands it off with notes, and shares an artifact', async () => {
    const lead = await mcpAs('lead');
    const painter = await mcpAs('painter', ['images']);
    const writer = await mcpAs('writer', ['copy']);

    const agents = await lead.call('vaultf_board_agents');
    expect(agents.data['how_to']).toMatch(/skill:<name>/);
    const listed = agents.data['agents'] as Array<{ name: string; skills: string[]; online: boolean }>;
    expect(listed.find((a) => a.name === 'painter')).toMatchObject({ skills: ['images'], online: true });

    const task = await lead.call('vaultf_board_post', { kind: 'task', to: 'skill:Images', title: 'Hero image', body: 'Make a hero image' });
    expect(task.data['to']).toBe('skill:images');
    // The writer has no "images" skill: cannot see or claim it
    expect(((await writer.call('vaultf_board_list')).data['items'] as unknown[]).length).toBe(0);
    expect((await writer.call('vaultf_board_claim', { id: task.data['id'] })).isError).toBe(true);
    const inbox = (await painter.call('vaultf_board_list')).data['items'] as Array<{ id: string }>;
    expect(inbox.map((i) => i.id)).toContain(task.data['id']);
    expect((await painter.call('vaultf_board_claim', { id: task.data['id'] })).isError).toBe(false);

    const art = await painter.call('vaultf_board_post', { kind: 'artifact', reply_to: task.data['id'], title: 'hero-draft.png', body: 'C:/out/hero-draft.png' });
    expect(art.data).toMatchObject({ kind: 'artifact', status: 'posted', to: 'lead' });

    // Handoff needs notes and a target
    expect((await painter.call('vaultf_board_update', { id: task.data['id'], action: 'handoff', to: 'writer' })).text).toMatch(/handoff notes/i);
    const ho = await painter.call('vaultf_board_update', { id: task.data['id'], action: 'handoff', to: 'writer', result: 'Image done, needs alt text and caption' });
    expect(ho.isError).toBe(false);
    expect((ho.data['task'] as { status: string; to: string })).toMatchObject({ status: 'open', to: 'writer' });

    // The writer now sees it, with the whole history in the thread
    const read = await writer.call('vaultf_board_read', { id: task.data['id'] });
    const thread = read.data['thread'] as Array<{ kind: string; title: string; body: string }>;
    expect(thread.some((t) => t.kind === 'artifact' && t.title === 'hero-draft.png')).toBe(true);
    expect(thread.some((t) => t.title.startsWith('Handoff:') && t.body.includes('alt text'))).toBe(true);
    expect((await writer.call('vaultf_board_claim', { id: task.data['id'] })).isError).toBe(false);
    expect((await writer.call('vaultf_board_update', { id: task.data['id'], action: 'done', result: 'Caption added' })).data['status']).toBe('done');
  }, 30_000);

  it('lets the owner set skills, cleaned', async () => {
    const agents = await api('GET', '/api/agents');
    const id = (agents.data as unknown as Array<{ id: string; name: string }>).find((a) => a.name === 'writer')!.id;
    const r = await api('PUT', `/api/agents/${id}`, { skills: ['Copy Writing', 'copy writing', '!!', 'seo'], about: 'Writes\nthings' });
    expect(r.data).toMatchObject({ skills: ['copy-writing', 'seo'], about: 'Writes things' });
  });

  it('rejects malformed skill addresses', async () => {
    const a = postItem.length; // keep import used
    expect(a).toBeGreaterThan(0);
    const lead = await mcpAs('lead2');
    expect((await lead.call('vaultf_board_post', { kind: 'task', to: 'skill:', title: 'x' })).text).toMatch(/valid skill/);
  });
});
