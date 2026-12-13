/**
 * Board storage and rules. Title, body and result are encrypted with the
 * vault key, like secrets, so the board is only readable while unlocked.
 *
 * Who sees what:
 *   an agent sees items it sent, items addressed to it or to any agent ('*'),
 *   and tasks it claimed. The owner (UI) sees everything.
 * Who may change what:
 *   claim     an open task addressed to you, to any agent, or to a skill you have
 *   handoff   the agent holding the claim (or the sender / owner) passes the task on
 *   done/failed/release   only the agent holding the claim
 *   cancel    the sender (or the owner), while the task is not finished
 */

import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import { getKey, onLock } from '../server/session.js';
import { encryptField, decryptField } from '../server/crypto.js';
import { listAgentKeys } from '../server/auth.js';
import { publish } from '../server/events.js';
import { ANY_AGENT, OWNER, LIMITS, SKILL_PREFIX } from './types.js';
import type { BoardItem, BoardKind, BoardStatus, Viewer } from './types.js';
import { projectFor, projectLead, DEFAULT_PROJECT } from '../work/projects.js';
import { acquireLocks, releaseLocks, releaseTaskLocks, normalizePath, LockConflictError } from '../work/locks.js';

export class BoardError extends Error {}

interface Row {
  id: string; kind: string; thread_id: string | null; from_id: string | null; from_name: string;
  to_name: string; status: string; claimed_by_id: string | null; claimed_by_name: string | null;
  payload: string; rev: number; created_at: number; updated_at: number;
  project_id: string | null; parent_id: string | null; areas: string | null;
}

interface Payload { title: string; body: string; result: string | null }

// ─── Change notification (for vaultf_board_wait) ────────────────────────────────────

const events = new EventEmitter();
events.setMaxListeners(0);
onLock(() => events.emit('lock'));

function nextRev(): number {
  const r = getDb().prepare(`SELECT COALESCE(MAX(rev), 0) AS m FROM board_items`).get() as { m: number };
  return r.m + 1;
}

export function currentRev(): number {
  return nextRev() - 1;
}

function changed(): void {
  events.emit('change');
  publish({ type: 'board', rev: currentRev() });
}

// ─── Row helpers ─────────────────────────────────────────────────────────────

function depsOf(id: string): Array<{ id: string; status: string }> {
  return getDb().prepare(`SELECT b.id, b.status FROM board_deps d JOIN board_items b ON b.id = d.depends_on WHERE d.task_id = ? ORDER BY b.created_at, b.rowid`)
    .all(id) as Array<{ id: string; status: string }>;
}

