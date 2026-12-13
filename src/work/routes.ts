/**
 * Owner UI routes for projects and locks.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from '../server/middleware.js';
import { writeAudit } from '../server/audit.js';
import { redactText } from '../shared/redact.js';
import { WorkError, createProject, deleteProject, listProjects } from './projects.js';
import { breakLock, listLocks } from './locks.js';

function ok<T>(res: Response, data: T, status = 200) { res.status(status).json({ ok: true, data }); }
function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      res.status(400).json({ ok: false, error: e instanceof WorkError ? e.message : redactText(e instanceof Error ? e.message : 'Request failed') });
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

  r.delete('/api/projects/:id', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    deleteProject(id);
    await writeAudit({ profile_id: null, item_id: id, item_label: `project: removed ${id}`, action: 'project_update', caller: 'ui', ip: req.callerIp });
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
