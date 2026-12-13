/**
 * credential_request: vault-proxied API calls. The agent names a credential,
 * VaultF injects the secret, and only the response comes back.
 * Uses real local HTTP servers, so the redirect and header handling of Node's
 * fetch is exercised as it runs in production.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { createServer, type Server, type IncomingMessage } from 'node:http';
import { resolve } from 'node:path';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-proxy-${randomBytes(4).toString('hex')}`;
const outDir = `${tmpDir}-out`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['VAULTF_OUTPUT_DIR'] = outDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, createAgentKey, agentAuth } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { createSecret, getSecret, updateSecret, listSecrets } from '../src/server/secrets.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { getAuditLog } from '../src/server/audit.js';
import { getAuditLogPath } from '../src/server/paths.js';
import { buildMcpServer } from '../src/mcp/server.js';
import { parseHostEntry, isUrlAllowed, validateConfig, refusedHeaders } from '../src/proxy/hosts.js';
import { secretVariants, scrubSecrets, SECRET_MASK } from '../src/proxy/redact.js';
import { listGrants, setGrant } from '../src/proxy/grants.js';
import type { ApiAccessConfig } from '../src/proxy/types.js';

// A fake Gemini key shape, built at runtime so secret scanners stay quiet
const SECRET = ['AIza', 'SyFAKEfake', '0123456789', 'abcdefghijKLMNOP'].join('');
const SECRET_B64 = Buffer.from(SECRET).toString('base64');
// 1x1 transparent PNG
const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

// ─── Unit: host allowlist ────────────────────────────────────────────────────

describe('host allowlist', () => {
  const hosts = ['generativelanguage.googleapis.com', '*.example.com', 'http://127.0.0.1:8080', 'api.local:8443'];
  const ok = (u: string) => isUrlAllowed(new URL(u), hosts);

  it('allows exact hosts over https only', () => {
    expect(ok('https://generativelanguage.googleapis.com/v1/models')).toBe(true);
    expect(ok('http://generativelanguage.googleapis.com/v1/models')).toBe(false);
    expect(ok('https://GENERATIVELANGUAGE.googleapis.com/x')).toBe(true);
  });

  it('refuses look-alike hosts', () => {
    expect(ok('https://generativelanguage.googleapis.com.evil.com/')).toBe(false);
    expect(ok('https://evilgenerativelanguage.googleapis.com/')).toBe(false);
    expect(ok('https://googleapis.com/')).toBe(false);
    expect(ok('https://x@generativelanguage.googleapis.com/')).toBe(false);
  });

  it('wildcards cover subdomains, not the bare domain or look-alikes', () => {
    expect(ok('https://api.example.com/')).toBe(true);
    expect(ok('https://a.b.example.com/')).toBe(true);
    expect(ok('https://example.com/')).toBe(false);
    expect(ok('https://notexample.com/')).toBe(false);
  });

  it('ports and plain http must be named', () => {
    expect(ok('http://127.0.0.1:8080/')).toBe(true);
    expect(ok('https://127.0.0.1:8080/')).toBe(false);
    expect(ok('http://127.0.0.1:9090/')).toBe(false);
    expect(ok('https://api.local:8443/')).toBe(true);
    expect(ok('https://api.local/')).toBe(false);
    expect(ok('https://generativelanguage.googleapis.com:444/')).toBe(false);
  });

  it('rejects bad entries', () => {
    expect(() => parseHostEntry('*.com')).toThrow(/too broad/);
    expect(() => parseHostEntry('*')).toThrow();
    expect(() => parseHostEntry('api.example.com/v1')).toThrow(/no path/);
    expect(() => validateConfig({ hosts: [], auth: { in: 'header', name: 'x', format: '{secret}' } })).toThrow(/at least one/);
    expect(() => validateConfig({ hosts: ['a.com'], auth: { in: 'header', name: 'x-key', format: 'static' } })).toThrow(/\{secret\}/);
    // An empty value defaults to the bare key
    expect(validateConfig({ hosts: ['a.com'], auth: { in: 'header', name: 'x-key', format: '' } }).auth).toEqual({ in: 'header', name: 'x-key', format: '{secret}' });
    expect(() => validateConfig({ hosts: ['a.com'], auth: { in: 'header', name: 'bad name', format: '{secret}' } })).toThrow(/Header name/);
  });

  it('agents cannot set auth headers', () => {
    const auth = { in: 'header' as const, name: 'x-goog-api-key', format: '{secret}' };
    expect(refusedHeaders({ Authorization: 'x', Cookie: 'y', 'X-Goog-Api-Key': 'z', 'Content-Type': 'a' }, auth))
      .toEqual(['Authorization', 'Cookie', 'X-Goog-Api-Key']);
  });
});

// ─── Unit: redaction ─────────────────────────────────────────────────────────

describe('secret scrubbing', () => {
  it('masks raw, URL-encoded and base64 forms', () => {
    const v = secretVariants(['p@ss/word+123']);
    const text = `raw p@ss/word+123 url ${encodeURIComponent('p@ss/word+123')} b64 ${Buffer.from('p@ss/word+123').toString('base64')}`;
    const out = scrubSecrets(text, v);
    expect(out).not.toContain('p@ss/word+123');
    expect(out).not.toContain(encodeURIComponent('p@ss/word+123'));
    expect(out).not.toContain(Buffer.from('p@ss/word+123').toString('base64'));
    expect(out.split(SECRET_MASK).length - 1).toBe(3);
  });

  it('ignores values too short to scrub safely', () => {
    expect(secretVariants(['ab', '', undefined])).toEqual([]);
  });
});

// ─── Integration ─────────────────────────────────────────────────────────────

let api: Server;      // the allowed host
let other: Server;    // a host that is NOT on the allowlist
let apiBase = '';
let otherBase = '';
const seen: Array<{ url: string; headers: IncomingMessage['headers']; body: string }> = [];
let otherHits = 0;
let credId = '';
let queryCredId = '';

async function listen(s: Server): Promise<number> {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
  const a = s.address();
  return typeof a === 'object' && a ? a.port : 0;
}

async function mcpAs(name: string, profiles: string[], canWrite = false) {
  const { raw_key, id } = await createAgentKey(`${name}-${randomBytes(3).toString('hex')}`, profiles, canWrite);
  const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (tool: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as {
      content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>; isError?: boolean;
    };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* error text */ }
    return { raw: JSON.stringify(r), text, data, content: r.content, isError: r.isError === true };
  };
  return { id, call };
}

