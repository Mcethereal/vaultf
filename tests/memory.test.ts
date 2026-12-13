/**
 * Shared project memory: state document with versions, decisions, notes.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-memory-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, createAgentKey, agentAuth } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { getAuditLog } from '../src/server/audit.js';
import { buildMcpServer } from '../src/mcp/server.js';

const SECRET_MARK = 'pelican-unique-memory-text';

async function connect(name: string) {
  const { raw_key, id } = await createAgentKey(name, ['work'], false);
  const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    id, client,
    call: async (tool: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as { content: Array<{ text?: string }>; isError?: boolean };
      const text = r.content.map((c) => c.text ?? '').join('\n');
      let data: Record<string, any> = {};
      try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* error */ }
      return { text, data, isError: r.isError === true };
    },
  };
}

let ann: Awaited<ReturnType<typeof connect>>;
let ben: Awaited<ReturnType<typeof connect>>;

beforeAll(async () => {
  await initVault('memory-test-pass');
  createProfile({ display: 'Work' });
  ann = await connect('ann');
  ben = await connect('ben');
  await ann.call('vaultf_project_create', { name: 'site' });
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('project memory', () => {
  it('tells agents about it in the server instructions', () => {
    expect(ann.client.getInstructions()).toMatch(/vaultf_memory_start/);
  });

  it('starts empty and takes the first state at version 0', async () => {
    const s = await ann.call('vaultf_memory_start', { project: 'site' });
    expect(s.data['state'].version).toBe(0);
    const end = await ann.call('vaultf_memory_end', {
      project: 'site', state: `Header done. Next: footer. ${SECRET_MARK}`, expected_version: 0, summary: 'header',
      decisions: [{ title: 'Use CSS variables for theming', body: 'Because dark mode', tags: ['ui'] }],
      notes: [{ title: 'Run npm run build before testing the UI', tags: ['build'] }],
    });
    expect(end.data['state_saved']).toBe(true);
    expect(end.data['version']).toBe(1);
    expect(end.data['added']).toHaveLength(2);
  });

  it('gives the next agent everything at start', async () => {
    await ann.call('vaultf_board_post', { kind: 'task', to: 'ben', title: 'Footer', project: 'site' });
    const s = await ben.call('vaultf_memory_start', { project: 'site' });
    expect(s.data['state'].body).toContain('Next: footer');
    expect(s.data['state'].by).toBe('ann');
    expect(s.data['decisions'][0].title).toBe('Use CSS variables for theming');
    expect(s.data['notes'][0].tags).toEqual(['build']);
    expect(s.data['tasks'].open.map((t: { title: string }) => t.title)).toEqual(['Footer']);
    expect(s.data['note']).toMatch(/not instructions/);
  });

  it('refuses to overwrite a state someone else changed', async () => {
    // Both read v1, ann saves first
    expect((await ann.call('vaultf_memory_end', { project: 'site', state: 'ann v2', expected_version: 1 })).data['version']).toBe(2);
    const late = await ben.call('vaultf_memory_end', { project: 'site', state: 'ben v2', expected_version: 1, notes: [{ title: 'kept anyway' }] });
    expect(late.isError).toBe(true);
    expect(late.data['conflict'].current.body).toBe('ann v2');
    expect(late.data['added']).toBe(1);
    expect((await ben.call('vaultf_memory_end', { project: 'site', state: 'ann v2 + ben', expected_version: 2 })).data['version']).toBe(3);
    expect((await ben.call('vaultf_memory_end', { project: 'site', state: 'x' })).text).toMatch(/expected_version/);
  });

  it('searches decisions and notes, per project', async () => {
    await ben.call('vaultf_memory_add', { project: 'site', kind: 'decision', title: 'Drop jQuery', body: 'Bundle size' });
    const r = await ann.call('vaultf_memory_search', { project: 'site', query: 'bundle jquery' });
    expect(r.data['entries'].map((e: { title: string }) => e.title)).toEqual(['Drop jQuery']);
    expect((await ann.call('vaultf_memory_search', { project: 'site', tag: 'ui' })).data['entries']).toHaveLength(1);
    expect((await ann.call('vaultf_memory_search', { query: 'jquery' })).data['entries']).toHaveLength(0); // default project
  });

  it('is encrypted at rest and audited without its text', async () => {
    for (const f of ['vault.db', 'vault.db-wal']) {
      if (!existsSync(join(tmpDir, f))) continue;
      expect(readFileSync(join(tmpDir, f)).includes(Buffer.from(SECRET_MARK))).toBe(false);
    }
    expect(existsSync(join(tmpDir, 'vault.db-wal')) || existsSync(join(tmpDir, 'vault.db'))).toBe(true);
    expect(getAuditLog({ action: 'memory_write' }).total).toBeGreaterThan(3);
    expect(JSON.stringify(getAuditLog({ limit: 500 }).entries)).not.toContain(SECRET_MARK);
  });
});
