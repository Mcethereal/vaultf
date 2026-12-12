/**
 * Provider detection and the list_accounts tool: many accounts per service,
 * grouped for agents, without values and without crossing profiles.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-prov-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';
process.env['AGENT_TOKEN_HOURS'] = '6';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, createAgentKey, agentAuth } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { createSecret, listSecrets } from '../src/server/secrets.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { buildMcpServer } from '../src/mcp/server.js';
import { detectProvider, PROVIDERS } from '../src/shared/providers.js';

describe('detectProvider', () => {
  it('prefers explicit provider, then tag, then URL, then label', () => {
    expect(detectProvider({ label: 'GitHub thing', provider: 'cloudflare' })).toBe('cloudflare');
    expect(detectProvider({ label: 'My token', tags: ['work', 'github'] })).toBe('github');
    expect(detectProvider({ label: 'token', url: 'https://dash.cloudflare.com/profile' })).toBe('cloudflare');
    expect(detectProvider({ label: 'x', url_normalized: 'mail.zoho.eu' })).toBe('zoho');
    expect(detectProvider({ label: 'Cloudflare - client sites' })).toBe('cloudflare');
    expect(detectProvider({ label: 'GitHubBot PAT' })).toBe('github');
    expect(detectProvider({ label: 'CF token (personal)' })).toBe('cloudflare');
  });

  it('does not guess from fragments of other words', () => {
    expect(detectProvider({ label: 'rawsecret' })).toBeNull();
    expect(detectProvider({ label: 'do not use' })).toBeNull();
    expect(detectProvider({ label: 'Random API key' })).toBeNull();
  });

  it('has unique ids', () => {
    expect(new Set(PROVIDERS.map(p => p.id)).size).toBe(PROVIDERS.length);
  });
});

describe('list_accounts', () => {
  beforeAll(async () => {
    await initVault('providers-test-pass');
    createProfile({ display: 'Work' });
    createProfile({ display: 'Clients' });
    createProfile({ display: 'Private' });
    createSecret({ profile_id: 'work', category: 'credential', label: 'Cloudflare main', value: 'cf-secret-1', metadata: { username: 'me@x.dev', extras: [{ key: 'Account ID', value: 'abc' }] } });
    createSecret({ profile_id: 'clients', category: 'credential', label: 'Client CF', value: 'cf-secret-2', metadata: { provider: 'cloudflare' } });
    createSecret({ profile_id: 'work', category: 'credential', label: 'GitHub bot', value: 'gh-secret', metadata: {} });
    createSecret({ profile_id: 'work', category: 'note', label: 'Cloudflare notes', value: 'not an account', metadata: {} });
    createSecret({ profile_id: 'private', category: 'credential', label: 'Cloudflare private', value: 'cf-secret-3', metadata: {} });
  });

  afterAll(() => {
    lockVault();
    closeDb();
    rmSync(tmpDir, { recursive: true, force: true });
  });

  async function call(tool: string, args: Record<string, unknown>) {
    const { raw_key } = await createAgentKey(`acct-${randomBytes(3).toString('hex')}`, ['work', 'clients'], false);
    const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
    const server = buildMcpServer();
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0' });
    await Promise.all([server.connect(a), client.connect(b)]);
    const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as { content: Array<{ text: string }> };
    return r.content.map(c => c.text).join('\n');
  }

  it('summaries carry the provider', () => {
    expect(listSecrets('work').find(s => s.label === 'Cloudflare main')?.provider).toBe('cloudflare');
  });

  it('groups accounts across allowed profiles, with no values', async () => {
    const text = await call('list_accounts', {});
    const groups = JSON.parse(text) as Array<{ provider: string; accounts: Array<{ label: string; profile_id: string; extras?: string[] }> }>;
    const cf = groups.find(g => g.provider === 'cloudflare')!;
    expect(cf.accounts.map(a => a.label).sort()).toEqual(['Client CF', 'Cloudflare main']);
    expect(cf.accounts.find(a => a.label === 'Cloudflare main')?.extras).toEqual(['Account ID']);
    expect(groups.find(g => g.provider === 'github')?.accounts).toHaveLength(1);
    expect(text).not.toContain('cf-secret');
    expect(text).not.toContain('Cloudflare private');   // other profile
    expect(text).not.toContain('Cloudflare notes');     // notes are not accounts
    expect(text).not.toContain('"abc"');                // extra values are not listed
  });

  it('filters by provider', async () => {
    const groups = JSON.parse(await call('list_accounts', { provider: 'GitHub' })) as Array<{ provider: string }>;
    expect(groups.map(g => g.provider)).toEqual(['github']);
    const list = JSON.parse(await call('list_secrets', { profile_id: 'work', provider: 'cloudflare' })) as Array<{ label: string }>;
    expect(list.map(s => s.label).sort()).toEqual(['Cloudflare main', 'Cloudflare notes']);
  });
});
