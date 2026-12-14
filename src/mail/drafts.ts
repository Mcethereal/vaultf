/**
 * Draft store. A draft is saved once and never edited: to change it, save a
 * new draft. Its content hash is what the owner approves and what mail_send
 * must present.
 */

import { createHash, randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import { getKey } from '../server/session.js';
import { encryptField, decryptField } from '../server/crypto.js';
import type { DraftInput } from './types.js';

export interface StoredDraft {
  id: string;
  profile_id: string;
  mailbox_id: string;
  from: string;
  draft: DraftInput;
  content_hash: string;
  remote_message_id: string | null;
  status: 'draft' | 'sent';
  approved_at: number | null;
  created_by: string;
  created_at: number;
  sent_at: number | null;
}

interface Row {
  id: string; profile_id: string; mailbox_id: string; payload: string; content_hash: string;
  remote_message_id: string | null; status: string; approved_at: number | null;
  created_by: string; created_at: number; sent_at: number | null;
}

/** Canonical SHA-256 over everything that would be sent. */
export function draftHash(mailboxId: string, from: string, d: DraftInput): string {
  const canonical = JSON.stringify([
    'vaultf-mail-draft-v1',
    mailboxId,
    from.toLowerCase(),
    d.to.map((a) => a.toLowerCase()),
    d.cc.map((a) => a.toLowerCase()),
    d.bcc.map((a) => a.toLowerCase()),
    d.subject,
    d.body,
    d.format,
    d.in_reply_to ?? null,
    // Only present on replies, so hashes of older drafts stay valid
    ...(d.reply ? [['reply', d.reply.message_id, d.reply.folder_id, d.reply.references]] : []),
  ]);
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function fromRow(r: Row): StoredDraft {
  const payload = JSON.parse(decryptField(r.payload, getKey())) as { from: string; draft: DraftInput };
  return {
    id: r.id,
    profile_id: r.profile_id,
    mailbox_id: r.mailbox_id,
    from: payload.from,
    draft: payload.draft,
    content_hash: r.content_hash,
    remote_message_id: r.remote_message_id,
    status: r.status === 'sent' ? 'sent' : 'draft',
    approved_at: r.approved_at,
    created_by: r.created_by,
    created_at: r.created_at,
    sent_at: r.sent_at,
  };
}

export function saveDraftRecord(input: {
  profile_id: string; mailbox_id: string; from: string; draft: DraftInput;
  remote_message_id: string | null; created_by: string;
}): StoredDraft {
  const id = `drf_${randomBytes(12).toString('hex')}`;
  const hash = draftHash(input.mailbox_id, input.from, input.draft);
  const payload = encryptField(JSON.stringify({ from: input.from, draft: input.draft }), getKey());
  getDb().prepare(`
    INSERT INTO mail_drafts (id, profile_id, mailbox_id, payload, content_hash, remote_message_id, status, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)
  `).run(id, input.profile_id, input.mailbox_id, payload, hash, input.remote_message_id, input.created_by, Date.now());
  return getDraftRecord(id);
}

export function getDraftRecord(id: string): StoredDraft {
  const row = getDb().prepare(`SELECT * FROM mail_drafts WHERE id = ?`).get(id) as Row | undefined;
  if (!row) throw new Error(`Draft "${id}" not found`);
  return fromRow(row);
}

export function listDraftRecords(mailboxIds: string[], status: 'draft' | 'sent' = 'draft'): StoredDraft[] {
  if (!mailboxIds.length) return [];
  const ph = mailboxIds.map(() => '?').join(',');
  const rows = getDb()
    .prepare(`SELECT * FROM mail_drafts WHERE status = ? AND mailbox_id IN (${ph}) ORDER BY created_at DESC LIMIT 200`)
    .all(status, ...mailboxIds) as Row[];
  return rows.map(fromRow);
}

export function markDraftApproved(id: string): void {
  getDb().prepare(`UPDATE mail_drafts SET approved_at = ? WHERE id = ? AND status = 'draft'`).run(Date.now(), id);
}

/** Atomically claims a draft for sending. Returns false if it was already sent. */
export function claimDraftForSend(id: string, hash: string): boolean {
  const r = getDb()
    .prepare(`UPDATE mail_drafts SET status = 'sent', sent_at = ? WHERE id = ? AND status = 'draft' AND content_hash = ?`)
    .run(Date.now(), id, hash);
  return r.changes === 1;
}

export function releaseDraftClaim(id: string): void {
  getDb().prepare(`UPDATE mail_drafts SET status = 'draft', sent_at = NULL WHERE id = ?`).run(id);
}

export function discardDraftRecord(id: string): void {
  getDb().prepare(`DELETE FROM mail_drafts WHERE id = ? AND status = 'draft'`).run(id);
}