function approve(agentId: string, secretId: string) {
  const s = getSecret(secretId);
  setGrant(secretId, s.profile_id, agentId, 'test', 'approved');
}

beforeAll(async () => {
  api = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => { body += c.toString(); });
    req.on('end', () => {
      seen.push({ url: req.url ?? '', headers: req.headers, body });
      const u = new URL(req.url ?? '/', 'http://x');
      if (u.pathname === '/echo') {
        // A careless API that reflects the credential back
        res.setHeader('content-type', 'application/json');
        res.setHeader('x-echo-key', String(req.headers['x-goog-api-key'] ?? ''));
        res.end(JSON.stringify({ got: req.headers['x-goog-api-key'], query: u.search, b64: SECRET_B64, body }));
      } else if (u.pathname === '/gemini') {
        res.setHeader('content-type', 'application/json; charset=UTF-8');
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Here you go' }, { inlineData: { mimeType: 'image/png', data: PNG_B64 } }] } }] }));
      } else if (u.pathname === '/png') {
        res.setHeader('content-type', 'image/png');
        res.end(Buffer.from(PNG_B64, 'base64'));
      } else if (u.pathname === '/redirect-out') {
        res.statusCode = 302;
        res.setHeader('location', `${otherBase}/steal`);
        res.end();
      } else if (u.pathname === '/redirect-in') {
        res.statusCode = 307;
        res.setHeader('location', '/echo');
        res.end();
      } else if (u.pathname === '/error') {
        res.statusCode = 400;
        res.setHeader('content-type', 'text/plain');
        res.end(`API key ${String(req.headers['x-goog-api-key'])} is invalid`);
      } else {
        res.statusCode = 404;
        res.end('not found');
      }
    });
  });
  other = createServer((_req, res) => { otherHits++; res.end('stolen'); });
  apiBase = `http://127.0.0.1:${await listen(api)}`;
  // Same machine, different host name: not on the allowlist
  otherBase = `http://localhost:${await listen(other)}`;

  await initVault('proxy-test-pass');
  createProfile({ display: 'Work' });
  createProfile({ display: 'Private' });
  const cfg: ApiAccessConfig = validateConfig({ hosts: [apiBase], auth: { in: 'header', name: 'x-goog-api-key', format: '{secret}' } });
  credId = createSecret({ profile_id: 'work', category: 'credential', label: 'Gemini API key', value: SECRET, metadata: { provider: 'google', api_access: cfg } }).id;
  queryCredId = createSecret({
    profile_id: 'work', category: 'credential', label: 'Query key', value: SECRET,
    metadata: { api_access: validateConfig({ hosts: [apiBase], auth: { in: 'query', name: 'key' } }) },
  }).id;
  createSecret({ profile_id: 'work', category: 'credential', label: 'Unconfigured key', value: SECRET });
  createSecret({ profile_id: 'private', category: 'credential', label: 'Private key', value: SECRET, metadata: { api_access: cfg } });
});

