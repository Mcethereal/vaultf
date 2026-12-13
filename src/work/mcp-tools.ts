/**
 * MCP tools for projects and file/area locks.
 */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { isLocked } from '../server/session.js';
import { verifyAgentToken } from '../server/auth.js';
import type { AgentClaims } from '../server/auth.js';
import { writeAudit } from '../server/audit.js';
import { WorkError, createProject, listProjects } from './projects.js';
import { LOCK_LIMITS, acquireLocksWaiting, findConflicts, listLocks, releaseLocks, renewLocks } from './locks.js';
import type { Lock } from './locks.js';
import { createWorktree, listWorktreeRecords, removeWorktree, worktreeState } from './worktrees.js';
import type { WorktreeState } from './worktrees.js';

function text(t: string, isError = false) {
  return { content: [{ type: 'text' as const, text: t }], ...(isError ? { isError: true } : {}) };
}
function json(data: unknown) { return text(JSON.stringify(data, null, 2)); }

async function auth(token: string): Promise<AgentClaims | ReturnType<typeof text>> {
  if (isLocked()) return text('Error: Vault is locked. Owner must unlock the vault first (open the VaultF UI and enter the passphrase).', true);
  try { return await verifyAgentToken(token); } catch { return text('Error: Invalid or expired token — call authenticate again.', true); }
}

function fail(e: unknown) {
  return text(`Error: ${e instanceof WorkError ? e.message : 'Request failed'}`, true);
}

const iso = (t: number) => new Date(t).toISOString();
const lockView = (l: Lock, me?: string) => ({
  id: l.id, project: l.project, path: l.path, holder: l.holder, ...(me ? { mine: l.holder_id === me } : {}),
  ...(l.task_id ? { task_id: l.task_id } : {}), ...(l.reason ? { reason: l.reason } : {}),
  acquired_at: iso(l.acquired_at), expires_at: iso(l.expires_at),
});

const PATHS_HELP = 'Paths relative to the project root: a file ("src/app.ts"), a folder and everything in it ("src/ui/"), a named area ("area:db-schema"), or "*" for the whole project.';

export const wtView = (w: WorktreeState) => ({
  id: w.id, project: w.project, agent: w.agent, ...(w.task_id ? { task_id: w.task_id } : {}),
  path: w.path, branch: w.branch, base: w.base, exists: w.exists, head: w.head,
  changed_files: w.changed_files, ahead: w.ahead, behind: w.behind, created_at: iso(w.created_at),
});

