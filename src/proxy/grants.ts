/**
 * Per agent + credential approvals for vault-proxied calls.
 *
 * The first time an agent asks to use a credential, a pending grant is saved
 * and the call is refused. The owner approves or denies it in the UI. An
 * approval stays until the owner revokes it (which sets it to denied) or the
 * credential or agent key is deleted/revoked.
 */
import { randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import type { ApiGrant, ApiGrantStatus } from './types.js';

interface Row {
  id: string; secret_id: string; profile_id: string; agent_id: string; agent_name: string;
  status: string; requested_at: number; decided_at: number | null; last_used_at: number | null; use_count: number;
}

const toGrant = (r: Row): ApiGrant => ({ ...r, status: r.status as ApiGrantStatus });

export function findGrant(secretId: string, agentId: string): ApiGrant | null {
  const r = getDb().prepare(`SELECT * FROM api_grants WHERE secret_id = ? AND agent_id = ?`).get(secretId, agentId) as Row | undefined;
  return r ? toGrant(r) : null;
}

export function getGrant(id: string): ApiGrant {
  const r = getDb().prepare(`SELECT * FROM api_grants WHERE id = ?`).get(id) as Row | undefined;
  if (!r) throw new Error('Access request not found');
  return toGrant(r);
}

/** Saves a pending request, or returns the existing grant whatever its state. */
export function requestGrant(secretId: string, profileId: string, agentId: string, agentName: string): ApiGrant {
  const existing = findGrant(secretId, agentId);
  if (existing) return existing;
  const id = randomBytes(12).toString('hex');
  getDb().prepare(`
    INSERT INTO api_grants (id, secret_id, profile_id, agent_id, agent_name, status, requested_at, use_count)
    VALUES (?, ?, ?, ?, ?, 'pending', ?, 0)
  `).run(id, secretId, profileId, agentId, agentName, Date.now());
  return getGrant(id);
}

/** Owner decision. `approved` also works for an agent that never asked (pre-approval). */
export function setGrant(secretId: string, profileId: string, agentId: string, agentName: string, status: 'approved' | 'denied'): ApiGrant {
  const g = requestGrant(secretId, profileId, agentId, agentName);
  getDb().prepare(`UPDATE api_grants SET status = ?, decided_at = ? WHERE id = ?`).run(status, Date.now(), g.id);
  return getGrant(g.id);
}

export function deleteGrant(id: string): void {
  getDb().prepare(`DELETE FROM api_grants WHERE id = ?`).run(id);
}

export function markGrantUsed(id: string): void {
  getDb().prepare(`UPDATE api_grants SET last_used_at = ?, use_count = use_count + 1 WHERE id = ?`).run(Date.now(), id);
}

export function listGrants(opts: { secret_id?: string; status?: ApiGrantStatus } = {}): ApiGrant[] {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.secret_id) { where.push('g.secret_id = ?'); params.push(opts.secret_id); }
  if (opts.status) { where.push('g.status = ?'); params.push(opts.status); }
  // Hide grants whose agent key has been revoked: they can never be used again
  where.push('(k.revoked_at IS NULL)');
  const rows = getDb().prepare(`
    SELECT g.* FROM api_grants g JOIN agent_keys k ON k.id = g.agent_id
    WHERE ${where.join(' AND ')} ORDER BY g.requested_at DESC
  `).all(...params) as Row[];
  return rows.map(toGrant);
}
