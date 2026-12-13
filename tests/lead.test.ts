/**
 * Lead/planner role: the owner picks a lead per project; it sees the whole
 * project, assigns by skill and load, and reviews finished work.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-lead-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, createAgentKey, agentAuth, updateAgentProfile, unlockVault } from '../src/server/auth.js';
import express from 'express';
import routes from '../src/server/routes.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { buildMcpServer } from '../src/mcp/server.js';
import { createProject, setProjectLead } from '../src/work/projects.js';
import { listLocks } from '../src/work/locks.js';

async function connect(name: string, skills: string[] = []) {
  const { raw_key, id } = await createAgentKey(name, ['work'], false);
  if (skills.length) updateAgentProfile(id, { skills });
  const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    id, name,
    call: async (tool: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as { content: Array<{ text?: string }>; isError?: boolean };
      const text = r.content.map((c) => c.text ?? '').join('\n');
      let data: Record<string, any> = {};
      try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* error */ }
      return { text, data, isError: r.isError === true };
    },
  };
}

let lead: Awaited<ReturnType<typeof connect>>;
let front: Awaited<ReturnType<typeof connect>>;
let back: Awaited<ReturnType<typeof connect>>;

beforeAll(async () => {
  await initVault('lead-test-pass');
  createProfile({ display: 'Work' });
  lead = await connect('planner', ['planning']);
  front = await connect('front', ['frontend', 'css']);
  back = await connect('back', ['backend', 'database']);
  createProject({ name: 'app' }, 'owner');
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('lead role', () => {
  it('needs the owner to appoint it', async () => {
    expect((await lead.call('vaultf_lead_overview', { project: 'app' })).text).toMatch(/has no lead/);
    setProjectLead('app', lead.id);
    expect((await front.call('vaultf_lead_overview', { project: 'app' })).text).toMatch(/planner is the lead/);
    expect(((await front.call('vaultf_project_list')).data as unknown as Array<{ id: string; lead: string | null }>).find((p) => p.id === 'app')!.lead).toBe('planner');
  });

  it('plans, sees everything in its project and gets skill-based suggestions', async () => {
    // A task between two other agents is visible to the lead
    const direct = await front.call('vaultf_board_post', { kind: 'task', to: 'back', title: 'Private-ish task', project: 'app' });
    expect((await lead.call('vaultf_board_read', { id: direct.data['id'] })).isError).toBe(false);

    const split = await lead.call('vaultf_board_split', { project: 'app', tasks: [
      { ref: 'db', title: 'Add the orders table to the database', areas: ['area:db-schema'] },
      { ref: 'ui', title: 'Orders page frontend', body: 'React + css', areas: ['src/ui/orders/'] },
      { ref: 'api', title: 'Orders backend endpoint', depends_on: ['db'] },
    ] });
    expect(split.isError).toBe(false);
    const ov = await lead.call('vaultf_lead_overview', { project: 'app' });
    const sug = Object.fromEntries(ov.data['suggestions'].map((s: { title: string; suggest: string }) => [s.title, s.suggest]));
    expect(sug['Add the orders table to the database']).toBe('back');
    expect(sug['Orders page frontend']).toBe('front');
    expect(sug['Orders backend endpoint']).toBeUndefined(); // blocked
    expect(ov.data['tasks'].blocked).toHaveLength(1);
  });

  it('assigns, then reviews before work counts as done', async () => {
    const ov = await lead.call('vaultf_lead_overview', { project: 'app' });
    const db = ov.data['tasks'].open.find((t: { title: string }) => t.title.startsWith('Add the orders'));
    const api = ov.data['tasks'].blocked[0];
    const assigned = await lead.call('vaultf_lead_assign', { task_id: db.id, to: 'auto' });
    expect(assigned.data['to']).toBe('back');
    expect(assigned.data['why']).toMatch(/database/);
    expect((await front.call('vaultf_lead_assign', { task_id: db.id, to: 'front' })).isError).toBe(true);

    await back.call('vaultf_board_claim', { id: db.id });
    expect(listLocks({ project: 'app' }).map((l) => l.path)).toEqual(['area:db-schema']);
    const done = await back.call('vaultf_board_update', { id: db.id, action: 'done', result: 'migration 004' });
    expect(done.data['status']).toBe('review');
    expect(listLocks({ project: 'app' })).toHaveLength(0);
    // still blocks the API task until approved
    expect((await back.call('vaultf_board_claim', { id: api.id })).text).toMatch(/blocked/);

    expect((await back.call('vaultf_lead_review', { task_id: db.id, verdict: 'approve' })).isError).toBe(true);
    const changes = await lead.call('vaultf_lead_review', { task_id: db.id, verdict: 'changes', notes: 'Add an index on customer_id' });
    expect(changes.data['status']).toBe('open');
    expect(changes.data['to']).toBe('back');
    const thread = await back.call('vaultf_board_read', { id: db.id });
    expect(thread.data['thread'].some((n: { body: string }) => n.body.includes('index on customer_id'))).toBe(true);

    await back.call('vaultf_board_claim', { id: db.id });
    await back.call('vaultf_board_update', { id: db.id, action: 'done', result: 'with index' });
    expect((await lead.call('vaultf_lead_review', { task_id: db.id, verdict: 'approve', notes: 'Good' })).data['status']).toBe('done');
    expect((await back.call('vaultf_board_claim', { id: api.id })).isError).toBe(false);

    // The lead's own tasks skip review
    const own = await lead.call('vaultf_board_post', { kind: 'task', to: 'planner', title: 'Write release notes', project: 'app' });
    await lead.call('vaultf_board_claim', { id: own.data['id'] });
    expect((await lead.call('vaultf_board_update', { id: own.data['id'], action: 'done', result: 'ok' })).data['status']).toBe('done');
  });

  it('projects without a lead keep the old flow', async () => {
    const t = await front.call('vaultf_board_post', { kind: 'task', to: 'back', title: 'No lead here' });
    await back.call('vaultf_board_claim', { id: t.data['id'] });
    expect((await back.call('vaultf_board_update', { id: t.data['id'], action: 'done' })).data['status']).toBe('done');
    expect((await lead.call('vaultf_board_read', { id: t.data['id'] })).isError).toBe(true);
  });

  it('the dashboard route shows the project to the owner only', async () => {
    const ui = await unlockVault('lead-test-pass', '127.0.0.1');
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { (req as unknown as { callerIp: string }).callerIp = '127.0.0.1'; next(); });
    app.use(routes);
    const srv = await new Promise<import('node:http').Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
    const addr = srv.address();
    const base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/api/dashboard`;
    try {
      expect((await fetch(`${base}?project=app`, { headers: { authorization: `Bearer ${getSessionToken()}` } })).status).toBe(401);
      const r = await fetch(`${base}?project=app`, { headers: { authorization: `Bearer ${ui}` } });
      expect(r.status).toBe(200);
      const d = (await r.json() as { data: Record<string, any> }).data;
      expect(d['projects'].map((p: { id: string }) => p.id)).toContain('app');
      expect(d['overview']['project']['lead']).toBe('planner');
      expect(d['agents_all'].map((a: { name: string }) => a.name).sort()).toEqual(['back', 'front', 'planner']);
      expect(d['memory']).toHaveProperty('entries');
      expect(d['activity'].some((e: { action: string }) => e.action.startsWith('board_'))).toBe(true);
      expect((await fetch(`${base}?project=nope`, { headers: { authorization: `Bearer ${ui}` } })).status).toBeGreaterThanOrEqual(400);
    } finally {
      srv.close();
    }
  });
});
