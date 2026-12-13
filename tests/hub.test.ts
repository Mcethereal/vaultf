/**
 * Shared MCP hub: VaultF proxies the owner's other MCP servers. Real MCP
 * clients talk to VaultF in-process; upstreams are a real child process
 * (tests/fixtures/fake-mcp.ts) and a real Streamable HTTP server.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-hub-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import express from 'express';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { initVault, createAgentKey, agentAuth, unlockVault } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { createSecret } from '../src/server/secrets.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { getAuditLog } from '../src/server/audit.js';
import { getAuditLogPath } from '../src/server/paths.js';
import { buildMcpServer } from '../src/mcp/server.js';
import { mountMcpHttp } from '../src/mcp/http.js';
import routes from '../src/server/routes.js';
import { createServer, setAccess, updateServer, validateConfig, validateName } from '../src/hub/store.js';
import { stopAllUpstreams, upstreamStatus } from '../src/hub/manager.js';

const PASS = 'hub-test-pass';
const TOKEN = `fake-upstream-token-${randomBytes(8).toString('hex')}`;
const HTTP_TOKEN = `http-upstream-token-${randomBytes(8).toString('hex')}`;
const TSX = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const FIXTURE = join(process.cwd(), 'tests', 'fixtures', 'fake-mcp.ts');

type Result = { text: string; data: Record<string, unknown>; isError: boolean };

async function connect(name: string) {
  const { raw_key, id } = await createAgentKey(name, ['work'], false);
  let { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  const reauth = async () => { ({ scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1')); };
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (tool: string, args: Record<string, unknown> = {}): Promise<Result> => {
    const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as { content: Array<{ text?: string }>; isError?: boolean };
    const text = r.content.map((c) => c.text ?? '').join('\n');
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* not JSON */ }
    return { text, data, isError: r.isError === true };
  };
  const hub = (tool: string, args: Record<string, unknown> = {}) => call('vaultf_hub_call', { tool, arguments: args });
  return { id, raw_key, call, hub, reauth };
}

let alice: Awaited<ReturnType<typeof connect>>;
let bob: Awaited<ReturnType<typeof connect>>;
let fakeId = '';
let httpUpstream: Server;
let httpUrl = '';
let tokenSecretId = '';

