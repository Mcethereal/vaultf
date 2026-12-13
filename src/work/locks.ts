/**
 * File and area locks, so two agents never edit the same thing.
 *
 * A lock is a lease: it expires by itself unless its holder renews it, so a
 * crashed or forgetful agent cannot block the others for long. Locks are
 * per project and come in three shapes:
 *
 *   src/ui/app.ts      one file
 *   src/ui/            a folder and everything in it (ends with "/")
 *   area:billing       a named area that is not a path ("area:" prefix)
 *   *                  the whole project
 *
 * A file overlaps a folder that contains it; folders overlap when one holds
 * the other; areas only overlap the same area; "*" overlaps everything.
 * Paths compare case-insensitively (Windows), with "\" read as "/".
 *
 * Acquiring is all-or-nothing and atomic. An agent's own locks never block
 * it. Locks taken for a task go away when the task finishes, is released,
 * handed off or cancelled. A revoked agent's locks go away at once.
 */
import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import { publish } from '../server/events.js';
import { onLock } from '../server/session.js';
import { WorkError, projectFor } from './projects.js';

export const LOCK_LIMITS = {
  defaultTtlMin: 30,
  maxTtlMin: 240,
  maxPaths: 50,
  pathMax: 300,
  maxWaitSeconds: 120,
} as const;

export interface Lock {
  id: string;
  project: string;
  path: string;
  holder: string;
  holder_id: string;
  task_id: string | null;
  reason: string;
  acquired_at: number;
  expires_at: number;
}

interface Row {
  id: string; project_id: string; path: string; norm: string; holder_id: string; holder_name: string;
  task_id: string | null; reason: string; acquired_at: number; expires_at: number;
}

const events = new EventEmitter();
events.setMaxListeners(0);
onLock(() => events.emit('lock'));

function changed(): void {
  events.emit('change');
  publish({ type: 'work' });
}

// ─── Paths ───────────────────────────────────────────────────────────────────

/** Normal form used for comparing: lowercase, "/" separators, no "./", folders end with "/". */
export function normalizePath(raw: string): { path: string; norm: string } {
  let p = String(raw ?? '').trim().replace(/\\/g, '/');
  if (!p) throw new WorkError('Empty lock path');
  if (p.length > LOCK_LIMITS.pathMax) throw new WorkError(`Lock path too long: ${p.slice(0, 40)}...`);
  if (p === '*' || p === '/' || p === '.' || p === './') return { path: '*', norm: '*' };
  if (/^area:/i.test(p)) {
    const name = p.slice(5).trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._:/-]{0,80}$/.test(name)) throw new WorkError(`"${p}" is not a valid area name`);
    return { path: `area:${name}`, norm: `area:${name}` };
  }
  if (/^[a-z]:\//i.test(p) || p.startsWith('/')) throw new WorkError(`Use paths relative to the project root, not "${p}"`);
  p = p.replace(/\/{2,}/g, '/').replace(/^(\.\/)+/, '');
  if (p.split('/').some((s) => s === '..')) throw new WorkError(`".." is not allowed in lock paths ("${raw}")`);
  if (p.endsWith('/*') || p.endsWith('/**')) p = p.replace(/\*+$/, '');
  if (p.includes('*')) throw new WorkError(`Wildcards are only allowed as a whole folder ("src/ui/" or "src/ui/**"), not "${raw}"`);
  return { path: p, norm: p.toLowerCase() };
}

export function overlaps(a: string, b: string): boolean {
  if (a === '*' || b === '*') return true;
  const aArea = a.startsWith('area:');
  const bArea = b.startsWith('area:');
  if (aArea || bArea) return a === b;
  if (a === b) return true;
  if (a.endsWith('/') && b.startsWith(a)) return true;
  if (b.endsWith('/') && a.startsWith(b)) return true;
  return false;
}

// ─── Housekeeping ────────────────────────────────────────────────────────────

/** Drops expired leases and locks held by revoked agent keys. */
export function purgeLocks(): number {
  const now = Date.now();
  const res = getDb().prepare(`
    DELETE FROM locks WHERE expires_at <= ?
      OR holder_id NOT IN (SELECT id FROM agent_keys WHERE revoked_at IS NULL)
  `).run(now);
  if (res.changes) changed();
  return res.changes;
}

