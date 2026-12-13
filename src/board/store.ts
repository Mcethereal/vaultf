/**
 * Board storage and rules. Title, body and result are encrypted with the
 * vault key, like secrets, so the board is only readable while unlocked.
 *
 * Who sees what:
 *   an agent sees items it sent, items addressed to it or to any agent ('*'),
 *   and tasks it claimed. The owner (UI) sees everything.
 * Who may change what:
 *   claim     an open task addressed to you or to any agent
 *   done/failed/release   only the agent holding the claim
 *   cancel    the sender (or the owner), while the task is not finished
 */

import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import { getKey, onLock } from '../server/session.js';
import { encryptField, decryptField } from '../server/crypto.js';
import { listAgentKeys } from '../server/auth.js';
import { ANY_AGENT, OWNER, LIMITS } from './types.js';
import type { BoardItem, BoardKind, BoardStatus, Viewer } from './types.js';

export class BoardError extends Error {}

interface Row {
  id: string; kind: string; thread_id: string | null; from_id: string | null; from_name: string;
  to_name: string; status: string; claimed_by_id: string | null; claimed_by_name: string | null;
  payload: string; rev: number; created_at: number; updated_at: number;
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

// ─── Row helpers ─────────────────────────────────────────────────────────────

function toItem(r: Row): BoardItem {
  const p = JSON.parse(decryptField(r.payload, getKey())) as Payload;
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

function visibleTo(v: Viewer, r: Row): boolean {
  if (v.kind === 'owner') return true;
  return r.from_id === v.id
    || r.claimed_by_id === v.id
    || r.to_name === ANY_AGENT
    || r.to_name.toLowerCase() === v.name.toLowerCase();
}

/** SQL filter matching visibleTo, for listing. */
function visibilitySql(v: Viewer): { sql: string; params: unknown[] } {
  if (v.kind === 'owner') return { sql: '1 = 1', params: [] };
  return {
    sql: `(from_id = ? OR claimed_by_id = ? OR to_name = '${ANY_AGENT}' OR to_name = ? COLLATE NOCASE)`,
    params: [v.id, v.id, v.name],
  };
}

function viewerName(v: Viewer): string {
  return v.kind === 'owner' ? OWNER : v.name;
}

function clip(s: string, max: number, what: string): string {
  if (s.length > max) throw new BoardError(`${what} is too long (${s.length} characters, at most ${max})`);
  return s;
}

/** Active agents that can be addressed by name. */
export function boardAgents(): Array<{ name: string; last_used_at: number | null }> {
  return listAgentKeys()
    .filter((a) => a.revoked_at === null)
    .map((a) => ({ name: a.name, last_used_at: a.last_used_at }));
}

function resolveRecipient(to: string): string {
  const t = to.trim();
  if (!t || t === ANY_AGENT || t.toLowerCase() === 'any') return ANY_AGENT;
  if (t.toLowerCase() === OWNER) return OWNER;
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
}

export function postItem(v: Viewer, input: PostInput): BoardItem {
  const body = clip(input.body ?? '', LIMITS.body, 'body');
  let title = clip((input.title ?? '').trim(), LIMITS.title, 'title');
  if (input.kind === 'task' && !title) throw new BoardError('A task needs a title');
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

  const id = randomBytes(8).toString('hex');
  const now = Date.now();
  const payload = encryptField(JSON.stringify({ title, body, result: null } satisfies Payload), getKey());
  getDb().prepare(`
    INSERT INTO board_items (id, kind, thread_id, from_id, from_name, to_name, status, payload, rev, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.kind, threadId, v.kind === 'agent' ? v.id : null, viewerName(v), to,
    input.kind === 'task' ? 'open' : 'posted', payload, nextRev(), now, now);
  events.emit('change');
  return toItem(getRow(id));
}

export interface ListInput {
  /** inbox: addressed to me or to any agent. sent: posted by me. all: both. */
  box?: 'inbox' | 'sent' | 'all';
  kind?: BoardKind;
  status?: BoardStatus | 'active';
  since_rev?: number;
  thread_id?: string;
  limit?: number;
}

export function listItems(v: Viewer, input: ListInput = {}): BoardItem[] {
  const vis = visibilitySql(v);
  const where = [vis.sql];
  const params = [...vis.params];
  if (v.kind === 'agent' && input.box === 'inbox') {
    where.push(`(from_id IS NOT ? AND (to_name = '${ANY_AGENT}' OR to_name = ? COLLATE NOCASE OR claimed_by_id = ?))`);
    params.push(v.id, v.name, v.id);
  } else if (v.kind === 'agent' && input.box === 'sent') {
    where.push('from_id = ?'); params.push(v.id);
  }
  if (input.kind) { where.push('kind = ?'); params.push(input.kind); }
  if (input.status === 'active') where.push(`status IN ('open', 'claimed', 'posted')`);
  else if (input.status) { where.push('status = ?'); params.push(input.status); }
  if (input.since_rev !== undefined) { where.push('rev > ?'); params.push(input.since_rev); }
  if (input.thread_id) { where.push('(id = ? OR thread_id = ?)'); params.push(input.thread_id, input.thread_id); }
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
  const thread = listItems(v, { thread_id: root, limit: 200 }).filter((i) => i.id !== r.id);
  return { item: toItem(r), thread };
}

export function claimItem(v: Viewer & { kind: 'agent' }, id: string): BoardItem {
  const r = getRow(id);
  if (!visibleTo(v, r)) throw new BoardError(`Board item "${id}" not found`);
  if (r.kind !== 'task') throw new BoardError('Only tasks can be claimed');
  if (r.to_name === OWNER) throw new BoardError('This task is addressed to the owner, not to an agent');
  if (r.to_name !== ANY_AGENT && r.to_name.toLowerCase() !== v.name.toLowerCase()) {
    throw new BoardError(`This task is addressed to "${r.to_name}"`);
  }
  // Atomic: only one agent wins an open task
  const res = getDb().prepare(`
    UPDATE board_items SET status = 'claimed', claimed_by_id = ?, claimed_by_name = ?, rev = ?, updated_at = ?
    WHERE id = ? AND status = 'open'
  `).run(v.id, v.name, nextRev(), Date.now(), id);
  if (res.changes === 0) {
    const now = getRow(id);
    if (now.claimed_by_id === v.id && now.status === 'claimed') return toItem(now);
    throw new BoardError(`Task is ${now.status}${now.claimed_by_name ? ` by ${now.claimed_by_name}` : ''}, not open`);
  }
  events.emit('change');
  return toItem(getRow(id));
}

export type UpdateAction = 'done' | 'failed' | 'release' | 'cancel';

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
  events.emit('change');
  return toItem(getRow(id));
}

/** Owner only: remove an item and its replies. */
export function deleteItem(id: string): number {
  const r = getRow(id);
  const root = r.thread_id ?? r.id;
  const res = r.thread_id
    ? getDb().prepare(`DELETE FROM board_items WHERE id = ?`).run(id)
    : getDb().prepare(`DELETE FROM board_items WHERE id = ? OR thread_id = ?`).run(root, root);
  events.emit('change');
  return res.changes;
}

/** Owner only: remove finished tasks and notes older than `olderThanMs`. */
export function clearFinished(olderThanMs = 0): number {
  const cutoff = Date.now() - olderThanMs;
  const res = getDb().prepare(`
    DELETE FROM board_items WHERE updated_at <= ? AND status IN ('done', 'failed', 'cancelled', 'posted')
  `).run(cutoff);
  if (res.changes) events.emit('change');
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