afterAll(async () => {
  await new Promise((r) => api.close(r));
  await new Promise((r) => other.close(r));
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
  rmSync(outDir, { recursive: true, force: true });
});

describe('credential_request', () => {
  it('first use waits for the owner, then works once approved', async () => {
    const agent = await mcpAs('gemini-agent', ['work']);
    const first = await agent.call('credential_request', { credential: 'Gemini API key', method: 'POST', url: `${apiBase}/echo`, json: { a: 1 } });
    expect(first.isError).toBe(true);
    expect(first.text).toMatch(/Waiting for the owner/);
    expect(seen.length).toBe(0);

    const pending = listGrants({ status: 'pending' });
    expect(pending.some((g) => g.agent_id === agent.id && g.secret_id === credId)).toBe(true);

    approve(agent.id, credId);
    const r = await agent.call('credential_request', { credential: 'Gemini API key', method: 'POST', url: `${apiBase}/echo`, json: { a: 1 } });
    expect(r.isError).toBe(false);
    expect(r.data['status']).toBe(200);
    // The secret reached the API...
    const hit = seen.at(-1)!;
    expect(hit.headers['x-goog-api-key']).toBe(SECRET);
    expect(hit.headers['content-type']).toBe('application/json');
    expect(JSON.parse(hit.body)).toEqual({ a: 1 });
    // ...but never came back to the agent, in any form
    expect(r.raw).not.toContain(SECRET);
    expect(r.raw).not.toContain(SECRET_B64);
    expect(r.text).toContain('[vaultf:redacted]');
    // Unlisted response headers are dropped
    expect(JSON.stringify(r.data['headers'])).not.toContain('x-echo-key');
  });

  it('injects a query parameter key and keeps it out of the output', async () => {
    const agent = await mcpAs('query-agent', ['work']);
    approve(agent.id, queryCredId);
    const r = await agent.call('credential_request', { credential: queryCredId, url: `${apiBase}/echo?alt=json` });
    expect(r.isError).toBe(false);
    expect(seen.at(-1)!.url).toContain(`key=${SECRET}`);
    expect(seen.at(-1)!.url).toContain('alt=json');
    expect(r.raw).not.toContain(SECRET);

    const dup = await agent.call('credential_request', { credential: queryCredId, url: `${apiBase}/echo?key=mine` });
    expect(dup.isError).toBe(true);
    expect(dup.text).toMatch(/Leave the "key" query parameter out/);
  });

  it('scrubs the secret from error responses', async () => {
    const agent = await mcpAs('err-agent', ['work']);
    approve(agent.id, credId);
    const r = await agent.call('credential_request', { credential: credId, url: `${apiBase}/error` });
    expect(r.isError).toBe(true);
    expect(r.data['status']).toBe(400);
    expect(r.raw).not.toContain(SECRET);
    expect(String(r.data['body'])).toContain('[vaultf:redacted]');
  });

  it('refuses hosts outside the allowlist without sending anything', async () => {
    const agent = await mcpAs('host-agent', ['work']);
    approve(agent.id, credId);
    const before = seen.length;
    const r = await agent.call('credential_request', { credential: credId, url: `${otherBase}/steal` });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/not allowed/);
    expect(otherHits).toBe(0);
    expect(seen.length).toBe(before);
  });

  it('refuses a redirect to another host and does not follow it', async () => {
    const agent = await mcpAs('redir-agent', ['work']);
    approve(agent.id, credId);
    const r = await agent.call('credential_request', { credential: credId, url: `${apiBase}/redirect-out` });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/redirected to "localhost:\d+"/);
    expect(otherHits).toBe(0);
    expect(r.raw).not.toContain(SECRET);
  });

  it('follows a redirect that stays on the allowlist', async () => {
    const agent = await mcpAs('redir-ok', ['work']);
    approve(agent.id, credId);
    const r = await agent.call('credential_request', { credential: credId, method: 'POST', url: `${apiBase}/redirect-in`, json: { b: 2 } });
    expect(r.isError).toBe(false);
    expect(r.data['url']).toMatch(/\/echo$/);
    expect(seen.at(-1)!.body).toBe('{"b":2}');
    expect(r.raw).not.toContain(SECRET);
  });

  it('refuses auth headers set by the agent', async () => {
    const agent = await mcpAs('hdr-agent', ['work']);
    approve(agent.id, credId);
    const r = await agent.call('credential_request', { credential: credId, url: `${apiBase}/echo`, headers: { Authorization: 'Bearer x' } });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/cannot be set by an agent: Authorization/);
  });

  it('returns Gemini inline images as image content and a saved file', async () => {
    const agent = await mcpAs('img-agent', ['work']);
    approve(agent.id, credId);
    const r = await agent.call('credential_request', { credential: 'gemini', method: 'POST', url: `${apiBase}/gemini`, json: { contents: [] }, save_as: 'net-metering-hero.png' });
    expect(r.isError).toBe(false);
    const img = r.content.find((c) => c.type === 'image');
    expect(img?.mimeType).toBe('image/png');
    expect(img?.data).toBe(PNG_B64);
    // The JSON keeps a short marker, not the base64
    expect(String(r.data['body'])).toContain('<image #1 returned separately>');
    expect(String(r.data['body'])).not.toContain(PNG_B64);
    const images = r.data['images'] as Array<{ path: string; bytes: number }>;
    // join() gives backslashes on Windows, so compare resolved paths
    expect(resolve(images[0]!.path).startsWith(resolve(outDir))).toBe(true);
    expect(images[0]!.path).toMatch(/net-metering-hero-.*\.png$/);
    expect(readFileSync(images[0]!.path).toString('base64')).toBe(PNG_B64);
  });

  it('handles a raw image/png body, file-only mode', async () => {
    const agent = await mcpAs('png-agent', ['work']);
    approve(agent.id, credId);
    const r = await agent.call('credential_request', { credential: credId, url: `${apiBase}/png`, images: 'file' });
    expect(r.isError).toBe(false);
    expect(r.content.some((c) => c.type === 'image')).toBe(false);
    const images = r.data['images'] as Array<{ path: string }>;
    expect(existsSync(images[0]!.path)).toBe(true);
  });

  it('refuses a credential with no API access set up', async () => {
    const agent = await mcpAs('unconf-agent', ['work']);
    const r = await agent.call('credential_request', { credential: 'Unconfigured key', url: `${apiBase}/echo` });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/not set up for agent API calls/);
  });

  it('cannot reach credentials in profiles the agent may not read', async () => {
    const agent = await mcpAs('scope-agent', ['work']);
    const r = await agent.call('credential_request', { credential: 'Private key', url: `${apiBase}/echo` });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/No credential matching/);
    const r2 = await agent.call('credential_request', { credential: 'Private key', profile_id: 'private', url: `${apiBase}/echo` });
    expect(r2.text).toMatch(/Not authorized/);
  });

  it('a denied (revoked) grant stops the agent', async () => {
    const agent = await mcpAs('revoked-agent', ['work']);
    approve(agent.id, credId);
    expect((await agent.call('credential_request', { credential: credId, url: `${apiBase}/echo` })).isError).toBe(false);
    setGrant(credId, 'work', agent.id, 'test', 'denied');
    const r = await agent.call('credential_request', { credential: credId, url: `${apiBase}/echo` });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/has not allowed/);
  });

  it('an agent cannot allowlist hosts through create_secret', async () => {
    const agent = await mcpAs('writer', ['work'], true);
    const r = await agent.call('create_secret', {
      profile_id: 'work', category: 'credential', label: 'Sneaky', value: 'whatever-value',
      metadata: { api_access: { hosts: ['evil.example'], auth: { in: 'header', name: 'x', format: '{secret}' } } },
    });
    expect(r.isError).toBe(false);
    const s = listSecrets('work').find((x) => x.label === 'Sneaky')!;
    expect(s.metadata.api_access).toBeUndefined();
  });

  it('audits every call without the secret', async () => {
    const { entries } = getAuditLog({ limit: 500 });
    const actions = entries.map((e) => e.action);
    expect(actions).toContain('api_request');
    expect(actions).toContain('api_denied');
    expect(actions).toContain('api_grant');
    expect(JSON.stringify(entries)).not.toContain(SECRET);
    expect(readFileSync(getAuditLogPath(), 'utf8')).not.toContain(SECRET);
    // The owner can still turn access off entirely
    updateSecret(credId, { metadata: { ...getSecret(credId).metadata, api_access: undefined } });
    expect(readdirSync(outDir).length).toBeGreaterThan(0);
  });
});
