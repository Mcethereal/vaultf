/**
 * Work splitting with dependencies, and file/area locks (leases).
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-work-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, createAgentKey, agentAuth, revokeAgentKey } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb, getDb } from '../src/server/db.js';
import { getAuditLog } from '../src/server/audit.js';
import { buildMcpServer } from '../src/mcp/server.js';
import { normalizePath, overlaps, listLocks } from '../src/work/locks.js';

const PASS = 'work-test-pass';
type R = { text: string; data: Record<string, unknown>; isError: boolean };

async function connect(name: string) {
  const { raw_key, id } = await createAgentKey(name, ['work'], false);
  const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (tool: string, args: Record<string, unknown> = {}): Promise<R> => {
    const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as { content: Array<{ text?: string }>; isError?: boolean };
    const text = r.content.map((c) => c.text ?? '').join('\n');
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* error text */ }
    return { text, data, isError: r.isError === true };
  };
  return { id, name, call };
}

let ann: Awaited<ReturnType<typeof connect>>;
let ben: Awaited<ReturnType<typeof connect>>;
let lead: Awaited<ReturnType<typeof connect>>;

beforeAll(async () => {
  await initVault(PASS);
  createProfile({ display: 'Work' });
  ann = await connect('ann');
  ben = await connect('ben');
  lead = await connect('lead');
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('lock paths', () => {
  it('normalizes and refuses escapes', () => {
    expect(normalizePath('.\\src\\UI\\App.ts')).toEqual({ path: 'src/UI/App.ts', norm: 'src/ui/app.ts' });
    expect(normalizePath('src/ui/**').path).toBe('src/ui/');
    expect(normalizePath('/').path).toBe('*');
    expect(normalizePath('Area:Billing').path).toBe('area:billing');
    expect(() => normalizePath('../etc/passwd')).toThrow();
    expect(() => normalizePath('C:/Users/x')).toThrow(/relative/);
    expect(() => normalizePath('src/*.ts')).toThrow(/Wildcards/);
  });

  it('knows what overlaps', () => {
    expect(overlaps('src/ui/', 'src/ui/app.ts')).toBe(true);
    expect(overlaps('src/ui/app.ts', 'src/ui/')).toBe(true);
    expect(overlaps('src/ui/', 'src/uikit/a.ts')).toBe(false);
    expect(overlaps('src/a.ts', 'src/a.tsx')).toBe(false);
    expect(overlaps('*', 'area:x')).toBe(true);
    expect(overlaps('area:x', 'x')).toBe(false);
  });
});

describe('locks', () => {
  it('are all-or-nothing and never block their holder', async () => {
    const a = await ann.call('vaultf_lock_acquire', { paths: ['src/ui/'], reason: 'restyle' });
    expect(a.isError).toBe(false);
    // ann again, and a file inside her folder: fine
    expect((await ann.call('vaultf_lock_acquire', { paths: ['src/ui/app.ts'] })).isError).toBe(false);
    const b = await ben.call('vaultf_lock_acquire', { paths: ['src/server/a.ts', 'src/ui/app.ts'] });
    expect(b.isError).toBe(true);
    expect(b.text).toMatch(/held as src\/ui\/ by ann: restyle/);
    // all or nothing: ben got neither
    expect(listLocks({ holder_id: ben.id })).toHaveLength(0);
    const check = await ben.call('vaultf_lock_check', { paths: ['src/ui/x.ts', 'docs/'] });
    expect(check.data['free']).toBe(false);
    expect((check.data['conflicts'] as unknown[]).length).toBe(1);
  });

  it('wait for a release when asked', async () => {
    const waiting = ben.call('vaultf_lock_acquire', { paths: ['src/ui/app.ts'], wait_seconds: 10 });
    await new Promise((r) => setTimeout(r, 200));
    expect((await ann.call('vaultf_lock_release', { all: true })).data['released']).toBe(2);
    const got = await waiting;
    expect(got.isError).toBe(false);
    expect((await ben.call('vaultf_lock_release', { paths: ['src/ui/app.ts'] })).data['released']).toBe(1);
  });

  it('expire by themselves, and renew', async () => {
    await ann.call('vaultf_lock_acquire', { paths: ['area:db-schema'], ttl_minutes: 1 });
    expect((await ben.call('vaultf_lock_acquire', { paths: ['area:db-schema'] })).isError).toBe(true);
    const renewed = await ann.call('vaultf_lock_renew', { ttl_minutes: 120 });
    const until = Date.parse((renewed.data['renewed'] as Array<{ expires_at: string }>)[0]!.expires_at);
    expect(until).toBeGreaterThan(Date.now() + 100 * 60_000);
    getDb().prepare(`UPDATE locks SET expires_at = ?`).run(Date.now() - 1); // lease ran out
    expect((await ben.call('vaultf_lock_acquire', { paths: ['area:db-schema'] })).isError).toBe(false);
    await ben.call('vaultf_lock_release', { all: true });
  });

  it('are per project', async () => {
    const p = await lead.call('vaultf_project_create', { name: 'Website', repo_path: '/tmp/website' });
    expect(p.data['id']).toBe('website');
    expect(((await ann.call('vaultf_project_list')).data as unknown as Array<{ id: string }>).map((x) => x.id)).toEqual(['website', 'default']);
    await ann.call('vaultf_lock_acquire', { paths: ['*'], project: 'website' });
    expect((await ben.call('vaultf_lock_acquire', { paths: ['src/a.ts'] })).isError).toBe(false); // default project
    expect((await ben.call('vaultf_lock_acquire', { paths: ['src/a.ts'], project: 'website' })).isError).toBe(true);
    expect((await ben.call('vaultf_lock_acquire', { paths: ['x'], project: 'nope' })).text).toMatch(/No project/);
    await ann.call('vaultf_lock_release', { all: true });
    await ben.call('vaultf_lock_release', { all: true });
  });

  it('go away when the holder is revoked, and are audited', async () => {
    const tmp = await connect('temp-agent');
    await tmp.call('vaultf_lock_acquire', { paths: ['README.md'] });
    expect(listLocks().some((l) => l.holder === 'temp-agent')).toBe(true);
    revokeAgentKey(tmp.id);
    expect(listLocks().some((l) => l.holder === 'temp-agent')).toBe(false);
    expect(getAuditLog({ action: 'lock_acquire' }).total).toBeGreaterThan(3);
  });
});

describe('work splitting', () => {
  it('rejects cycles and unknown refs without posting anything', async () => {
    const before = (await lead.call('vaultf_board_list', { box: 'sent' })).data['items'] as unknown[];
    const cyc = await lead.call('vaultf_board_split', { tasks: [
      { ref: 'a', title: 'A', depends_on: ['b'] }, { ref: 'b', title: 'B', depends_on: ['a'] }, { ref: 'c', title: 'C' },
    ] });
    expect(cyc.text).toMatch(/cycle between: a, b/);
    expect((await lead.call('vaultf_board_split', { tasks: [{ ref: 'a', title: 'A', depends_on: ['zzz'] }] })).text).toMatch(/neither a ref/);
    expect((await lead.call('vaultf_board_split', { tasks: [{ ref: 'a', title: 'A', to: 'nobody' }] })).isError).toBe(true);
    expect((await lead.call('vaultf_board_list', { box: 'sent' })).data['items']).toHaveLength(before.length);
  });

  it('runs dependent tasks in order and parallel ones side by side', async () => {
    const split = await lead.call('vaultf_board_split', {
      project: 'website',
      tasks: [
        { ref: 'ui', title: 'Restyle the header', areas: ['src/ui/header.ts'], to: '*' },
        { ref: 'api', title: 'Add the users endpoint', areas: ['src/api/'], to: '*' },
        { ref: 'ui2', title: 'Header dark mode', areas: ['src/ui/'], to: '*' },
        { ref: 'docs', title: 'Document it', depends_on: ['ui', 'api'], to: '*' },
      ],
    });
    expect(split.isError).toBe(false);
    const t = Object.fromEntries((split.data['tasks'] as Array<{ ref: string; id: string; project: string; ready?: boolean; blocked_by?: string[] }>).map((x) => [x.ref, x]));
    expect(t['ui']!.project).toBe('website');
    expect(t['docs']!.blocked_by).toEqual([t['ui']!.id, t['api']!.id]);

    // docs cannot start yet
    const early = await ann.call('vaultf_board_claim', { id: t['docs']!.id });
    expect(early.text).toMatch(/blocked/);

    // ann and ben work in parallel on different areas
    expect((await ann.call('vaultf_board_claim', { id: t['ui']!.id })).isError).toBe(false);
    expect((await ben.call('vaultf_board_claim', { id: t['api']!.id })).isError).toBe(false);
    expect(listLocks({ project: 'website' }).map((l) => `${l.holder}:${l.path}`).sort()).toEqual(['ann:src/ui/header.ts', 'ben:src/api/']);

    // ui2 overlaps ann's area: lead cannot claim it, and stays unclaimed
    const clash = await lead.call('vaultf_board_claim', { id: t['ui2']!.id });
    expect(clash.text).toMatch(/Cannot claim yet.*src\/ui\/header.ts.*ann/);
    expect(((await lead.call('vaultf_board_read', { id: t['ui2']!.id })).data['item'] as { status: string }).status).toBe('open');

    // ann finishes: her lock goes, docs waits for api still
    const cursor = ((await ben.call('vaultf_board_list', { box: 'all' })).data['next_since_rev']) as number;
    await ann.call('vaultf_board_update', { id: t['ui']!.id, action: 'done', result: 'ok' });
    expect(listLocks({ project: 'website' }).map((l) => l.holder)).toEqual(['ben']);
    expect((await lead.call('vaultf_board_claim', { id: t['ui2']!.id })).isError).toBe(false);
    expect((await ann.call('vaultf_board_claim', { id: t['docs']!.id })).text).toMatch(/blocked.*api|blocked/);

    // ben finishes: docs shows up for whoever waits, ready
    const wake = ben.call('vaultf_board_wait', { since_rev: cursor, timeout_seconds: 5, box: 'all' });
    await ben.call('vaultf_board_update', { id: t['api']!.id, action: 'done', result: 'ok' });
    const woke = await wake;
    expect((woke.data['items'] as Array<{ id: string }>).length).toBeGreaterThan(0);
    const docs = (await ann.call('vaultf_board_read', { id: t['docs']!.id })).data['item'] as { ready: boolean };
    expect(docs.ready).toBe(true);
    expect((await ann.call('vaultf_board_claim', { id: t['docs']!.id })).isError).toBe(false);

    // handoff and release give the areas back
    await lead.call('vaultf_board_update', { id: t['ui2']!.id, action: 'release' });
    expect(listLocks({ project: 'website' })).toHaveLength(0);
    const listed = await ben.call('vaultf_board_list', { box: 'all', project: 'website', kind: 'task' });
    expect((listed.data['items'] as unknown[]).length).toBe(4);
  });

  it('keeps a plain post working with depends_on and areas', async () => {
    const first = await lead.call('vaultf_board_post', { kind: 'task', to: 'ann', title: 'Schema', areas: ['area:db-schema'] });
    const second = await lead.call('vaultf_board_post', { kind: 'task', to: 'ben', title: 'Migrate', depends_on: [first.data['id']] });
    expect(second.data['blocked_by']).toEqual([first.data['id']]);
    expect((await lead.call('vaultf_board_post', { kind: 'note', title: 'x', areas: ['a'] })).isError).toBe(true);
  });
});