beforeAll(async () => {
  await initVault(PASS);
  createProfile({ display: 'Work' });
  tokenSecretId = createSecret({ profile_id: 'work', category: 'credential', label: 'Fake upstream key', value: TOKEN, metadata: {} }).id;
  const httpSecret = createSecret({ profile_id: 'work', category: 'credential', label: 'HTTP upstream key', value: HTTP_TOKEN, metadata: { extras: [{ key: 'Region', value: 'eu' }] } }).id;
  alice = await connect('alice');
  bob = await connect('bob');

  fakeId = createServer({
    name: 'fake',
    config: {
      transport: 'stdio', command: process.execPath, args: [TSX, FIXTURE], description: 'Test upstream',
      env: [{ name: 'FAKE_TOKEN', secret_id: tokenSecretId }, { name: 'FAKE_REGION', value: 'us' }],
      disabled_tools: ['secret_admin'],
    },
  }).id;

  // A Streamable HTTP upstream that wants a bearer token from the vault
  const app = express();
  app.use(express.json());
  app.post('/mcp', async (req, res) => {
    if (req.headers.authorization !== `Bearer ${HTTP_TOKEN}` || req.headers['x-region'] !== 'eu') { res.status(401).json({ error: 'no' }); return; }
    const s = new McpServer({ name: 'remote', version: '1' });
    s.tool('ping', 'Ping.', { n: z.number() }, async ({ n }) => ({ content: [{ type: 'text', text: `pong ${n}` }] }));
    const t = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    res.on('close', () => { void t.close(); void s.close(); });
    await s.connect(t);
    await t.handleRequest(req, res, req.body);
  });
  await new Promise<void>((r) => { httpUpstream = app.listen(0, '127.0.0.1', () => r()); });
  const addr = httpUpstream.address();
  httpUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/mcp`;
  createServer({
    name: 'remote',
    config: {
      transport: 'http', url: httpUrl,
      headers: [{ name: 'Authorization', secret_id: httpSecret, prefix: 'Bearer ' }, { name: 'X-Region', secret_id: httpSecret, field: 'extra:Region' }],
    },
  });
}, 30_000);

afterAll(async () => {
  await stopAllUpstreams();
  await new Promise((r) => httpUpstream.close(r));
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('hub config validation', () => {
  it('rejects bad names and unsafe configs', () => {
    expect(() => validateName('Graph Ify')).toThrow();
    expect(() => validateName('a__b')).toThrow();
    expect(validateName('GitHub-Work')).toBe('github-work');
    expect(() => validateConfig({ transport: 'http', url: 'http://example.com/mcp' })).toThrow(/https/);
    expect(() => validateConfig({ transport: 'http', url: 'https://u:p@example.com/mcp' })).toThrow(/header/);
    expect(() => validateConfig({ transport: 'http', url: 'https://x.dev/mcp', headers: [{ name: 'Host', value: 'a' }] })).toThrow();
    expect(() => validateConfig({ transport: 'stdio', command: '' })).toThrow();
    expect(() => validateConfig({ transport: 'stdio', command: 'npx', env: [{ name: 'BAD NAME', value: '1' }] })).toThrow();
    expect(() => validateConfig({ transport: 'stdio', command: 'npx', env: [{ name: 'A', secret_id: 'nope' }] })).toThrow(/no longer exists/);
    expect(() => createServer({ name: 'fake', config: { transport: 'stdio', command: 'x' } })).toThrow(/already exists/);
  });
});

describe('MCP hub', () => {
  it('shows an agent nothing until the owner allows it, and refuses calls', async () => {
    const list = await alice.call('vaultf_hub_tools');
    expect(list.data['tools']).toEqual([]);
    const r = await alice.hub('fake__echo', { text: 'hi' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/no access/);
    expect(upstreamStatus(fakeId).state).toBe('stopped'); // never started for a refused call
    expect(getAuditLog({ action: 'hub_denied' }).entries.some((e) => e.caller === 'alice')).toBe(true);
  });

  it('lists only allowed tools, namespaced, and starts the upstream lazily', async () => {
    setAccess(fakeId, alice.id, ['*']);
    const list = await alice.call('vaultf_hub_tools');
    const names = (list.data['tools'] as Array<{ name: string; description: string; input_schema: unknown }>);
    expect(names.map((t) => t.name).sort()).toEqual(['fake__crash', 'fake__echo', 'fake__grow', 'fake__slow', 'fake__whoami']);
    expect(names.find((t) => t.name === 'fake__echo')!.description).toMatch(/^\[fake via VaultF hub\]/);
    expect(JSON.stringify(names.find((t) => t.name === 'fake__echo')!.input_schema)).toContain('text');
    expect(upstreamStatus(fakeId).state).toBe('ready');
    // bob has no access at all
    expect((await bob.call('vaultf_hub_tools')).data['tools']).toEqual([]);
  });

  it('calls upstream tools with vault secrets the agent never sees', async () => {
    const echo = await alice.hub('fake__echo', { text: 'hello' });
    expect(echo.isError).toBe(false);
    expect(echo.text).toBe('echo: hello');

    const who = await alice.hub('fake__whoami');
    expect(who.text).not.toContain(TOKEN);
    expect(who.text).toContain('[vaultf:redacted]');
    const data = JSON.parse(who.text) as { region: string; vault_dir: string | null };
    expect(data.region).toBe('us');
    expect(data.vault_dir).toBeNull(); // VaultF's own environment is not passed on

    // stderr log for the owner is masked too
    const log = upstreamStatus(fakeId).log.join('\n');
    expect(log).toContain('fake-mcp starting');
    expect(log).not.toContain(TOKEN);
  });

  it('keeps disabled tools and tools outside the allow-list out', async () => {
    const admin = await alice.hub('fake__secret_admin');
    expect(admin.isError).toBe(true);
    expect(admin.text).toMatch(/may not use/);
    setAccess(fakeId, bob.id, ['echo']);
    const list = await bob.call('vaultf_hub_tools');
    expect((list.data['tools'] as Array<{ name: string }>).map((t) => t.name)).toEqual(['fake__echo']);
    expect((await bob.hub('fake__whoami')).isError).toBe(true);
    expect((await bob.hub('fake__echo', { text: 'b' })).text).toBe('echo: b');
    expect((await bob.hub('nope__tool')).text).toMatch(/No hub server/);
  });

  it('audits every call without arguments or results', async () => {
    await alice.hub('fake__echo', { text: 'audit-marker-xyz' });
    const calls = getAuditLog({ action: 'hub_call', caller: 'alice' }).entries;
    expect(calls.some((e) => /fake__echo \(ok, \d+ ms\)/.test(e.item_label ?? ''))).toBe(true);
    const file = readFileSync(getAuditLogPath(), 'utf8');
    expect(file).not.toContain('audit-marker-xyz');
    expect(file).not.toContain(TOKEN);
  });

  it('restarts a crashed upstream on the next call', async () => {
    const pid1 = upstreamStatus(fakeId).pid;
    await alice.hub('fake__crash');
    for (let i = 0; i < 50 && upstreamStatus(fakeId).state === 'ready'; i++) await new Promise((r) => setTimeout(r, 100));
    expect(upstreamStatus(fakeId).state).toBe('error');
    const again = await alice.hub('fake__echo', { text: 'back' });
    expect(again.text).toBe('echo: back');
    expect(upstreamStatus(fakeId).pid).not.toBe(pid1);
    expect(upstreamStatus(fakeId).restarts).toBeGreaterThan(0);
  }, 30_000);

  it('times out slow tool calls', async () => {
    const s = updateServer(fakeId, { config: { ...(await import('../src/hub/store.js')).getServer(fakeId).config, timeout_ms: 1000 } });
    expect(s.config.timeout_ms).toBe(1000);
    const r = await alice.hub('fake__slow', { ms: 3000 });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/timed out|timeout/i);
  }, 20_000);

  it('picks up tools an upstream adds at runtime', async () => {
    await alice.hub('fake__grow');
    let names: string[] = [];
    for (let i = 0; i < 30; i++) {
      names = ((await alice.call('vaultf_hub_tools')).data['tools'] as Array<{ name: string }>).map((t) => t.name);
      if (names.includes('fake__late')) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(names).toContain('fake__late');
    expect((await alice.hub('fake__late')).text).toBe('late tool');
  });

  it('proxies Streamable HTTP upstreams with headers from the vault', async () => {
    const remote = (await import('../src/hub/store.js')).findServerByName('remote')!;
    setAccess(remote.id, alice.id, ['*']);
    const r = await alice.hub('remote__ping', { n: 7 });
    expect(r.text).toBe('pong 7');
  });

  it('stops every upstream when the vault locks', async () => {
    expect(upstreamStatus(fakeId).state).toBe('ready');
    const pid = upstreamStatus(fakeId).pid!;
    lockVault();
    for (let i = 0; i < 50 && upstreamStatus(fakeId).state !== 'stopped'; i++) await new Promise((r) => setTimeout(r, 100));
    expect(upstreamStatus(fakeId).state).toBe('stopped');
    await new Promise((r) => setTimeout(r, 300));
    expect(() => process.kill(pid, 0)).toThrow();
    await unlockVault(PASS, '127.0.0.1');
    await alice.reauth();
    await bob.reauth();
  });
});

describe('hub owner routes', () => {
  it('need the UI token and never show vault values', async () => {
    const ui = await unlockVault(PASS, '127.0.0.1');
    await alice.reauth();
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { (req as unknown as { callerIp: string }).callerIp = '127.0.0.1'; next(); });
    app.use(routes);
    const srv = await new Promise<Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const addr = srv.address();
    const base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/api/hub`;
    const H = { 'content-type': 'application/json', authorization: `Bearer ${ui}` };
    try {
      expect((await fetch(base, { headers: { authorization: `Bearer ${getSessionToken()}` } })).status).toBe(401);
      const res = await fetch(base, { headers: H });
      const body = await res.text();
      expect(body).not.toContain(TOKEN);
      expect(body).not.toContain(HTTP_TOKEN);
      const data = (JSON.parse(body) as { data: { servers: Array<{ name: string; config: { env: Array<{ secret_label?: string }> } }> } }).data;
      expect(data.servers.find((s) => s.name === 'fake')!.config.env[0]!.secret_label).toBe('Fake upstream key');

      const created = await (await fetch(base, { method: 'POST', headers: H, body: JSON.stringify({ name: 'tmp', config: { transport: 'stdio', command: process.execPath, args: [TSX, FIXTURE] } }) })).json() as { data: { id: string } };
      const started = await (await fetch(`${base}/${created.data.id}/restart`, { method: 'POST', headers: H })).json() as { data: { status: { state: string }; tools: Array<{ full_name: string }> } };
      expect(started.data.status.state).toBe('ready');
      expect(started.data.tools.map((t) => t.full_name)).toContain('tmp__echo');
      const granted = await (await fetch(`${base}/${created.data.id}/access`, { method: 'PUT', headers: H, body: JSON.stringify({ agent_id: alice.id, tools: ['echo'] }) })).json() as { data: { access: unknown[] } };
      expect(granted.data.access).toHaveLength(1);
      expect((await alice.hub('tmp__echo', { text: 'x' })).text).toBe('echo: x');
      expect((await fetch(`${base}/${created.data.id}`, { method: 'DELETE', headers: H })).status).toBe(200);
      expect((await alice.hub('tmp__echo', { text: 'x' })).isError).toBe(true);
      expect(getAuditLog({ action: 'hub_update' }).total).toBeGreaterThan(2);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  }, 30_000);
});

