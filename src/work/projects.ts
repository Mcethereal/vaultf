/**
 * Projects: what agents work on together (usually one git repository).
 * Tasks, locks, worktrees and shared memory all belong to a project, so two
 * repositories never block each other. "default" always exists.
 */
import { getDb } from '../server/db.js';
import { publish } from '../server/events.js';

export const DEFAULT_PROJECT = 'default';

export class WorkError extends Error {}

export interface Project {
  id: string;
  name: string;
  /** Local path of the project's main git checkout, if known (for worktrees). */
  repo_path: string | null;
  /** Agent key id of the project's lead (plans, assigns, reviews), or null. */
  lead_agent_id: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
}

const ID_RE = /^[a-z0-9][a-z0-9._-]{0,47}$/;

export function projectId(name: string): string {
  const id = name.trim().toLowerCase().replace(/[\s/\\]+/g, '-').replace(/[^a-z0-9._-]/g, '');
  if (!ID_RE.test(id)) throw new WorkError(`"${name}" is not a usable project name (letters, digits, ".", "_", "-")`);
  return id;
}

function ensureDefault(): void {
  const now = Date.now();
  getDb().prepare(`INSERT OR IGNORE INTO projects (id, name, repo_path, created_by, created_at, updated_at) VALUES (?, 'Default', NULL, 'vaultf', ?, ?)`)
    .run(DEFAULT_PROJECT, now, now);
}

export function listProjects(): Project[] {
  ensureDefault();
  return getDb().prepare(`SELECT * FROM projects ORDER BY CASE id WHEN 'default' THEN 1 ELSE 0 END, name`).all() as Project[];
}

export function getProject(idOrName: string | undefined | null): Project {
  ensureDefault();
  const id = idOrName ? projectId(idOrName) : DEFAULT_PROJECT;
  const p = getDb().prepare(`SELECT * FROM projects WHERE id = ?`).get(id) as Project | undefined;
  if (!p) {
    const names = listProjects().map((x) => x.id).join(', ');
    throw new WorkError(`No project "${idOrName}". Known projects: ${names}. Create one with vaultf_project_create.`);
  }
  return p;
}

/** Resolves a project for a call, or "default" when none is given. */
export function projectFor(name: string | undefined | null): string {
  return getProject(name).id;
}

export function createProject(input: { name: string; repo_path?: string | null }, by: string): Project {
  ensureDefault();
  const id = projectId(input.name);
  const now = Date.now();
  const exists = getDb().prepare(`SELECT id FROM projects WHERE id = ?`).get(id);
  if (exists) {
    if (input.repo_path !== undefined) {
      getDb().prepare(`UPDATE projects SET repo_path = ?, updated_at = ? WHERE id = ?`).run(input.repo_path || null, now, id);
      publish({ type: 'work' });
    }
    return getProject(id);
  }
  getDb().prepare(`INSERT INTO projects (id, name, repo_path, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(id, input.name.trim().slice(0, 80), input.repo_path || null, by, now, now);
  publish({ type: 'work' });
  return getProject(id);
}

/** The lead of a project, if it has one and the key is still active. */
export function projectLead(id: string | null | undefined): { id: string; name: string } | null {
  const p = getDb().prepare(`SELECT p.lead_agent_id AS id, k.name AS name FROM projects p JOIN agent_keys k ON k.id = p.lead_agent_id
    WHERE p.id = ? AND k.revoked_at IS NULL`).get(id ?? DEFAULT_PROJECT) as { id: string; name: string } | undefined;
  return p ?? null;
}

/** Owner only: make an agent the lead of a project, or remove the lead (null). */
export function setProjectLead(id: string, agentId: string | null): Project {
  const p = getProject(id);
  if (agentId) {
    const k = getDb().prepare(`SELECT id FROM agent_keys WHERE id = ? AND revoked_at IS NULL`).get(agentId);
    if (!k) throw new WorkError('Unknown or revoked agent');
  }
  getDb().prepare(`UPDATE projects SET lead_agent_id = ?, updated_at = ? WHERE id = ?`).run(agentId, Date.now(), p.id);
  publish({ type: 'work' });
  return getProject(p.id);
}

export function deleteProject(id: string): void {
  if (id === DEFAULT_PROJECT) throw new WorkError('The default project cannot be removed');
  getProject(id);
  getDb().prepare(`DELETE FROM projects WHERE id = ?`).run(id);
  publish({ type: 'work' });
}