function toLock(r: Row): Lock {
  return {
    id: r.id, project: r.project_id, path: r.path, holder: r.holder_name, holder_id: r.holder_id,
    task_id: r.task_id, reason: r.reason, acquired_at: r.acquired_at, expires_at: r.expires_at,
  };
}

function ttlMs(minutes: number | undefined): number {
  const m = minutes ?? LOCK_LIMITS.defaultTtlMin;
  if (!Number.isFinite(m) || m < 1 || m > LOCK_LIMITS.maxTtlMin) throw new WorkError(`ttl_minutes must be 1-${LOCK_LIMITS.maxTtlMin}`);
  return Math.round(m * 60_000);
}

export function listLocks(filter: { project?: string; holder_id?: string; task_id?: string } = {}): Lock[] {
  purgeLocks();
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.project) { where.push('project_id = ?'); params.push(projectFor(filter.project)); }
  if (filter.holder_id) { where.push('holder_id = ?'); params.push(filter.holder_id); }
  if (filter.task_id) { where.push('task_id = ?'); params.push(filter.task_id); }
  const rows = getDb().prepare(`SELECT * FROM locks ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY project_id, norm`).all(...params) as Row[];
  return rows.map(toLock);
}

export interface Conflict { path: string; held: string; holder: string; task_id: string | null; reason: string; expires_at: number }

/** Locks held by someone else that overlap any of these paths. */
export function findConflicts(project: string, paths: string[], holderId: string | null): Conflict[] {
  purgeLocks();
  const proj = projectFor(project);
  const norms = paths.map((p) => normalizePath(p));
  const rows = getDb().prepare(`SELECT * FROM locks WHERE project_id = ?`).all(proj) as Row[];
  const out: Conflict[] = [];
  for (const n of norms) {
    for (const r of rows) {
      if (holderId && r.holder_id === holderId) continue;
      if (overlaps(n.norm, r.norm)) out.push({ path: n.path, held: r.path, holder: r.holder_name, task_id: r.task_id, reason: r.reason, expires_at: r.expires_at });
    }
  }
  return out;
}

export interface Holder { id: string; name: string }

export interface AcquireInput {
  project?: string | undefined;
  paths: string[];
  ttl_minutes?: number | undefined;
  reason?: string | undefined;
  task_id?: string | null | undefined;
}

export class LockConflictError extends WorkError {
  constructor(readonly conflicts: Conflict[]) {
    super(`Locked by someone else: ${conflicts.map((c) => `${c.path} (held as ${c.held} by ${c.holder}${c.reason ? `: ${c.reason}` : ''}, until ${new Date(c.expires_at).toISOString()})`).join('; ')}`);
  }
}

/**
 * Takes every path or none. Paths the holder already locks (same path) get
 * their lease extended instead. Throws LockConflictError on overlap.
 */
