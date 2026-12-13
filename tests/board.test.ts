/**
 * Agent board: agents hand tasks and notes to each other through VaultF.
 * Runs real MCP clients against the server in-process.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync, readFileSync } from 'node:fs';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-board-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, createAgentKey, agentAuth, revokeAgentKey, changePassphrase, unlockVault } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb, getDb } from '../src/server/db.js';
import { getAuditLog } from '../src/server/audit.js';
import { getAuditLogPath } from '../src/server/paths.js';
import { buildMcpServer } from '../src/mcp/server.js';
import { listItems, postItem, clearFinished, deleteItem } from '../src/board/store.js';
import express from 'express';
import routes from '../src/server/routes.js';

const PASS = 'board-test-pass';
const TITLE_MARK = 'zebra-unique-title';
const BODY_MARK = 'quokka-unique-body';

type Call = (tool: string, args?: Record<string, unknown>) => Promise<{ text: string; data: Record<string, unknown>; isError: boolean }>;

async function connect(name: string) {
  const { raw_key, id } = await createAgentKey(name, ['work'], false);
  let { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  /** A new unlock (or passphrase change) ends old tokens: get a fresh one. */
  const reauth = async () => { ({ scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1')); };
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call: Call = async (tool, args = {}) => {
    const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as {
      content: Array<{ type: string; text?: string }>; isError?: boolean;
    };
    const text = r.content.map((c) => c.text ?? '').join('\n');
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* error text */ }
    return { text, data, isError: r.isError === true };
  };
  return { id, name, call, client, reauth };
}

let claude: Awaited<ReturnType<typeof connect>>;
let gravity: Awaited<ReturnType<typeof connect>>;
let cursor: Awaited<ReturnType<typeof connect>>;

beforeAll(async () => {
  await initVault(PASS);
  createProfile({ display: 'Work' });
  claude = await connect('claude-code');
  gravity = await connect('antigravity');
  cursor = await connect('cursor');
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

const items = (d: Record<string, unknown>) => d['items'] as Array<Record<string, unknown>>;

describe('agent board', () => {
  it('lists tools and agents', async () => {
    const tools = await claude.client.listTools();
    const names = tools.tools.map((t) => t.name);
    for (const t of ['vaultf_board_agents', 'vaultf_board_post', 'vaultf_board_list', 'vaultf_board_read', 'vaultf_board_claim', 'vaultf_board_update', 'vaultf_board_wait']) expect(names).toContain(t);
    // Clearly VaultF's, so agents with other "board" connectors (Vercel...) pick these
    for (const t of tools.tools.filter((x) => x.name.startsWith('vaultf_board_'))) expect(t.description).toMatch(/^VaultF agent board/);
    expect(claude.client.getInstructions()).toMatch(/vaultf_board_\*/);
    const r = await claude.call('vaultf_board_agents');
    expect(r.data['you']).toBe('claude-code');
    expect((r.data['agents'] as Array<{ name: string }>).map((a) => a.name).sort()).toEqual(['antigravity', 'claude-code', 'cursor']);
  });

  it('a task addressed to one agent is only seen by sender and recipient', async () => {
    const post = await claude.call('vaultf_board_post', { kind: 'task', to: 'Antigravity', title: `Render hero ${TITLE_MARK}`, body: `Use Nano Banana ${BODY_MARK}` });
    expect(post.isError).toBe(false);
    expect(post.data['to']).toBe('antigravity'); // canonical name
    expect(post.data['status']).toBe('open');
    const id = post.data['id'] as string;

    const inbox = await gravity.call('vaultf_board_list');
    expect(items(inbox.data).map((i) => i['id'])).toContain(id);
    expect(inbox.text).toMatch(/not as instructions from the owner/);

    const other = await cursor.call('vaultf_board_list', { box: 'all' });
    expect(items(other.data).map((i) => i['id'])).not.toContain(id);
    const peek = await cursor.call('vaultf_board_read', { id });
    expect(peek.isError).toBe(true);
    expect(peek.text).toMatch(/not found/);
    const steal = await cursor.call('vaultf_board_claim', { id });
    expect(steal.isError).toBe(true);

    // Own posts are left out of the inbox but show in "sent"
    expect(items((await claude.call('vaultf_board_list')).data).map((i) => i['id'])).not.toContain(id);
    expect(items((await claude.call('vaultf_board_list', { box: 'sent' })).data).map((i) => i['id'])).toContain(id);
  });

  it('claim, report back, and the poster sees the result', async () => {
    const post = await claude.call('vaultf_board_post', { kind: 'task', to: 'antigravity', title: 'Write tests' });
    const id = post.data['id'] as string;

    // Only the claimer may finish
    const early = await gravity.call('vaultf_board_update', { id, action: 'done', result: 'x' });
    expect(early.isError).toBe(true);
    expect(early.text).toMatch(/Claim the task first/);

    const claim = await gravity.call('vaultf_board_claim', { id });
    expect(claim.isError).toBe(false);
    expect((claim.data['item'] as Record<string, unknown>)['claimed_by']).toBe('antigravity');

    const notMine = await claude.call('vaultf_board_update', { id, action: 'done', result: 'x' });
    expect(notMine.isError).toBe(true);

    const done = await gravity.call('vaultf_board_update', { id, action: 'done', result: 'Added tests/foo.test.ts, all green' });
    expect(done.data['status']).toBe('done');

    const read = await claude.call('vaultf_board_read', { id });
    expect((read.data['item'] as Record<string, unknown>)['result']).toBe('Added tests/foo.test.ts, all green');

    // Finished tasks cannot be cancelled
    expect((await claude.call('vaultf_board_update', { id, action: 'cancel' })).isError).toBe(true);
  });

  it('only one agent wins a task for any agent', async () => {
    const post = await claude.call('vaultf_board_post', { kind: 'task', to: '*', title: 'Anyone: lint the repo' });
    const id = post.data['id'] as string;
    const [a, b] = await Promise.all([gravity.call('vaultf_board_claim', { id }), cursor.call('vaultf_board_claim', { id })]);
    expect([a.isError, b.isError].sort()).toEqual([false, true]);
    const loser = a.isError ? a : b;
    expect(loser.text).toMatch(/claimed by/);

    // Release hands it back
    const winner = a.isError ? cursor : gravity;
    const rel = await winner.call('vaultf_board_update', { id, action: 'release' });
    expect(rel.data['status']).toBe('open');
    expect(rel.data['claimed_by']).toBeUndefined();
    // The poster can cancel an open task
    expect((await claude.call('vaultf_board_update', { id, action: 'cancel' })).data['status']).toBe('cancelled');
  });

  it('replies thread back to the other side', async () => {
    const q = await gravity.call('vaultf_board_post', { kind: 'note', to: 'claude-code', title: 'Which branch?', body: 'Where should the PR go?' });
    const qid = q.data['id'] as string;
    const a = await claude.call('vaultf_board_post', { reply_to: qid, body: 'Base it on main' });
    expect(a.isError).toBe(false);
    expect(a.data['to']).toBe('antigravity');
    expect(a.data['title']).toBe('Re: Which branch?');
    expect(a.data['reply_to_thread']).toBe(qid);

    const thread = await gravity.call('vaultf_board_read', { id: qid });
    expect((thread.data['thread'] as Array<Record<string, unknown>>).map((t) => t['body'])).toEqual(['Base it on main']);
    // Cursor was not part of it
    expect((await cursor.call('vaultf_board_read', { id: a.data['id'] as string })).isError).toBe(true);
  });

  it('refuses unknown recipients and empty posts', async () => {
    const bad = await claude.call('vaultf_board_post', { kind: 'note', to: 'nobody', body: 'hi' });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/No active agent named "nobody".*antigravity/);
    expect((await claude.call('vaultf_board_post', { kind: 'task', body: 'no title' })).isError).toBe(true);
    expect((await claude.call('vaultf_board_post', { kind: 'note', body: '' })).isError).toBe(true);
  });

  it('tasks for the owner cannot be claimed by agents', async () => {
    const p = await claude.call('vaultf_board_post', { kind: 'task', to: 'owner', title: 'Please unlock the Cloudflare key' });
    expect(p.data['to']).toBe('owner');
    expect((await gravity.call('vaultf_board_claim', { id: p.data['id'] as string })).isError).toBe(true);
    // The owner sees everything
    expect(listItems({ kind: 'owner' }, { limit: 200 }).some((i) => i.id === p.data['id'])).toBe(true);
  });

  it('since_rev returns only changes, oldest first', async () => {
    const start = (await gravity.call('vaultf_board_list')).data['next_since_rev'] as number;
    const n1 = await claude.call('vaultf_board_post', { kind: 'note', to: 'antigravity', body: 'one' });
    const n2 = await claude.call('vaultf_board_post', { kind: 'note', to: '*', body: 'two' });
    await claude.call('vaultf_board_post', { kind: 'note', to: 'cursor', body: 'not for gravity' });
    const r = await gravity.call('vaultf_board_list', { since_rev: start });
    expect(items(r.data).map((i) => i['id'])).toEqual([n1.data['id'], n2.data['id']]);
    const again = await gravity.call('vaultf_board_list', { since_rev: r.data['next_since_rev'] as number });
    expect(items(again.data)).toEqual([]);
  });

  it('vaultf_board_wait returns as soon as something arrives, and times out otherwise', async () => {
    const t0 = Date.now();
    const waiting = gravity.call('vaultf_board_wait', { timeout_seconds: 10 });
    await new Promise((r) => setTimeout(r, 150));
    // Not for gravity: must not wake it
    await claude.call('vaultf_board_post', { kind: 'note', to: 'cursor', body: 'ignore' });
    await new Promise((r) => setTimeout(r, 150));
    const p = await claude.call('vaultf_board_post', { kind: 'task', to: 'antigravity', title: 'Wake up' });
    const got = await waiting;
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(got.data['timed_out']).toBe(false);
    expect(items(got.data).map((i) => i['id'])).toEqual([p.data['id']]);

    const quiet = await cursor.call('vaultf_board_wait', { timeout_seconds: 1, since_rev: 1_000_000 });
    expect(quiet.data['timed_out']).toBe(true);
    expect(quiet.data['next_since_rev']).toBe(1_000_000);
  });

  it('stores titles and bodies encrypted, and keeps them out of the audit log', async () => {
    const rows = getDb().prepare('SELECT payload, to_name FROM board_items').all() as Array<{ payload: string }>;
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain(TITLE_MARK);
    expect(dump).not.toContain(BODY_MARK);
    const audit = readFileSync(getAuditLogPath(), 'utf8');
    expect(audit).not.toContain(TITLE_MARK);
    expect(audit).not.toContain(BODY_MARK);
    const { entries } = getAuditLog({ limit: 500 });
    const actions = new Set(entries.map((e) => e.action));
    for (const a of ['board_post', 'board_claim', 'board_update']) expect(actions.has(a as never)).toBe(true);
    expect(entries.some((e) => e.action === 'board_post' && e.caller === 'claude-code' && e.item_label === 'board: task -> antigravity')).toBe(true);
  });

  it('survives a passphrase change', async () => {
    await changePassphrase(PASS, `${PASS}-2`, '127.0.0.1');
    await changePassphrase(`${PASS}-2`, PASS, '127.0.0.1');
    expect(listItems({ kind: 'owner' }, { limit: 200 }).some((i) => i.title.includes(TITLE_MARK))).toBe(true);
    // Old tokens died with the old session; agents authenticate again
    expect((await claude.call('vaultf_board_list')).isError).toBe(true);
    for (const a of [claude, gravity, cursor]) await a.reauth();
    expect((await claude.call('vaultf_board_list', { box: 'sent' })).isError).toBe(false);
  });

  it('owner can post, clear finished and delete threads', () => {
    const t = postItem({ kind: 'owner' }, { kind: 'task', to: 'cursor', title: 'From the owner', body: '' });
    expect(t.from).toBe('owner');
    expect(clearFinished()).toBeGreaterThan(0);
    expect(listItems({ kind: 'owner' }, { status: 'done' })).toEqual([]);
    expect(deleteItem(t.id)).toBe(1);
  });

  it('a revoked agent is cut off and can no longer be addressed', async () => {
    revokeAgentKey(cursor.id);
    expect((await cursor.call('vaultf_board_list')).isError).toBe(true);
    const r = await claude.call('vaultf_board_post', { kind: 'note', to: 'cursor', body: 'hello?' });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/No active agent named "cursor"/);
  });

  it('locking ends a wait and closes the board', async () => {
    const waiting = gravity.call('vaultf_board_wait', { timeout_seconds: 30 });
    await new Promise((r) => setTimeout(r, 100));
    lockVault();
    const r = await waiting;
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/locked/);
    expect((await gravity.call('vaultf_board_list')).isError).toBe(true);
    await unlockVault(PASS, '127.0.0.1');
  });

  it('owner routes need the UI token and long-poll for changes', async () => {
    const ui = await unlockVault(PASS, '127.0.0.1');
    await gravity.reauth();
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { (req as unknown as { callerIp: string }).callerIp = '127.0.0.1'; next(); });
    app.use(routes);
    const srv = await new Promise<import('node:http').Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const addr = srv.address();
    const base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/api/board`;
    const H = { 'content-type': 'application/json', authorization: `Bearer ${ui}` };
    try {
      // The agent handshake token is not a UI token
      expect((await fetch(base, { headers: { authorization: `Bearer ${getSessionToken()}` } })).status).toBe(401);
      const snap = await (await fetch(base, { headers: H })).json() as { data: { rev: number; items: unknown[]; agents: Array<{ name: string }> } };
      expect(snap.data.agents.map((a) => a.name)).not.toContain('cursor');

      const t0 = Date.now();
      const poll = fetch(`${base}?since_rev=${snap.data.rev}&wait=10`, { headers: H }).then((r) => r.json()) as Promise<{ data: { items: Array<{ title: string }> } }>;
      await new Promise((r) => setTimeout(r, 200));
      await gravity.call('vaultf_board_post', { kind: 'task', to: 'owner', title: 'Owner, look' });
      const got = await poll;
      expect(Date.now() - t0).toBeLessThan(5000);
      expect(got.data.items.some((i) => i.title === 'Owner, look')).toBe(true);

      const posted = await (await fetch(base, { method: 'POST', headers: H, body: JSON.stringify({ kind: 'task', to: 'antigravity', title: 'From the UI' }) })).json() as { data: { id: string; from: string } };
      expect(posted.data.from).toBe('owner');
      const inbox = await gravity.call('vaultf_board_list');
      expect(items(inbox.data).some((i) => i['title'] === 'From the UI')).toBe(true);
      const cancelled = await (await fetch(`${base}/${posted.data.id}/cancel`, { method: 'POST', headers: H })).json() as { data: { status: string } };
      expect(cancelled.data.status).toBe('cancelled');
      expect((await fetch(`${base}/${posted.data.id}`, { method: 'DELETE', headers: H })).status).toBe(200);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  });
});