describe('stdio bridge shows hub tools as native tools', () => {
  it('lists <server>__<tool>, routes calls, and announces changes', async () => {
    const app = express();
    app.use(express.json());
    mountMcpHttp(app);
    const srv = await new Promise<Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const addr = srv.address();
    const url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/mcp`;
    const env = { ...process.env as Record<string, string>, VAULTF_URL: url, VAULTF_AGENT_KEY: bob.raw_key, VAULTF_HUB_POLL_MS: '300' };
    const client = new Client({ name: 'bridge', version: '1' });
    let changed = 0;
    try {
      await client.connect(new StdioClientTransport({ command: process.execPath, args: [TSX, join(process.cwd(), 'src', 'mcp', 'stdio.ts')], env }));
      const { ToolListChangedNotificationSchema } = await import('@modelcontextprotocol/sdk/types.js');
      client.setNotificationHandler(ToolListChangedNotificationSchema, () => { changed++; });
      const { tools } = await client.listTools();
      const echo = tools.find((t) => t.name === 'fake__echo');
      expect(echo).toBeDefined();
      expect(Object.keys(echo!.inputSchema.properties ?? {})).toEqual(['text']);
      expect(tools.find((t) => t.name === 'fake__whoami')).toBeUndefined();
      const r = await client.callTool({ name: 'fake__echo', arguments: { text: 'via bridge' } }) as { content: Array<{ text: string }> };
      expect(r.content[0]!.text).toBe('echo: via bridge');

      setAccess(fakeId, bob.id, ['echo', 'whoami']);
      for (let i = 0; i < 100 && changed === 0; i++) await new Promise((res) => setTimeout(res, 100));
      expect(changed).toBeGreaterThan(0);
      expect((await client.listTools()).tools.map((t) => t.name)).toContain('fake__whoami');
    } finally {
      await client.close();
      await new Promise((r) => srv.close(r));
    }
  }, 40_000);
});