export function acquireLocks(h: Holder, input: AcquireInput): Lock[] {
  const project = projectFor(input.project);
  if (!Array.isArray(input.paths) || !input.paths.length) throw new WorkError('Give at least one path or area to lock');
  if (input.paths.length > LOCK_LIMITS.maxPaths) throw new WorkError(`At most ${LOCK_LIMITS.maxPaths} paths at once`);
  const ttl = ttlMs(input.ttl_minutes);
  const reason = String(input.reason ?? '').slice(0, 200);
  const wanted = [...new Map(input.paths.map((p) => normalizePath(p)).map((n) => [n.norm, n])).values()];
  const db = getDb();
  const tx = db.transaction(() => {
    const conflicts = findConflicts(project, wanted.map((w) => w.path), h.id);
    if (conflicts.length) throw new LockConflictError(conflicts);
    const now = Date.now();
    const ids: string[] = [];
    for (const w of wanted) {
      const mine = db.prepare(`SELECT id FROM locks WHERE project_id = ? AND norm = ? AND holder_id = ?`).get(project, w.norm, h.id) as { id: string } | undefined;
      if (mine) {
        db.prepare(`UPDATE locks SET expires_at = ?, reason = CASE WHEN ? = '' THEN reason ELSE ? END, task_id = COALESCE(?, task_id) WHERE id = ?`)
          .run(now + ttl, reason, reason, input.task_id ?? null, mine.id);
        ids.push(mine.id);
      } else {
        const id = `lk_${randomBytes(6).toString('hex')}`;
        db.prepare(`INSERT INTO locks (id, project_id, path, norm, holder_id, holder_name, task_id, reason, acquired_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(id, project, w.path, w.norm, h.id, h.name, input.task_id ?? null, reason, now, now + ttl);
        ids.push(id);
      }
    }
    return ids;
  });
  const ids = tx() as string[];
  changed();
  const byId = new Map(listLocks({ project }).map((l) => [l.id, l]));
  return ids.map((id) => byId.get(id)!).filter(Boolean);
}

/** Waits up to waitMs for the paths to free up, then acquires. */
export async function acquireLocksWaiting(h: Holder, input: AcquireInput, waitMs: number): Promise<Lock[]> {
  const deadline = Date.now() + Math.min(waitMs, LOCK_LIMITS.maxWaitSeconds * 1000);
  for (;;) {
    try {
      return acquireLocks(h, input);
    } catch (e) {
      if (!(e instanceof LockConflictError) || Date.now() >= deadline) throw e;
      // Next lease to run out, or any release, whichever comes first
      const nextExpiry = Math.min(...e.conflicts.map((c) => c.expires_at)) - Date.now() + 20;
      const wait = Math.max(50, Math.min(deadline - Date.now(), nextExpiry));
      const outcome = await new Promise<'change' | 'lock' | 'timeout'>((resolve) => {
        const done = (r: 'change' | 'lock' | 'timeout') => { clearTimeout(t); events.off('change', onChange); events.off('lock', onLk); resolve(r); };
        const onChange = () => done('change');
        const onLk = () => done('lock');
        const t = setTimeout(() => done('timeout'), wait);
        events.on('change', onChange);
        events.on('lock', onLk);
      });
      if (outcome === 'lock') throw new WorkError('Vault was locked while waiting');
    }
  }
}

/** Extends the holder's locks (all, or these ids / this task's). Returns what was renewed. */
export function renewLocks(h: Holder, opts: { ids?: string[] | undefined; task_id?: string | undefined; ttl_minutes?: number | undefined } = {}): Lock[] {
  purgeLocks();
  const ttl = ttlMs(opts.ttl_minutes);
  const mine = listLocks({ holder_id: h.id }).filter((l) =>
    (!opts.ids?.length || opts.ids.includes(l.id)) && (!opts.task_id || l.task_id === opts.task_id));
  const until = Date.now() + ttl;
  const stmt = getDb().prepare(`UPDATE locks SET expires_at = ? WHERE id = ?`);
  for (const l of mine) stmt.run(until, l.id);
  if (mine.length) changed();
  return mine.map((l) => ({ ...l, expires_at: until }));
}

/** Releases the holder's locks: by ids, by paths, by task, or all. */
export function releaseLocks(h: Holder, opts: { ids?: string[] | undefined; paths?: string[] | undefined; project?: string | undefined; task_id?: string | undefined; all?: boolean | undefined }): number {
  const mine = listLocks({ holder_id: h.id });
  const norms = opts.paths?.map((p) => normalizePath(p).norm);
  const project = opts.project ? projectFor(opts.project) : null;
  const targets = mine.filter((l) => {
    if (project && l.project !== project) return false;
    if (opts.all) return true;
    if (opts.ids?.includes(l.id)) return true;
    if (opts.task_id && l.task_id === opts.task_id) return true;
    if (norms && norms.includes(normalizePath(l.path).norm)) return true;
    return false;
  });
  if (!opts.all && !opts.ids?.length && !opts.paths?.length && !opts.task_id) throw new WorkError('Say what to release: ids, paths, task_id or all: true');
  const stmt = getDb().prepare(`DELETE FROM locks WHERE id = ?`);
  for (const l of targets) stmt.run(l.id);
  if (targets.length) changed();
  return targets.length;
}

/** Every lock taken for a task (whoever holds it): the task ended. */
export function releaseTaskLocks(taskId: string): number {
  const res = getDb().prepare(`DELETE FROM locks WHERE task_id = ?`).run(taskId);
  if (res.changes) changed();
  return res.changes;
}

/** Owner: break a lock. */
export function breakLock(id: string): Lock {
  const r = getDb().prepare(`SELECT * FROM locks WHERE id = ?`).get(id) as Row | undefined;
  if (!r) throw new WorkError(`Lock "${id}" not found`);
  getDb().prepare(`DELETE FROM locks WHERE id = ?`).run(id);
  changed();
  return toLock(r);
}
