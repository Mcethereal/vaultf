/**
 * Shared project memory: what every agent should know before it starts and
 * leave behind when it stops.
 *
 *   state      one "current state" document per project (where things
 *              stand, what is next). Every update is kept as a version;
 *              updates name the version they replace, so two agents ending
 *              at once cannot overwrite each other silently.
 *   decision   an append-only record: what was decided and why.
 *   note       anything useful: gotchas, commands, where things live.
 *
 * Text is encrypted with the vault key, like the board.
 */
import { randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import { getKey } from '../server/session.js';
import { encryptField, decryptField } from '../server/crypto.js';
import { publish } from '../server/events.js';
import { WorkError, projectFor } from './projects.js';

export type MemoryKind = 'state' | 'decision' | 'note';

export const MEMORY_LIMITS = { title: 200, note: 20_000, state: 60_000, tags: 10, list: 50 } as const;

export interface MemoryEntry {
  id: string;
  project: string;
  kind: MemoryKind;
  title: string;
  body: string;
  tags: string[];
  author: string;
  /** state: version number (1, 2, ...). */
  version: number | null;
  created_at: number;
}

interface Row { id: string; project_id: string; kind: string; version: number | null; author: string; payload: string; created_at: number }
interface Payload { title: string; body: string; tags: string[] }

function toEntry(r: Row): MemoryEntry {
  const p = JSON.parse(decryptField(r.payload, getKey())) as Payload;
  return { id: r.id, project: r.project_id, kind: r.kind as MemoryKind, title: p.title, body: p.body, tags: p.tags, author: r.author, version: r.version, created_at: r.created_at };
}

function cleanTags(tags: unknown): string[] {
  if (tags === undefined || tags === null) return [];
  if (!Array.isArray(tags)) throw new WorkError('tags must be a list');
  return [...new Set(tags.map((t) => String(t).trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))].slice(0, MEMORY_LIMITS.tags);
}

function insert(project: string, kind: MemoryKind, version: number | null, author: string, p: Payload): MemoryEntry {
  const id = `mem_${randomBytes(6).toString('hex')}`;
  getDb().prepare(`INSERT INTO memory_entries (id, project_id, kind, version, author, payload, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(id, project, kind, version, author, encryptField(JSON.stringify(p), getKey()), Date.now());
  publish({ type: 'work' });
  return toEntry(getDb().prepare(`SELECT * FROM memory_entries WHERE id = ?`).get(id) as Row);
}

export function currentState(project: string): MemoryEntry | null {
  const r = getDb().prepare(`SELECT * FROM memory_entries WHERE project_id = ? AND kind = 'state' ORDER BY version DESC LIMIT 1`).get(projectFor(project)) as Row | undefined;
  return r ? toEntry(r) : null;
}

export function stateHistory(project: string, limit = 20): MemoryEntry[] {
  return (getDb().prepare(`SELECT * FROM memory_entries WHERE project_id = ? AND kind = 'state' ORDER BY version DESC LIMIT ?`).all(projectFor(project), limit) as Row[]).map(toEntry);
}

export class StateConflictError extends WorkError {
  constructor(readonly current: MemoryEntry) {
    super(`The state document changed since you read it: it is now version ${current.version} (by ${current.author}). Read it, merge your changes into it, and update again with expected_version ${current.version}.`);
  }
}

/**
 * Replaces the current state document. expected_version is the version you
 * read (0 when there was none); a mismatch throws StateConflictError.
 */
export function updateState(project: string, author: string, input: { body: string; summary?: string | undefined; expected_version: number }): MemoryEntry {
  const pid = projectFor(project);
  const body = String(input.body ?? '');
  if (!body.trim()) throw new WorkError('The state document cannot be empty');
  if (body.length > MEMORY_LIMITS.state) throw new WorkError(`State document too long (${body.length} characters, at most ${MEMORY_LIMITS.state})`);
  const db = getDb();
  return db.transaction(() => {
    const cur = currentState(pid);
    const curVersion = cur?.version ?? 0;
    if (input.expected_version !== curVersion) throw new StateConflictError(cur ?? { id: '', project: pid, kind: 'state', title: '', body: '', tags: [], author: '-', version: 0, created_at: 0 });
    return insert(pid, 'state', curVersion + 1, author, { title: String(input.summary ?? '').slice(0, MEMORY_LIMITS.title) || `Version ${curVersion + 1}`, body, tags: [] });
  })();
}

export function addEntry(project: string, author: string, input: { kind: 'decision' | 'note'; title: string; body?: string | undefined; tags?: unknown }): MemoryEntry {
  const pid = projectFor(project);
  if (input.kind !== 'decision' && input.kind !== 'note') throw new WorkError('kind must be "decision" or "note"');
  const title = String(input.title ?? '').trim();
  if (!title) throw new WorkError('A title is required');
  if (title.length > MEMORY_LIMITS.title) throw new WorkError(`Title too long (at most ${MEMORY_LIMITS.title})`);
  const body = String(input.body ?? '');
  if (body.length > MEMORY_LIMITS.note) throw new WorkError(`Too long (${body.length} characters, at most ${MEMORY_LIMITS.note})`);
  return insert(pid, input.kind, null, author, { title, body, tags: cleanTags(input.tags) });
}

export function listEntries(project: string, opts: { kind?: 'decision' | 'note' | undefined; limit?: number | undefined; query?: string | undefined; tag?: string | undefined } = {}): MemoryEntry[] {
  const pid = projectFor(project);
  const kinds = opts.kind ? [opts.kind] : ['decision', 'note'];
  const rows = getDb().prepare(`SELECT * FROM memory_entries WHERE project_id = ? AND kind IN (${kinds.map(() => '?').join(', ')}) ORDER BY created_at DESC, rowid DESC`)
    .all(pid, ...kinds) as Row[];
  let out = rows.map(toEntry);
  if (opts.tag) { const t = opts.tag.toLowerCase(); out = out.filter((e) => e.tags.includes(t)); }
  if (opts.query) {
    const words = opts.query.toLowerCase().split(/\s+/).filter(Boolean);
    out = out.filter((e) => { const hay = `${e.title}\n${e.body}\n${e.tags.join(' ')}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
  }
  return out.slice(0, Math.min(Math.max(opts.limit ?? 20, 1), MEMORY_LIMITS.list));
}

export function deleteEntry(id: string): void {
  const r = getDb().prepare(`SELECT id FROM memory_entries WHERE id = ?`).get(id);
  if (!r) throw new WorkError(`Memory entry "${id}" not found`);
  getDb().prepare(`DELETE FROM memory_entries WHERE id = ?`).run(id);
  publish({ type: 'work' });
}
