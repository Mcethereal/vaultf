/**
 * Audit log — append-only.
 * Writes to both SQLite and a JSONL flat file.
 * NEVER writes secret values. The writer asserts this.
 */

import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { getDb } from './db.js';
import { getAuditLogPath } from './paths.js';
import type { AuditAction, AuditEntry } from '../shared/types.js';
import { publish } from './events.js';

interface WriteAuditInput {
  profile_id: string | null;
  item_id: string | null;
  item_label: string | null;
  action: AuditAction;
  caller: string;
  ip: string;
}

export async function writeAudit(input: WriteAuditInput): Promise<void> {
  // Safety assertion — values must NEVER appear here
  const dangerous = input as unknown as Record<string, unknown>;
  if ('value' in dangerous || 'passphrase' in dangerous || 'raw_key' in dangerous) {
    throw new Error('AUDIT SAFETY: attempted to log a secret value');
  }

  const entry: AuditEntry = {
    id: randomBytes(8).toString('hex'),
    ts: Date.now(),
    profile_id: input.profile_id,
    item_id: input.item_id,
    item_label: input.item_label,
    action: input.action,
    caller: input.caller,
    ip: input.ip,
  };

  // Write to SQLite
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_log (id, ts, profile_id, item_id, item_label, action, caller, ip)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.id,
    entry.ts,
    entry.profile_id,
    entry.item_id,
    entry.item_label,
    entry.action,
    entry.caller,
    entry.ip,
  );

  // Append to flat JSONL file
  const logPath = getAuditLogPath();
  mkdirSync(dirname(logPath), { recursive: true });
  appendFileSync(logPath, JSON.stringify(entry) + '\n', { encoding: 'utf8' });

  // Live UI: pages that show this kind of change refresh themselves
  publish({ type: 'audit', action: entry.action, caller: entry.caller, label: entry.item_label, profile_id: entry.profile_id });
}

export function getAuditLog(opts: {
  limit?: number;
  offset?: number;
  profile_id?: string;
  caller?: string;
  action?: AuditAction;
}): { entries: AuditEntry[]; total: number } {
  const db = getDb();
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (opts.profile_id) { conditions.push('profile_id = ?'); params.push(opts.profile_id); }
  if (opts.caller)     { conditions.push('caller = ?');     params.push(opts.caller); }
  if (opts.action)     { conditions.push('action = ?');     params.push(opts.action); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit  = opts.limit  ?? 50;
  const offset = opts.offset ?? 0;

  const total = (db.prepare(`SELECT COUNT(*) as n FROM audit_log ${where}`).get(...params) as { n: number }).n;
  const entries = db
    .prepare(`SELECT * FROM audit_log ${where} ORDER BY ts DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset) as AuditEntry[];

  return { entries, total };
}
