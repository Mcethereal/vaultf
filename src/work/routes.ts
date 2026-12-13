/**
 * Owner UI routes for projects and locks.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from '../server/middleware.js';
import { writeAudit } from '../server/audit.js';
import { redactText } from '../shared/redact.js';
import { WorkError, createProject, deleteProject, listProjects, setProjectLead } from './projects.js';
import { leadOverview } from './lead.js';
import { reviewItem, assignItem, BoardError } from '../board/store.js';
import { breakLock, listLocks } from './locks.js';
import { listWorktreeRecords, removeWorktree, worktreeState } from './worktrees.js';
import { addEntry, currentState, deleteEntry, listEntries, stateHistory, updateState } from './memory.js';

function ok<T>(res: Response, data: T, status = 200) { res.status(status).json({ ok: true, data }); }
function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      res.status(400).json({ ok: false, error: e instanceof WorkError || e instanceof BoardError ? e.message : redactText(e instanceof Error ? e.message : 'Request failed') });
    });
  };
}

export function registerWorkRoutes(r: Router): void {
  r.get('/api/projects', requireUiAuth, wrap(async (_req, res) => { ok(res, listProjects()); }));

  r.post('/api/projects', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { name?: string; repo_path?: string | null };
    const p = createProject({ name: String(b.name ?? ''), ...(b.repo_path !== undefined ? { repo_path: b.repo_path } : {}) }, 'owner');
    await writeAudit({ profile_id: null, item_id: p.id, item_label: `project: ${p.id}`, action: 'project_update', caller: 'ui', ip: req.callerIp });
    ok(res, p, 201);
  }));

  r.put('/api/projects/:id/lead', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const agentId = (req.body as { agent_id?: string | null }).agent_id ?? null;
    const p = setProjectLead(id, agentId || null);
    await writeAudit({ profile_id: null, item_id: p.id, item_label: `project: lead of ${p.id} ${agentId ? 'set' : 'removed'}`, action: 'project_update', caller: 'ui', ip: req.callerIp });
    ok(res, p);
  }));

  r.get('/api/projects/:id/overview', requireUiAuth, wrap(async (req, res) => {
    ok(res, leadOverview(String(req.params['id'])));
  }));

  r.post('/api/board/:id/review', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { verdict?: string; notes?: string };
    if (b.verdict !== 'approve' && b.verdict !== 'changes') throw new WorkError('verdict must be approve or changes');
    const item = reviewItem({ kind: 'owner' }, String(req.params['id']), b.verdict, String(b.notes ?? ''));
    await writeAudit({ profile_id: null, item_id: item.id, item_label: `board: review ${b.verdict}`, action: 'board_update', caller: 'ui', ip: req.callerIp });
    ok(res, item);
  }));

  r.post('/api/board/:id/assign', requireUiAuth, wrap(async (req, res) => {
    const item = assignItem({ kind: 'owner' }, String(req.params['id']), String((req.body as { to?: string }).to ?? ''));
    await writeAudit({ profile_id: null, item_id: item.id, item_label: `board: assigned -> ${item.to}`, action: 'board_update', caller: 'ui', ip: req.callerIp });
    ok(res, item);
  }));

  r.delete('/api/projects/:id', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    deleteProject(id);
    await writeAudit({ profile_id: null, item_id: id, item_label: `project: removed ${id}`, action: 'project_update', caller: 'ui', ip: req.callerIp });
    ok(res, { deleted: true });
  }));

  r.get('/api/worktrees', requireUiAuth, wrap(async (req, res) => {
    const project = req.query['project'] ? String(req.query['project']) : undefined;
    ok(res, await Promise.all(listWorktreeRecords(project ? { project } : {}).map(worktreeState)));
  }));

  r.delete('/api/worktrees/:id', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const out = await removeWorktree({ id: null, owner: true }, id, { force: req.query['force'] === 'true' });
    await writeAudit({ profile_id: null, item_id: id, item_label: 'worktree: owner removed', action: 'worktree_remove', caller: 'ui', ip: req.callerIp });
    ok(res, out);
  }));

  r.get('/api/memory', requireUiAuth, wrap(async (req, res) => {
    const project = String(req.query['project'] ?? 'default');
    const query = req.query['q'] ? String(req.query['q']) : undefined;
    ok(res, { state: currentState(project), history: stateHistory(project, 10).map((h) => ({ version: h.version, title: h.title, author: h.author, created_at: h.created_at })), entries: listEntries(project, { limit: 50, query }) });
  }));

  r.put('/api/memory/state', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { project?: string; body?: string; summary?: string; expected_version?: number };
    const e = updateState(String(b.project ?? 'default'), 'owner', { body: String(b.body ?? ''), summary: b.summary, expected_version: Number(b.expected_version ?? 0) });
    await writeAudit({ profile_id: null, item_id: e.id, item_label: `memory: state v${e.version} (${e.project})`, action: 'memory_write', caller: 'ui', ip: req.callerIp });
    ok(res, e);
  }));

  r.post('/api/memory', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { project?: string; kind?: 'decision' | 'note'; title?: string; body?: string; tags?: string[] };
    const e = addEntry(String(b.project ?? 'default'), 'owner', { kind: b.kind ?? 'note', title: String(b.title ?? ''), body: b.body, tags: b.tags });
    await writeAudit({ profile_id: null, item_id: e.id, item_label: `memory: ${e.kind} (${e.project})`, action: 'memory_write', caller: 'ui', ip: req.callerIp });
    ok(res, e, 201);
  }));

  r.delete('/api/memory/:id', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    deleteEntry(id);
    await writeAudit({ profile_id: null, item_id: id, item_label: 'memory: owner deleted an entry', action: 'memory_write', caller: 'ui', ip: req.callerIp });
    ok(res, { deleted: true });
  }));

  r.get('/api/locks', requireUiAuth, wrap(async (req, res) => {
    const project = req.query['project'] ? String(req.query['project']) : undefined;
    ok(res, listLocks(project ? { project } : {}));
  }));

  r.delete('/api/locks/:id', requireUiAuth, wrap(async (req, res) => {
    const l = breakLock(String(req.params['id']));
    await writeAudit({ profile_id: null, item_id: l.id, item_label: `lock: owner broke ${l.path} (${l.holder})`, action: 'lock_release', caller: 'ui', ip: req.callerIp });
    ok(res, l);
  }));
}
