import { randomBytes } from 'node:crypto';
import { getDb } from './db.js';
import { getKey } from './session.js';
import { encryptField, decryptField } from './crypto.js';
import type {
  Secret,
  SecretSummary,
  SecretMeta,
  CreateSecretInput,
  UpdateSecretInput,
} from '../shared/types.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function normalizeUrl(raw?: string): { url?: string; url_normalized?: string } {
  if (!raw) return {};
  try {
    const u = raw.startsWith('http') ? new URL(raw) : new URL(`https://${raw}`);
    return { url: u.toString(), url_normalized: u.hostname };
  } catch {
    return { url: raw };
  }
}

function encryptSecret(label: string, value: string, meta: SecretMeta, key: Uint8Array) {
  return {
    label_enc: encryptField(label, key),
    value_enc: encryptField(value, key),
    meta_enc:  encryptField(JSON.stringify(meta), key),
  };
}

function decryptSecret(row: RawRow, key: Uint8Array): Secret {
  const meta = JSON.parse(decryptField(row.metadata, key)) as SecretMeta;
  return {
    id: row.id,
    profile_id: row.profile_id,
    category: row.category as Secret['category'],
    label: decryptField(row.label, key),
    value: decryptField(row.value, key),
    metadata: meta,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function toSummary(s: Secret): SecretSummary {
  const { secret_value: _sv, ...safeMeta } = s.metadata;
  return {
    id: s.id,
    profile_id: s.profile_id,
    category: s.category,
    label: s.label,
    metadata: safeMeta,
    created_at: s.created_at,
    updated_at: s.updated_at,
  };
}

interface RawRow {
  id: string;
  profile_id: string;
  category: string;
  label: string;
  value: string;
  metadata: string;
  created_at: number;
  updated_at: number;
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

/**
 * List all secrets in a profile as summaries — no primary value or secondary
 * secret is included. Safe to pass to agents and log.
 */
export function listSecrets(profileId: string): SecretSummary[] {
  const key = getKey();
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM secrets WHERE profile_id = ? ORDER BY updated_at DESC`)
    .all(profileId) as RawRow[];
  return rows.map((r) => toSummary(decryptSecret(r, key)));
}

/**
 * Get a single secret with its decrypted primary value.
 * Every call to this from the MCP layer must be preceded by an audit write.
 */
export function getSecret(id: string): Secret {
  const key = getKey();
  const db = getDb();
  const row = db.prepare(`SELECT * FROM secrets WHERE id = ?`).get(id) as RawRow | undefined;
  if (!row) throw new Error(`Secret "${id}" not found`);
  return decryptSecret(row, key);
}

export function createSecret(input: CreateSecretInput): Secret {
  const key = getKey();
  const db = getDb();
  const id = randomBytes(16).toString('hex');
  const now = Date.now();

  // Normalize URL if present in metadata
  const rawMeta = input.metadata ?? {};
  const { url, url_normalized } = normalizeUrl(rawMeta.url);
  const meta: SecretMeta = { ...rawMeta, ...(url ? { url, url_normalized } : {}) };

  const { label_enc, value_enc, meta_enc } = encryptSecret(input.label, input.value, meta, key);

  db.prepare(`
    INSERT INTO secrets (id, profile_id, category, label, value, metadata, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, input.profile_id, input.category, label_enc, value_enc, meta_enc, now, now);

  return getSecret(id);
}

export function updateSecret(id: string, input: UpdateSecretInput): Secret {
  const key = getKey();
  const db = getDb();
  const existing = getSecret(id);

  const newLabel = input.label ?? existing.label;
  const newValue = input.value ?? existing.value;

  const rawMeta = input.metadata ?? existing.metadata;
  const { url, url_normalized } = normalizeUrl(rawMeta.url);
  const newMeta: SecretMeta = { ...rawMeta, ...(url ? { url, url_normalized } : {}) };

  const { label_enc, value_enc, meta_enc } = encryptSecret(newLabel, newValue, newMeta, key);

  db.prepare(`
    UPDATE secrets SET label = ?, value = ?, metadata = ?, updated_at = ? WHERE id = ?
  `).run(label_enc, value_enc, meta_enc, Date.now(), id);

  return getSecret(id);
}

export function deleteSecret(id: string): void {
  const db = getDb();
  db.prepare(`DELETE FROM secrets WHERE id = ?`).run(id);
}