export function registerWorkTools(server: McpServer): void {
  server.tool(
    'vaultf_worktree_create',
    [
      'Get your own git worktree of a project: a separate checkout on its own branch (vaultf/<you>/<task>), next to the main checkout, so you never share files, the index or uncommitted changes with another agent.',
      'Pass task_id to tie it to a board task (asking again returns the same worktree). Work and commit there; the branch keeps your commits for the owner or lead to review and merge.',
      'The project needs a repo_path (vaultf_project_create).',
    ].join(' '),
    {
      scoped_token: z.string(),
      project: z.string().optional().describe('Project id (default "default").'),
      task_id: z.string().optional(),
      base: z.string().optional().describe('Branch or commit to start from. Default: the branch checked out in the main checkout.'),
    },
    async ({ scoped_token, project, task_id, base }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const { worktree, created } = await createWorktree({ id: c.agent_id, name: c.agent_name }, { project, task_id, base });
        if (created) await writeAudit({ profile_id: null, item_id: worktree.id, item_label: `worktree: ${worktree.branch}`, action: 'worktree_create', caller: c.agent_name, ip: '127.0.0.1' });
        return json({ created, worktree: wtView(worktree), next: `Work in ${worktree.path} (cd there). Commit on ${worktree.branch}; do not push or merge unless the task says so.` });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_worktree_list',
    'List agent worktrees with their branch, uncommitted changes and commits ahead/behind their base. Filter by project, task, or only yours.',
    {
      scoped_token: z.string(),
      project: z.string().optional(),
      task_id: z.string().optional(),
      mine: z.boolean().optional(),
    },
    async ({ scoped_token, project, task_id, mine }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const list = listWorktreeRecords({ ...(project ? { project } : {}), ...(task_id ? { task_id } : {}), ...(mine ? { agent_id: c.agent_id } : {}) });
        return json({ worktrees: (await Promise.all(list.map(worktreeState))).map(wtView) });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_worktree_remove',
    'Remove one of your worktrees once its work is committed (and merged, or no longer needed). Refuses uncommitted changes unless force. Keeps the branch unless delete_branch, which only deletes it if it is merged.',
    {
      scoped_token: z.string(),
      id: z.string(),
      force: z.boolean().optional(),
      delete_branch: z.boolean().optional(),
    },
    async ({ scoped_token, id, force, delete_branch }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const r = await removeWorktree({ id: c.agent_id }, id, { force, delete_branch });
        await writeAudit({ profile_id: null, item_id: id, item_label: `worktree: removed${r.branch_deleted ? ' + branch' : ''}`, action: 'worktree_remove', caller: c.agent_name, ip: '127.0.0.1' });
        return json(r);
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_project_list',
    'List the projects agents work on together through VaultF (usually one per git repository). Tasks, locks and shared memory belong to a project; "default" always exists.',
    { scoped_token: z.string() },
    async ({ scoped_token }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      return json(listProjects().map((p) => ({ id: p.id, name: p.name, repo_path: p.repo_path })));
    },
  );

  server.tool(
    'vaultf_project_create',
    'Create a project (or set its repo_path if it exists). Use one project per repository, named after it, so locks and tasks in different repositories never block each other.',
    {
      scoped_token: z.string(),
      name: z.string().max(80).describe('e.g. "vaultf" or "website".'),
      repo_path: z.string().max(500).optional().describe('Absolute path of the main git checkout on this PC, e.g. "D:\\\\Vault_F".'),
    },
    async ({ scoped_token, name, repo_path }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const p = createProject({ name, ...(repo_path !== undefined ? { repo_path } : {}) }, c.agent_name);
        await writeAudit({ profile_id: null, item_id: p.id, item_label: `project: ${p.id}`, action: 'project_update', caller: c.agent_name, ip: '127.0.0.1' });
        return json({ id: p.id, name: p.name, repo_path: p.repo_path });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_lock_acquire',
    [
      'Lock files, folders or areas of a project before you edit them, so no other agent edits the same thing at the same time.',
      'All or nothing: if any path overlaps another agent\'s lock you get none, plus who holds what and until when.',
      `A lock is a lease: it ends by itself after ttl_minutes (default ${LOCK_LIMITS.defaultTtlMin}) unless you renew it with vaultf_lock_renew. Release it with vaultf_lock_release when you are done.`,
      'Tasks with areas lock them for you when you claim them. Your own locks never block you.',
    ].join(' '),
    {
      scoped_token: z.string(),
      paths: z.array(z.string()).min(1).max(LOCK_LIMITS.maxPaths).describe(PATHS_HELP),
      project: z.string().optional().describe('Project id (default "default").'),
      ttl_minutes: z.number().min(1).max(LOCK_LIMITS.maxTtlMin).optional(),
      reason: z.string().max(200).optional().describe('What you are doing, for the others.'),
      task_id: z.string().optional().describe('Board task this is for: the lock goes away when the task ends.'),
      wait_seconds: z.number().int().min(0).max(LOCK_LIMITS.maxWaitSeconds).optional().describe('Wait up to this long for the paths to be free.'),
    },
    async ({ scoped_token, paths, project, ttl_minutes, reason, task_id, wait_seconds }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const locks = await acquireLocksWaiting({ id: c.agent_id, name: c.agent_name },
          { project, paths, ttl_minutes, reason, task_id }, (wait_seconds ?? 0) * 1000);
        await writeAudit({ profile_id: null, item_id: null, item_label: `lock: ${locks.map((l) => l.path).join(', ')}`.slice(0, 200), action: 'lock_acquire', caller: c.agent_name, ip: '127.0.0.1' });
        return json({ locked: locks.map((l) => lockView(l)) });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_lock_check',
    'Check whether any of these paths are locked by another agent, without locking them.',
    {
      scoped_token: z.string(),
      paths: z.array(z.string()).min(1).max(LOCK_LIMITS.maxPaths).describe(PATHS_HELP),
      project: z.string().optional(),
    },
    async ({ scoped_token, paths, project }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const conflicts = findConflicts(project ?? 'default', paths, c.agent_id);
        return json({ free: conflicts.length === 0, conflicts: conflicts.map((x) => ({ ...x, expires_at: iso(x.expires_at) })) });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_lock_renew',
    'Extend your locks (all of them, or these ids, or a task\'s) by ttl_minutes from now. Renew before they run out while you are still working.',
    {
      scoped_token: z.string(),
      lock_ids: z.array(z.string()).optional(),
      task_id: z.string().optional(),
      ttl_minutes: z.number().min(1).max(LOCK_LIMITS.maxTtlMin).optional(),
    },
    async ({ scoped_token, lock_ids, task_id, ttl_minutes }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const locks = renewLocks({ id: c.agent_id, name: c.agent_name }, { ids: lock_ids, task_id, ttl_minutes });
        return json({ renewed: locks.map((l) => lockView(l)) });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_lock_release',
    'Release your locks: by ids, by paths, for a task, or all: true.',
    {
      scoped_token: z.string(),
      lock_ids: z.array(z.string()).optional(),
      paths: z.array(z.string()).optional(),
      project: z.string().optional(),
      task_id: z.string().optional(),
      all: z.boolean().optional(),
    },
    async ({ scoped_token, lock_ids, paths, project, task_id, all }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const n = releaseLocks({ id: c.agent_id, name: c.agent_name }, { ids: lock_ids, paths, project, task_id, all });
        if (n) await writeAudit({ profile_id: null, item_id: null, item_label: `lock: released ${n}`, action: 'lock_release', caller: c.agent_name, ip: '127.0.0.1' });
        return json({ released: n });
      } catch (e) { return fail(e); }
    },
  );

  server.tool(
    'vaultf_lock_list',
    'List current locks: who is editing what, for which task, until when. Filter by project, or only yours.',
    {
      scoped_token: z.string(),
      project: z.string().optional(),
      mine: z.boolean().optional(),
    },
    async ({ scoped_token, project, mine }) => {
      const c = await auth(scoped_token); if ('content' in c) return c;
      try {
        const locks = listLocks({ ...(project ? { project } : {}), ...(mine ? { holder_id: c.agent_id } : {}) });
        return json({ locks: locks.map((l) => lockView(l, c.agent_id)) });
      } catch (e) { return fail(e); }
    },
  );
}
