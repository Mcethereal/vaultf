/**
 * Per-agent git worktrees, tied to tasks. Each agent works in its own
 * checkout of the project on its own branch, so parallel agents never share
 * a working tree, an index or uncommitted changes.
 *
 * Layout (next to the main checkout, so editors find it easily):
 *   <repo_path>/../<repo>.worktrees/<agent>-<task>      branch vaultf/<agent>/<task>
 * VAULTF_WORKTREES_DIR puts them somewhere else.
 *
 * Git runs with execFile (no shell). Branch names and folders are built from
 * the agent name and task id, never from free text; a base ref is checked
 * with `git check-ref-format` and must resolve to a commit.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import { publish } from '../server/events.js';
import { WorkError, getProject } from './projects.js';

export interface Worktree {
  id: string;
  project: string;
  agent: string;
  agent_id: string;
  task_id: string | null;
  branch: string;
  path: string;
  base: string;
  created_at: number;
}

export interface WorktreeState extends Worktree {
  exists: boolean;
  /** Files with uncommitted changes. */
  changed_files: number;
  /** Commits on the branch that are not on base. */
  ahead: number;
  /** Commits on base that are not on the branch. */
  behind: number;
  head: string | null;
}

interface Row {
  id: string; project_id: string; agent_id: string; agent_name: string; task_id: string | null;
  branch: string; path: string; base: string; created_at: number;
}

const GIT_TIMEOUT_MS = 60_000;

export function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolveP, reject) => {
    execFile('git', args, { cwd, timeout: GIT_TIMEOUT_MS, windowsHide: true, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
      (err, stdout, stderr) => {
        if (err) {
          const code = (err as NodeJS.ErrnoException).code;
          if (code === 'ENOENT') { reject(new WorkError('git is not installed or not on PATH')); return; }
          reject(new WorkError(`git ${args[0]} failed: ${(stderr || err.message).trim().split('\n').slice(-3).join(' ')}`.slice(0, 500)));
          return;
        }
        resolveP(stdout.trim());
      });
  });
}

function toWt(r: Row): Worktree {
  return { id: r.id, project: r.project_id, agent: r.agent_name, agent_id: r.agent_id, task_id: r.task_id, branch: r.branch, path: r.path, base: r.base, created_at: r.created_at };
}

function slug(s: string, max = 24): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max) || 'agent';
}

async function repoRoot(project: string): Promise<{ root: string; projectId: string }> {
  const p = getProject(project);
  if (!p.repo_path) throw new WorkError(`Project "${p.id}" has no repo_path. Set it with vaultf_project_create (name + repo_path), or in the VaultF dashboard.`);
  if (!existsSync(p.repo_path)) throw new WorkError(`repo_path "${p.repo_path}" does not exist on this PC`);
  const root = await git(p.repo_path, ['rev-parse', '--show-toplevel']).catch(() => { throw new WorkError(`"${p.repo_path}" is not a git repository`); });
  return { root: resolve(root), projectId: p.id };
}

function worktreesDir(root: string): string {
  const custom = process.env['VAULTF_WORKTREES_DIR'];
  return custom ? join(resolve(custom), basename(root)) : join(dirname(root), `${basename(root)}.worktrees`);
}

export function listWorktreeRecords(filter: { project?: string; agent_id?: string; task_id?: string } = {}): Worktree[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.project) { where.push('project_id = ?'); params.push(getProject(filter.project).id); }
  if (filter.agent_id) { where.push('agent_id = ?'); params.push(filter.agent_id); }
  if (filter.task_id) { where.push('task_id = ?'); params.push(filter.task_id); }
  return (getDb().prepare(`SELECT * FROM worktrees ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY created_at DESC`).all(...params) as Row[]).map(toWt);
}

export function getWorktree(id: string): Worktree {
  const r = getDb().prepare(`SELECT * FROM worktrees WHERE id = ?`).get(id) as Row | undefined;
  if (!r) throw new WorkError(`Worktree "${id}" not found`);
  return toWt(r);
}

export async function worktreeState(w: Worktree): Promise<WorktreeState> {
  const exists = existsSync(w.path);
  let changed = 0; let ahead = 0; let behind = 0; let head: string | null = null;
  if (exists) {
    try {
      const st = await git(w.path, ['status', '--porcelain']);
      changed = st ? st.split('\n').filter(Boolean).length : 0;
      head = await git(w.path, ['rev-parse', '--short', 'HEAD']);
      const counts = await git(w.path, ['rev-list', '--left-right', '--count', `${w.base}...HEAD`]);
      const [b, a] = counts.split(/\s+/).map((n) => Number(n));
      behind = b ?? 0; ahead = a ?? 0;
    } catch { /* base gone, or not a checkout any more */ }
  }
  return { ...w, exists, changed_files: changed, ahead, behind, head };
}