function toItem(r: Row): BoardItem {
  const p = JSON.parse(decryptField(r.payload, getKey())) as Payload;
  const deps = r.kind === 'task' ? depsOf(r.id) : [];
  return {
    id: r.id,
    kind: r.kind as BoardKind,
    thread_id: r.thread_id,
    from: r.from_name,
    to: r.to_name,
    status: r.status as BoardStatus,
    claimed_by: r.claimed_by_name,
    title: p.title,
    body: p.body,
    result: p.result,
    project: r.project_id ?? DEFAULT_PROJECT,
    parent_id: r.parent_id,
    depends_on: deps.map((d) => d.id),
    blocked_by: deps.filter((d) => d.status !== 'done').map((d) => d.id),
    areas: r.areas ? JSON.parse(r.areas) as string[] : [],
    rev: r.rev,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

function getRow(id: string): Row {
  const r = getDb().prepare(`SELECT * FROM board_items WHERE id = ?`).get(id) as Row | undefined;
  if (!r) throw new BoardError(`Board item "${id}" not found`);
  return r;
}

/** The skill addresses ("skill:images") this agent answers to. */
function skillAddresses(v: Viewer): string[] {
  return v.kind === 'agent' ? (v.skills ?? []).map((s) => SKILL_PREFIX + s) : [];
}

/** True when the item is addressed to this agent: by name, to anyone, or to one of its skills. */
function addressedTo(v: Viewer & { kind: 'agent' }, toName: string): boolean {
  return toName === ANY_AGENT
    || toName.toLowerCase() === v.name.toLowerCase()
    || skillAddresses(v).includes(toName.toLowerCase());
}

function visibleTo(v: Viewer, r: Row): boolean {
  if (v.kind === 'owner') return true;
  if (r.from_id === v.id || r.claimed_by_id === v.id || addressedTo(v, r.to_name)) return true;
  // A project's lead sees everything in its project
  return projectLead(r.project_id)?.id === v.id;
}

/** SQL for "addressed to me" (name, any agent, or one of my skills). */
function addressedSql(v: Viewer & { kind: 'agent' }): { sql: string; params: unknown[] } {
  const skills = skillAddresses(v);
  return {
    sql: `(to_name = '${ANY_AGENT}' OR to_name = ? COLLATE NOCASE${skills.length ? ` OR to_name IN (${skills.map(() => '?').join(', ')})` : ''})`,
    params: [v.name, ...skills],
  };
}

/** SQL filter matching visibleTo, for listing. */
function visibilitySql(v: Viewer): { sql: string; params: unknown[] } {
  if (v.kind === 'owner') return { sql: '1 = 1', params: [] };
  const a = addressedSql(v);
  const led = `COALESCE(project_id, '${DEFAULT_PROJECT}') IN (SELECT id FROM projects WHERE lead_agent_id = ?)`;
  return { sql: `(from_id = ? OR claimed_by_id = ? OR ${a.sql} OR ${led})`, params: [v.id, v.id, ...a.params, v.id] };
}

function viewerName(v: Viewer): string {
  return v.kind === 'owner' ? OWNER : v.name;
}

function clip(s: string, max: number, what: string): string {
  if (s.length > max) throw new BoardError(`${what} is too long (${s.length} characters, at most ${max})`);
  return s;
}

export interface BoardAgent {
  name: string;
  skills: string[];
  about: string;
  client: string | null;
  /** Made a call in the last 5 minutes. */
  online: boolean;
  last_seen_at: number | null;
  last_used_at: number | null;
}

/** An agent counts as online when it made a call this recently. */
const ONLINE_MS = 5 * 60_000;

/** Active agents that can be addressed by name, with what they are good at. */
export function boardAgents(): BoardAgent[] {
  const now = Date.now();
  return listAgentKeys()
    .filter((a) => a.revoked_at === null)
    .map((a) => ({
      name: a.name, skills: a.skills, about: a.about, client: a.client,
      online: a.last_seen_at !== null && now - a.last_seen_at < ONLINE_MS,
      last_seen_at: a.last_seen_at, last_used_at: a.last_used_at,
    }));
}

/** Skills of an agent key, for its Viewer. */
export function agentSkills(agentId: string): string[] {
  return listAgentKeys().find((a) => a.id === agentId)?.skills ?? [];
}

function resolveRecipient(to: string): string {
  const t = to.trim();
  if (!t || t === ANY_AGENT || t.toLowerCase() === 'any') return ANY_AGENT;
  if (t.toLowerCase() === OWNER) return OWNER;
  if (t.toLowerCase().startsWith(SKILL_PREFIX)) {
    const skill = t.slice(SKILL_PREFIX.length).trim().toLowerCase().replace(/\s+/g, '-');
    if (!/^[a-z0-9][a-z0-9._-]{0,39}$/.test(skill)) throw new BoardError(`"${t}" is not a valid skill address. Use skill:<name>, e.g. skill:images`);
    return SKILL_PREFIX + skill;
  }
  const match = boardAgents().find((a) => a.name.toLowerCase() === t.toLowerCase());
  if (!match) {
    const names = boardAgents().map((a) => a.name);
    throw new BoardError(`No active agent named "${t}". Use "*" for any agent, "owner" for the person, or one of: ${names.join(', ') || '(none)'}`);
  }
  return match.name;
}

// ─── Operations ──────────────────────────────────────────────────────────────

export interface PostInput {
  kind: BoardKind;
  to?: string;
  title?: string;
  body: string;
  reply_to?: string;
  /** Tasks only: project, task it was split from, tasks it waits for, paths/areas to lock. */
  project?: string;
  parent_id?: string;
  depends_on?: string[];
  areas?: string[];
}

export function postItem(v: Viewer, input: PostInput): BoardItem {
  const body = clip(input.body ?? '', input.kind === 'artifact' ? LIMITS.artifact : LIMITS.body, 'body');
  let title = clip((input.title ?? '').trim(), LIMITS.title, 'title');
  if (input.kind === 'task' && !title) throw new BoardError('A task needs a title');
  if (input.kind === 'artifact' && !title) throw new BoardError('An artifact needs a title (its file name or what it is)');
  if (!title && !body.trim()) throw new BoardError('Write a title or a body');

  let threadId: string | null = null;
  let to: string;
  if (input.reply_to) {
    const parent = getRow(input.reply_to);
    if (!visibleTo(v, parent)) throw new BoardError(`Board item "${input.reply_to}" not found`);
    threadId = parent.thread_id ?? parent.id;
    if (input.to) {
      to = resolveRecipient(input.to);
    } else {
      // Default: answer the other side of the parent
      const me = viewerName(v).toLowerCase();
      const other = parent.from_name.toLowerCase() === me
        ? (parent.claimed_by_name ?? parent.to_name)
        : parent.from_name;
      to = other;
    }
    if (!title) title = `Re: ${(JSON.parse(decryptField(parent.payload, getKey())) as Payload).title}`.slice(0, LIMITS.title);
  } else {
    to = resolveRecipient(input.to ?? ANY_AGENT);
  }

  // Work splitting: only tasks carry a project, a parent, dependencies and areas
  const isTask = input.kind === 'task';
  const extras = input.depends_on?.length || input.areas?.length || input.parent_id;
  if (!isTask && extras) throw new BoardError('depends_on, areas and parent_id are for tasks');
  let parentRow: Row | null = null;
  if (input.parent_id) {
    parentRow = getRow(input.parent_id);
    if (!visibleTo(v, parentRow) || parentRow.kind !== 'task') throw new BoardError(`Parent task "${input.parent_id}" not found`);
  }
  let project: string | null = null;
  try {
    project = input.project ? projectFor(input.project) : (parentRow?.project_id ?? (threadId ? getRow(threadId).project_id : null));
  } catch (e) { throw new BoardError(e instanceof Error ? e.message : 'Unknown project'); }
  const deps = [...new Set(input.depends_on ?? [])];
  if (deps.length > LIMITS.maxDeps) throw new BoardError(`At most ${LIMITS.maxDeps} dependencies`);
  for (const d of deps) {
    let r: Row;
    try { r = getRow(d); } catch { throw new BoardError(`depends_on: task "${d}" not found`); }
    if (r.kind !== 'task' || !visibleTo(v, r)) throw new BoardError(`depends_on: task "${d}" not found`);
  }
  const areas = (input.areas ?? []).map((a) => {
    try { return normalizePath(a).path; } catch (e) { throw new BoardError(e instanceof Error ? e.message : 'Bad area'); }
  });
  if (areas.length > LIMITS.maxAreas) throw new BoardError(`At most ${LIMITS.maxAreas} areas`);

  const id = randomBytes(8).toString('hex');
  const now = Date.now();
  const payload = encryptField(JSON.stringify({ title, body, result: null } satisfies Payload), getKey());
  const db = getDb();
  db.transaction(() => {
    db.prepare(`
      INSERT INTO board_items (id, kind, thread_id, from_id, from_name, to_name, status, payload, rev, created_at, updated_at, project_id, parent_id, areas)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, input.kind, threadId, v.kind === 'agent' ? v.id : null, viewerName(v), to,
      isTask ? 'open' : 'posted', payload, nextRev(), now, now, project, input.parent_id ?? null, areas.length ? JSON.stringify([...new Set(areas)]) : null);
    const dep = db.prepare(`INSERT OR IGNORE INTO board_deps (task_id, depends_on) VALUES (?, ?)`);
    for (const d of deps) dep.run(id, d);
  })();
  changed();
  const item = toItem(getRow(id));
  if (item.kind === 'task' && item.to === OWNER && v.kind === 'agent') {
    // A task for the person: same desktop notification as other approvals
    publish({ type: 'approval', kind: 'board_task', id: item.id, agent: v.name, title: item.title, detail: 'left you a task on the agent board' });
  }
  return item;
}

export interface ListInput {
  /** inbox: addressed to me or to any agent. sent: posted by me. all: both. */
  box?: 'inbox' | 'sent' | 'all';
  kind?: BoardKind;
  status?: BoardStatus | 'active';
  since_rev?: number;
  thread_id?: string;
  /** Only this project. */
  project?: string;
  limit?: number;
}

export function listItems(v: Viewer, input: ListInput = {}): BoardItem[] {
  const vis = visibilitySql(v);
  const where = [vis.sql];
  const params = [...vis.params];
  if (v.kind === 'agent' && input.box === 'inbox') {
    const a = addressedSql(v);
    where.push(`(from_id IS NOT ? AND (${a.sql} OR claimed_by_id = ?))`);
    params.push(v.id, ...a.params, v.id);
  } else if (v.kind === 'agent' && input.box === 'sent') {
    where.push('from_id = ?'); params.push(v.id);
  }
  if (input.kind) { where.push('kind = ?'); params.push(input.kind); }
  if (input.status === 'active') where.push(`status IN ('open', 'claimed', 'review', 'posted')`);
  else if (input.status) { where.push('status = ?'); params.push(input.status); }
  if (input.since_rev !== undefined) { where.push('rev > ?'); params.push(input.since_rev); }
  if (input.thread_id) { where.push('(id = ? OR thread_id = ?)'); params.push(input.thread_id, input.thread_id); }
  if (input.project) {
    let pid: string;
    try { pid = projectFor(input.project); } catch (e) { throw new BoardError(e instanceof Error ? e.message : 'Unknown project'); }
    if (pid === DEFAULT_PROJECT) where.push(`(project_id IS NULL OR project_id = '${DEFAULT_PROJECT}')`);
    else { where.push('project_id = ?'); params.push(pid); }
  }
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 200);
  // With since_rev, oldest change first so a poller can walk forward;
  // otherwise newest first.
  const order = input.since_rev !== undefined || input.thread_id ? 'rev ASC' : 'rev DESC';
  const rows = getDb().prepare(`SELECT * FROM board_items WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ?`)
    .all(...params, limit) as Row[];
  return rows.map(toItem);
}

export function getItem(v: Viewer, id: string): { item: BoardItem; thread: BoardItem[] } {
  const r = getRow(id);
  if (!visibleTo(v, r)) throw new BoardError(`Board item "${id}" not found`);
  const root = r.thread_id ?? r.id;
  // Whoever can see a task sees its whole thread: handoff notes, artifacts and
  // replies between earlier holders are the context the next agent needs.
  let rootVisible = root === r.id;
  if (!rootVisible) { try { rootVisible = visibleTo(v, getRow(root)); } catch { rootVisible = false; } }
  const thread = listItems(rootVisible ? { kind: 'owner' } : v, { thread_id: root, limit: 200 }).filter((i) => i.id !== r.id);
  return { item: toItem(r), thread };
}

export function claimItem(v: Viewer & { kind: 'agent' }, id: string): BoardItem {
  const r = getRow(id);
  if (!visibleTo(v, r)) throw new BoardError(`Board item "${id}" not found`);
  if (r.kind !== 'task') throw new BoardError('Only tasks can be claimed');
  if (r.to_name === OWNER) throw new BoardError('This task is addressed to the owner, not to an agent');
  if (!addressedTo(v, r.to_name)) {
    throw new BoardError(r.to_name.startsWith(SKILL_PREFIX)
      ? `This task is for agents with the skill "${r.to_name.slice(SKILL_PREFIX.length)}". Add it with vaultf_board_profile if you have it.`
      : `This task is addressed to "${r.to_name}"`);
  }
  if (r.status === 'claimed' && r.claimed_by_id === v.id) return toItem(r);
  // Dependencies first: a task waits until everything it depends on is done
  const waiting = depsOf(id).filter((d) => d.status !== 'done');
  if (waiting.length) {
    throw new BoardError(`Task is blocked: it depends on ${waiting.map((d) => `${d.id} (${d.status})`).join(', ')}. Pick another task or wait for those to be done.`);
  }
  // Areas: lock them for this task, all or nothing, before taking the claim
  const areas = r.areas ? JSON.parse(r.areas) as string[] : [];
  const holder = { id: v.id, name: v.name };
  if (areas.length && r.status === 'open') {
    try {
      acquireLocks(holder, { project: r.project_id ?? undefined, paths: areas, task_id: id, reason: `task ${id}` });
    } catch (e) {
      if (e instanceof LockConflictError) throw new BoardError(`Cannot claim yet: ${e.message}`);
      throw new BoardError(e instanceof Error ? e.message : 'Could not lock the task areas');
    }
  }
  // Atomic: only one agent wins an open task
  const res = getDb().prepare(`
    UPDATE board_items SET status = 'claimed', claimed_by_id = ?, claimed_by_name = ?, rev = ?, updated_at = ?
    WHERE id = ? AND status = 'open'
  `).run(v.id, v.name, nextRev(), Date.now(), id);
  if (res.changes === 0) {
    if (areas.length) releaseLocks(holder, { task_id: id });
    const now = getRow(id);
    if (now.claimed_by_id === v.id && now.status === 'claimed') return toItem(now);
    throw new BoardError(`Task is ${now.status}${now.claimed_by_name ? ` by ${now.claimed_by_name}` : ''}, not open`);
  }
  changed();
  return toItem(getRow(id));
}

export type UpdateAction = 'done' | 'failed' | 'release' | 'cancel';

/**
 * Pass a task to someone else with your notes. Allowed for the agent holding
 * the claim, or the sender / owner while nobody holds it. The task goes back
 * to "open", addressed to the new recipient, and the notes join its thread
 * as a note, so whoever picks it up reads the history in one place.
 */
export function handoffItem(v: Viewer, id: string, to: string, notes: string): { task: BoardItem; note: BoardItem } {
  const r = getRow(id);
  if (!visibleTo(v, r)) throw new BoardError(`Board item "${id}" not found`);
  if (r.kind !== 'task') throw new BoardError('Only tasks can be handed off');
  if (r.status !== 'open' && r.status !== 'claimed') throw new BoardError(`Task is already ${r.status}`);
  const holder = v.kind === 'agent' && r.status === 'claimed' && r.claimed_by_id === v.id;
  const sender = v.kind === 'owner' || (v.kind === 'agent' && r.from_id === v.id);
  if (!holder && !(sender && r.status === 'open') && v.kind !== 'owner') {
    throw new BoardError(r.status === 'claimed' ? `Only ${r.claimed_by_name} can hand this task off` : 'Claim the task first, or ask the agent that posted it');
  }
  const target = resolveRecipient(to);
  if (target === OWNER) throw new BoardError('Hand tasks to an agent, a skill or "*". To ask the owner, post a note with reply_to instead.');
  if (!notes.trim()) throw new BoardError('Write handoff notes: what is done, what is left, where the files are');
  clip(notes, LIMITS.body, 'handoff notes');

  // Notes first, while the sender can still see the task
  const note = postItem(v, { kind: 'note', reply_to: id, to: target, title: `Handoff: ${(JSON.parse(decryptField(r.payload, getKey())) as Payload).title}`.slice(0, LIMITS.title), body: notes });
  getDb().prepare(`
    UPDATE board_items SET status = 'open', to_name = ?, claimed_by_id = NULL, claimed_by_name = NULL, rev = ?, updated_at = ?
    WHERE id = ?
  `).run(target, nextRev(), Date.now(), id);
  releaseTaskLocks(id);
  changed();
  return { task: toItem(getRow(id)), note };
}

export function updateItem(v: Viewer, id: string, action: UpdateAction, result?: string): BoardItem {
  const r = getRow(id);
  if (!visibleTo(v, r)) throw new BoardError(`Board item "${id}" not found`);
  if (r.kind !== 'task') throw new BoardError('Only tasks have a status');
  const payload = JSON.parse(decryptField(r.payload, getKey())) as Payload;
  if (result !== undefined) payload.result = clip(result, LIMITS.result, 'result');

  let status: BoardStatus;
  let claimId = r.claimed_by_id;
  let claimName = r.claimed_by_name;
  if (action === 'done' || action === 'failed' || action === 'release') {
    if (v.kind !== 'agent' || r.claimed_by_id !== v.id || r.status !== 'claimed') {
      throw new BoardError(r.status === 'claimed' ? `Only ${r.claimed_by_name} can finish this task` : `Claim the task first (it is ${r.status})`);
    }
    status = action === 'release' ? 'open' : action;
    if (action === 'release') { claimId = null; claimName = null; }
    // A project with a lead: finished work waits for the lead's review
    // (the lead's own tasks do not)
    const lead = action === 'done' ? projectLead(r.project_id) : null;
    if (lead && lead.id !== v.id) status = 'review';
  } else {
    const isSender = v.kind === 'owner' || r.from_id === v.id;
    if (!isSender) throw new BoardError('Only the agent that posted this task can cancel it');
    if (r.status === 'done' || r.status === 'failed' || r.status === 'cancelled') throw new BoardError(`Task is already ${r.status}`);
    status = 'cancelled';
  }

  getDb().prepare(`
    UPDATE board_items SET status = ?, claimed_by_id = ?, claimed_by_name = ?, payload = ?, rev = ?, updated_at = ?
    WHERE id = ?
  `).run(status, claimId, claimName, encryptField(JSON.stringify(payload), getKey()), nextRev(), Date.now(), id);
  // The task no longer needs its areas
  releaseTaskLocks(id);
  // Tasks waiting on this one change too (they may be ready now): bump them
  // so vaultf_board_wait shows them to their agents
  if (status === 'done' || status === 'failed' || status === 'cancelled') {
    const waiting = getDb().prepare(`SELECT task_id FROM board_deps WHERE depends_on = ?`).all(id) as Array<{ task_id: string }>;
    const bump = getDb().prepare(`UPDATE board_items SET rev = ? WHERE id = ?`);
    for (const w of waiting) bump.run(nextRev(), w.task_id);
  }
  changed();
  return toItem(getRow(id));
}

/** Owner only: remove an item and its replies. */
export function deleteItem(id: string): number {
  const r = getRow(id);
  const root = r.thread_id ?? r.id;
  const res = r.thread_id
    ? getDb().prepare(`DELETE FROM board_items WHERE id = ?`).run(id)
    : getDb().prepare(`DELETE FROM board_items WHERE id = ? OR thread_id = ?`).run(root, root);
  changed();
  return res.changes;
}

/** Owner only: remove finished tasks and notes older than `olderThanMs`. */
export function clearFinished(olderThanMs = 0): number {
  const cutoff = Date.now() - olderThanMs;
  const res = getDb().prepare(`
    DELETE FROM board_items WHERE updated_at <= ? AND status IN ('done', 'failed', 'cancelled', 'posted')
      AND NOT (status IN ('failed', 'cancelled') AND id IN (SELECT depends_on FROM board_deps))
  `).run(cutoff);
  if (res.changes) changed();
  return res.changes;
}

/**
 * Resolves with items changed after `sinceRev` that the viewer can see, as
 * soon as there are any, or with an empty list after `timeoutMs`.
 * Also returns early (empty) when the vault locks.
 */
export function waitForItems(v: Viewer, sinceRev: number, timeoutMs: number, input: Omit<ListInput, 'since_rev'> = {}): Promise<BoardItem[]> {
  const check = () => listItems(v, { ...input, since_rev: sinceRev });
  const first = check();
  if (first.length || timeoutMs <= 0) return Promise.resolve(first);
  return new Promise((resolveWait) => {
    let done = false;
    const finish = (items: BoardItem[]) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      events.off('change', onChange);
      events.off('lock', onLockEv);
      resolveWait(items);
    };
    const onChange = () => {
      try {
        const items = check();
        if (items.length) finish(items);
      } catch { finish([]); }
    };
    const onLockEv = () => finish([]);
    const timer = setTimeout(() => finish([]), timeoutMs);
    events.on('change', onChange);
    events.on('lock', onLockEv);
  });
}

// ─── Work splitting ──────────────────────────────────────────────────────────

export interface SplitTask {
  /** Short name for this subtask, so others in the same split can depend on it. */
  ref: string;
  title: string;
  body?: string;
  to?: string;
  /** refs of other subtasks in this split, or ids of existing tasks. */
  depends_on?: string[];
  areas?: string[];
}

/**
 * Breaks work into tasks in one go: each subtask can depend on others (by
 * ref) and name the areas it edits. Checked as a whole first (unknown refs,
 * cycles, bad recipients, bad paths), then posted in dependency order, so a
 * plan is either posted completely or not at all.
 */
export function splitWork(v: Viewer, input: { parent_id?: string; project?: string; tasks: SplitTask[] }): BoardItem[] {
  const tasks = input.tasks ?? [];
  if (!tasks.length) throw new BoardError('Give at least one task');
  if (tasks.length > 50) throw new BoardError('At most 50 tasks in one split');
  const refs = new Map<string, SplitTask>();
  for (const t of tasks) {
    const ref = String(t.ref ?? '').trim();
    if (!ref) throw new BoardError('Every task needs a ref (a short name, e.g. "api")');
    if (refs.has(ref)) throw new BoardError(`ref "${ref}" is used twice`);
    if (!String(t.title ?? '').trim()) throw new BoardError(`Task "${ref}" needs a title`);
    refs.set(ref, t);
    resolveRecipient(t.to ?? ANY_AGENT);
    for (const a of t.areas ?? []) { try { normalizePath(a); } catch (e) { throw new BoardError(`${ref}: ${e instanceof Error ? e.message : 'bad area'}`); } }
  }
  if (input.parent_id) {
    const p = getRow(input.parent_id);
    if (!visibleTo(v, p) || p.kind !== 'task') throw new BoardError(`Parent task "${input.parent_id}" not found`);
  }
  if (input.project) { try { projectFor(input.project); } catch (e) { throw new BoardError(e instanceof Error ? e.message : 'Unknown project'); } }
  // Order by dependencies (Kahn); anything left over is a cycle
  const order: string[] = [];
  const indeg = new Map<string, number>();
  for (const [ref, t] of refs) {
    let n = 0;
    for (const d of t.depends_on ?? []) {
      if (refs.has(d)) n++;
      else {
        let r: Row;
        try { r = getRow(d); } catch { throw new BoardError(`${ref}: depends_on "${d}" is neither a ref in this split nor a task id`); }
        if (r.kind !== 'task' || !visibleTo(v, r)) throw new BoardError(`${ref}: depends_on "${d}" is not a task you can see`);
      }
    }
    indeg.set(ref, n);
  }
  const queue = [...refs.keys()].filter((r) => indeg.get(r) === 0);
  while (queue.length) {
    const r = queue.shift()!;
    order.push(r);
    for (const [other, t] of refs) {
      if ((t.depends_on ?? []).includes(r)) {
        indeg.set(other, indeg.get(other)! - 1);
        if (indeg.get(other) === 0) queue.push(other);
      }
    }
  }
  if (order.length !== refs.size) {
    throw new BoardError(`Dependency cycle between: ${[...refs.keys()].filter((r) => !order.includes(r)).join(', ')}`);
  }
  const ids = new Map<string, string>();
  const out: BoardItem[] = [];
  for (const ref of order) {
    const t = refs.get(ref)!;
    const item = postItem(v, {
      kind: 'task', title: t.title, body: t.body ?? '', to: t.to ?? ANY_AGENT,
      ...(input.project ? { project: input.project } : {}),
      ...(input.parent_id ? { parent_id: input.parent_id } : {}),
      depends_on: (t.depends_on ?? []).map((d) => ids.get(d) ?? d),
      areas: t.areas ?? [],
    });
    ids.set(ref, item.id);
    out.push(item);
  }
  // Return in the order given, with refs resolved
  return tasks.map((t) => out.find((o) => o.id === ids.get(t.ref))!);
}

// ─── Lead: review and assignment ─────────────────────────────────────────────

function isLeadOf(v: Viewer, r: Row): boolean {
  if (v.kind === 'owner') return true;
  return projectLead(r.project_id)?.id === v.id;
}

/**
 * The project's lead (or the owner) reviews a finished task. approve: it is
 * done (tasks waiting on it can start). changes: it goes back to the same
 * agent with the lead's notes in its thread.
 */
export function reviewItem(v: Viewer, id: string, verdict: 'approve' | 'changes', notes: string): BoardItem {
  const r = getRow(id);
  if (r.kind !== 'task') throw new BoardError('Only tasks are reviewed');
  if (!isLeadOf(v, r)) throw new BoardError('Only the project\'s lead (or the owner) can review tasks');
  if (r.status !== 'review') throw new BoardError(`Task is ${r.status}, not waiting for review`);
  const worker = r.claimed_by_name ?? r.to_name;
  if (verdict === 'changes' && !notes.trim()) throw new BoardError('Say what to change');
  const title = (JSON.parse(decryptField(r.payload, getKey())) as Payload).title;
  if (notes.trim()) {
    postItem(v.kind === 'owner' ? v : { ...v }, { kind: 'note', reply_to: id, to: worker, title: `${verdict === 'approve' ? 'Approved' : 'Changes requested'}: ${title}`.slice(0, LIMITS.title), body: clip(notes, LIMITS.body, 'notes') });
  }
  if (verdict === 'approve') {
    getDb().prepare(`UPDATE board_items SET status = 'done', rev = ?, updated_at = ? WHERE id = ?`).run(nextRev(), Date.now(), id);
    const waiting = getDb().prepare(`SELECT task_id FROM board_deps WHERE depends_on = ?`).all(id) as Array<{ task_id: string }>;
    const bump = getDb().prepare(`UPDATE board_items SET rev = ? WHERE id = ?`);
    for (const w of waiting) bump.run(nextRev(), w.task_id);
  } else {
    getDb().prepare(`UPDATE board_items SET status = 'open', to_name = ?, claimed_by_id = NULL, claimed_by_name = NULL, rev = ?, updated_at = ? WHERE id = ?`)
      .run(worker, nextRev(), Date.now(), id);
  }
  changed();
  return toItem(getRow(id));
}

/** The lead (or owner) points an open task at an agent or skill. */
export function assignItem(v: Viewer, id: string, to: string): BoardItem {
  const r = getRow(id);
  if (r.kind !== 'task') throw new BoardError('Only tasks are assigned');
  if (!isLeadOf(v, r) && !(v.kind === 'agent' && r.from_id === v.id)) throw new BoardError('Only the project\'s lead, the owner or the task\'s poster can assign it');
  if (r.status !== 'open') throw new BoardError(`Task is ${r.status}${r.claimed_by_name ? ` by ${r.claimed_by_name}` : ''}; only open tasks can be assigned`);
  const target = resolveRecipient(to);
  if (target === OWNER) throw new BoardError('Assign tasks to an agent, a skill or "*"');
  getDb().prepare(`UPDATE board_items SET to_name = ?, rev = ?, updated_at = ? WHERE id = ?`).run(target, nextRev(), Date.now(), id);
  changed();
  return toItem(getRow(id));
}

/** Lead's view of a project: every task in it, whatever it is addressed to. */
export function projectTasks(project: string): BoardItem[] {
  return listItems({ kind: 'owner' }, { kind: 'task', project, limit: 200 });
}
