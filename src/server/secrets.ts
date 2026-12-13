import { randomBytes } from 'node:crypto';
import { getDb } from './db.js';
import { getKey } from './session.js';
import { encryptField, decryptField } from './crypto.js';
import { AGENT_OPAQUE_CATEGORIES } from '../shared/types.js';
import { detectProvider } from '../shared/providers.js';
import type {
  SecretCategory,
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
    provider: detectProvider({
      label: s.label,
      provider: s.metadata.provider,
      tags: s.metadata.tags,
      url: s.metadata.url,
      url_normalized: s.metadata.url_normalized,
    }),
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

export function isOpaqueCategory(category: string): boolean {
  return (AGENT_OPAQUE_CATEGORIES as readonly string[]).includes(category);
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

/**
 * List all secrets in a profile as summaries — no primary value or secondary
 * secret is included. Safe to pass to agents and log.
 *
 * Agent-opaque categories (mail OAuth) are never listed here. The mail module
 * reads them through listOpaqueSecrets() instead.
 */
export function listSecrets(profileId: string): SecretSummary[] {
  const key = getKey();
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM secrets WHERE profile_id = ? ORDER BY updated_at DESC`)
    .all(profileId) as RawRow[];
  return rows
    .filter((r) => !isOpaqueCategory(r.category))
    .map((r) => toSummary(decryptSecret(r, key)));
}

/**
 * Get a single secret with its decrypted primary value.
 * Every call to this from the MCP layer must be preceded by an audit write.
 *
 * Refuses agent-opaque categories: no caller of this function (MCP tools, REST
 * routes, the UI) may ever receive a mail refresh token. Use getOpaqueSecret()
 * from inside the server only.
 */
export function getSecret(id: string): Secret {
  const s = readSecretRow(id);
  if (isOpaqueCategory(s.category)) throw new Error(`Secret "${id}" not found`);
  return s;
}

function readSecretRow(id: string): Secret {
  const key = getKey();
  const db = getDb();
  const row = db.prepare(`SELECT * FROM secrets WHERE id = ?`).get(id) as RawRow | undefined;
  if (!row) throw new Error(`Secret "${id}" not found`);
  return decryptSecret(row, key);
}

// ─── Agent-opaque secrets (server-internal only) ─────────────────────────────
// These functions return refresh tokens. They must never be wired to an MCP
// tool or HTTP route that returns their result.

export function listOpaqueSecrets(profileId: string | null, category: SecretCategory): Secret[] {
  if (!isOpaqueCategory(category)) throw new Error('Not an opaque category');
  const key = getKey();
  const db = getDb();
  const rows = (profileId === null
    ? db.prepare(`SELECT * FROM secrets WHERE category = ? ORDER BY created_at ASC`).all(category)
    : db.prepare(`SELECT * FROM secrets WHERE profile_id = ? AND category = ? ORDER BY created_at ASC`).all(profileId, category)
  ) as RawRow[];
  return rows.map((r) => decryptSecret(r, key));
}

export function getOpaqueSecret(id: string, category: SecretCategory): Secret {
  const s = readSecretRow(id);
  if (s.category !== category || !isOpaqueCategory(category)) throw new Error(`Secret "${id}" not found`);
  return s;
}

export function updateOpaqueSecret(id: string, category: SecretCategory, input: UpdateSecretInput): Secret {
  getOpaqueSecret(id, category);
  return writeUpdate(id, input);
}

export function deleteOpaqueSecret(id: string, category: SecretCategory): void {
  getOpaqueSecret(id, category);
  deleteSecret(id);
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

  return readSecretRow(id);
}

/** Updates a normal secret. Opaque secrets are refused (getSecret throws). */
export function updateSecret(id: string, input: UpdateSecretInput): Secret {
  getSecret(id);
  return writeUpdate(id, input);
}

function writeUpdate(id: string, input: UpdateSecretInput): Secret {
  const key = getKey();
  const db = getDb();
  const existing = readSecretRow(id);

  const newLabel = input.label ?? existing.label;
  const newValue = input.value ?? existing.value;

  const rawMeta = input.metadata ?? existing.metadata;
  const { url, url_normalized } = normalizeUrl(rawMeta.url);
  const newMeta: SecretMeta = { ...rawMeta, ...(url ? { url, url_normalized } : {}) };

  const { label_enc, value_enc, meta_enc } = encryptSecret(newLabel, newValue, newMeta, key);

  db.prepare(`
    UPDATE secrets SET label = ?, value = ?, metadata = ?, updated_at = ? WHERE id = ?
  `).run(label_enc, value_enc, meta_enc, Date.now(), id);

  return readSecretRow(id);
}

export function deleteSecret(id: string): void {
  const db = getDb();
  db.prepare(`DELETE FROM secrets WHERE id = ?`).run(id);
}