export interface CreateInput { project?: string | undefined; task_id?: string | undefined; base?: string | undefined }

/**
 * Creates (or returns the existing) worktree for this agent and task. One
 * worktree per agent per task; without a task, a fresh scratch branch.
 */
export async function createWorktree(agent: { id: string; name: string }, input: CreateInput): Promise<{ worktree: WorktreeState; created: boolean }> {
  const { root, projectId } = await repoRoot(input.project ?? 'default');
  if (input.task_id) {
    const existing = listWorktreeRecords({ project: projectId, agent_id: agent.id, task_id: input.task_id })[0];
    if (existing && existsSync(existing.path)) return { worktree: await worktreeState(existing), created: false };
    if (existing) getDb().prepare(`DELETE FROM worktrees WHERE id = ?`).run(existing.id);
  }
  // Base: what to branch from (default: the main checkout's current branch)
  let base = input.base?.trim() || await git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (base === 'HEAD') base = await git(root, ['rev-parse', 'HEAD']);
  if (!/^[A-Za-z0-9._/-]{1,200}$/.test(base) || base.startsWith('-')) throw new WorkError(`"${base}" is not a usable base branch`);
  await git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]).catch(() => { throw new WorkError(`Base "${base}" is not a branch or commit in ${root}`); });

  const tag = input.task_id ? slug(input.task_id, 16) : `work-${randomBytes(3).toString('hex')}`;
  const branch = `vaultf/${slug(agent.name)}/${tag}`;
  await git(root, ['check-ref-format', '--branch', branch]);
  const dir = worktreesDir(root);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${slug(agent.name)}-${tag}`);
  if (existsSync(path)) throw new WorkError(`Folder ${path} already exists. Remove it or ask the owner.`);

  const branchExists = await git(root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).then(() => true, () => false);
  // An earlier worktree for this task left its branch: continue on it
  await git(root, branchExists ? ['worktree', 'add', path, branch] : ['worktree', 'add', '-b', branch, path, base]);

  const id = `wt_${randomBytes(6).toString('hex')}`;
  getDb().prepare(`INSERT INTO worktrees (id, project_id, agent_id, agent_name, task_id, branch, path, base, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, projectId, agent.id, agent.name, input.task_id ?? null, branch, path, base, Date.now());
  publish({ type: 'work' });
  return { worktree: await worktreeState(getWorktree(id)), created: true };
}

/**
 * Removes a worktree folder. Refuses uncommitted changes unless force. The
 * branch stays (its commits are the work) unless delete_branch and it is
 * merged into its base.
 */
export async function removeWorktree(by: { id: string | null; owner?: boolean }, id: string, opts: { force?: boolean | undefined; delete_branch?: boolean | undefined } = {}): Promise<{ removed: boolean; branch_deleted: boolean }> {
  const w = getWorktree(id);
  if (!by.owner && w.agent_id !== by.id) throw new WorkError(`Worktree ${id} belongs to ${w.agent}`);
  const p = getProject(w.project);
  const root = p.repo_path ? await git(p.repo_path, ['rev-parse', '--show-toplevel']).catch(() => p.repo_path!) : dirname(w.path);
  if (existsSync(w.path)) {
    const st = await worktreeState(w);
    if (st.changed_files > 0 && !opts.force) {
      throw new WorkError(`${w.path} has ${st.changed_files} uncommitted change(s). Commit them, or pass force: true to throw them away.`);
    }
    await git(root, ['worktree', 'remove', ...(opts.force ? ['--force'] : []), w.path]);
  } else {
    await git(root, ['worktree', 'prune']).catch(() => undefined);
  }
  let deleted = false;
  if (opts.delete_branch) {
    // -d refuses unmerged branches: the agent's commits are never thrown away here
    await git(root, ['branch', '-d', w.branch]).then(() => { deleted = true; }, (e: unknown) => {
      throw new WorkError(`Folder removed, but the branch ${w.branch} was kept: ${e instanceof Error ? e.message : 'not merged'}`);
    }).finally(() => {
      getDb().prepare(`DELETE FROM worktrees WHERE id = ?`).run(id);
      publish({ type: 'work' });
    });
    return { removed: true, branch_deleted: deleted };
  }
  getDb().prepare(`DELETE FROM worktrees WHERE id = ?`).run(id);
  publish({ type: 'work' });
  return { removed: true, branch_deleted: false };
}
