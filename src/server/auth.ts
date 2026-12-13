/**
 * Unlock / lock / agent-auth logic.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { SignJWT, jwtVerify } from 'jose';
import { randomBytes, pbkdf2Sync, timingSafeEqual, createHash } from 'node:crypto';
import { getDb, closeDb } from './db.js';
import { getSaltPath, getDataDir, getAuditLogPath, getSessionsDir } from './paths.js';
import {
  generateSalt,
  deriveKey,
  createVerifyBlob,
  verifyKey,
  encryptField,
  decryptField,
} from './crypto.js';
import {
  createSession,
  lockVault,
  getSessionToken,
  getUiToken,
  getSessionId,
  isLocked,
  touchSession,
} from './session.js';
import { writeAudit } from './audit.js';
import { publish } from './events.js';
import { listProfiles } from './profiles.js';
import { ALL_PROFILES } from '../shared/types.js';
import type { AgentKey } from '../shared/types.js';

// Per-process JWT signing secret — intentionally regenerated on every restart.
// Scoped agent tokens issued in a previous process are always invalid after restart.
// Agents must call authenticate() again after a server restart.
const JWT_SECRET = new TextEncoder().encode(randomBytes(32).toString('hex'));

function getAutoLockMinutes(): number {
  return parseInt(process.env['AUTO_LOCK_MINUTES'] ?? '60', 10);
}

function getAgentTokenHours(): number {
  return parseInt(process.env['AGENT_TOKEN_HOURS'] ?? '6', 10);
}

// ─── Presence ────────────────────────────────────────────────────────────────
// When each agent last made a call. Memory only: it says who is around now,
// so it does not need to survive a restart.
const lastSeen = new Map<string, number>();
const lastAnnounced = new Map<string, number>();

function markSeen(agentId: string): void {
  const now = Date.now();
  lastSeen.set(agentId, now);
  // Tell the UI at most every 30 s per agent, so busy agents don't flood it
  if (now - (lastAnnounced.get(agentId) ?? 0) > 30_000) {
    lastAnnounced.set(agentId, now);
    publish({ type: 'agents' });
  }
}

export function agentLastSeen(agentId: string): number | null {
  return lastSeen.get(agentId) ?? null;
}

/** Constant-time string comparison (hashes first so lengths always match). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

// ─── Vault init ──────────────────────────────────────────────────────────────

export function isVaultInitialized(): boolean {
  return existsSync(getSaltPath());
}

export async function initVault(passphrase: string): Promise<void> {
  if (isVaultInitialized()) throw new Error('Vault already initialized');
  const dir = getDataDir();
  mkdirSync(dir, { recursive: true });

  const salt = generateSalt();
  const key = await deriveKey(passphrase, salt);
  const verifyBlob = createVerifyBlob(key);

  writeFileSync(getSaltPath(), salt, { mode: 0o600 });

  const db = getDb();
  db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('verify_blob', ?)`).run(verifyBlob);
  db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '1')`).run();

  createSession(key, getAutoLockMinutes());

  // Log the initial unlock
  await writeAudit({
    profile_id: null,
    item_id: null,
    item_label: null,
    action: 'unlock',
    caller: 'ui',
    ip: '127.0.0.1',
  });
}

// ─── Unlock ──────────────────────────────────────────────────────────────────

/** Returns session token on success. Throws on bad passphrase. */
export async function unlockVault(passphrase: string, callerIp: string): Promise<string> {
  const saltBuf = readFileSync(getSaltPath());
  const key = await deriveKey(passphrase, saltBuf);

  const db = getDb();
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'verify_blob'`).get() as
    | { value: string }
    | undefined;
  if (!row) throw new Error('Vault not initialized');

  if (!verifyKey(row.value, key)) {
    key.fill(0);
    throw new Error('Wrong passphrase');
  }

  const token = createSession(key, getAutoLockMinutes());

  await writeAudit({
    profile_id: null,
    item_id: null,
    item_label: null,
    action: 'unlock',
    caller: 'ui',
    ip: callerIp,
  });

  return token;
}

export async function lockVaultAction(callerIp: string): Promise<void> {
  lockVault();
  await writeAudit({
    profile_id: null,
    item_id: null,
    item_label: null,
    action: 'lock',
    caller: 'ui',
    ip: callerIp,
  });
}

// ─── Agent authentication ─────────────────────────────────────────────────────

/**
 * Exchanges an agent key + current session token for a scoped JWT.
 * Requires the vault to be unlocked.
 */
export async function agentAuth(
  rawAgentKey: string,
  sessionToken: string,
  callerIp: string,
): Promise<{ scoped_token: string; profiles: string[]; expires_at: number }> {
  if (isLocked()) throw new Error('Vault is locked');

  // Verify session token matches current session
  const currentToken = getSessionToken();
  if (!safeEqual(sessionToken, currentToken)) {
    throw new Error('Invalid session token');
  }

  // Find agent by name — we hash-verify against all active keys
  const db = getDb();
  const agents = db
    .prepare(`SELECT * FROM agent_keys WHERE revoked_at IS NULL`)
    .all() as Array<{
      id: string;
      name: string;
      key_hash: string;
      profiles: string;
      can_write: number;
      created_at: number;
      revoked_at: number | null;
      last_used_at: number | null;
    }>;

  let matched: (typeof agents)[0] | null = null;
  // Look up agents by name from the JWT claim if provided, otherwise scan all.
  // Scanning is O(n × PBKDF2 cost) — keep agent count reasonable (< 20).
  for (const agent of agents) {
    const [keySalt, storedHash] = agent.key_hash.split(':');
    if (!keySalt || !storedHash) continue;
    const candidateHash = pbkdf2Sync(rawAgentKey, keySalt, 100_000, 32, 'sha256').toString('hex');
    if (safeEqual(candidateHash, storedHash)) {
      matched = agent;
      break;
    }
  }

  if (!matched) throw new Error('Invalid agent key');

  const stored: string[] = JSON.parse(matched.profiles) as string[];
  // ALL_PROFILES ("*") means every profile, including ones created later
  const profiles: string[] = stored.includes(ALL_PROFILES) ? listProfiles().map((p) => p.id) : stored;
  const expiresInSec = getAgentTokenHours() * 3600;
  const now = Math.floor(Date.now() / 1000);
  const expires_at = (now + expiresInSec) * 1000;

  const scoped_token = await new SignJWT({
    agent_id: matched.id,
    agent_name: matched.name,
    profiles,
    can_write: matched.can_write === 1,
    sid: getSessionId(),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${expiresInSec}s`)
    .sign(JWT_SECRET);

  // Update last_used_at
  db.prepare(`UPDATE agent_keys SET last_used_at = ? WHERE id = ?`).run(Date.now(), matched.id);
  markSeen(matched.id);

  touchSession(getAutoLockMinutes());

  await writeAudit({
    profile_id: null,
    item_id: matched.id,
    item_label: `agent:${matched.name}`,
    action: 'agent_auth',
    caller: matched.name,
    ip: callerIp,
  });

  return { scoped_token, profiles, expires_at };
}

// ─── Token verification middleware helper ─────────────────────────────────────

export interface AgentClaims {
  agent_id: string;
  agent_name: string;
  profiles: string[];
  can_write: boolean;
}

export async function verifyAgentToken(token: string): Promise<AgentClaims> {
  if (isLocked()) throw new Error('Vault is locked');
  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(token, JWT_SECRET));
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`Invalid or expired agent token: ${msg}`);
  }
  // Tokens die with the unlock that issued them: a lock followed by a new
  // unlock must not revive tokens handed out before.
  if (payload['sid'] !== getSessionId()) {
    throw new Error('Invalid or expired agent token: issued for an earlier session');
  }
  // Revoking an agent key must cut off tokens it already holds.
  const row = getDb()
    .prepare(`SELECT revoked_at, rotated_at FROM agent_keys WHERE id = ?`)
    .get(String(payload['agent_id'])) as { revoked_at: number | null; rotated_at: number | null } | undefined;
  if (!row || row.revoked_at !== null) {
    throw new Error('Invalid or expired agent token: agent key revoked');
  }
  // A new key for the same agent (Connect wizard) ends tokens from the old key
  const iatMs = typeof payload['iat'] === 'number' ? payload['iat'] * 1000 : 0;
  if (row.rotated_at !== null && iatMs < Math.floor(row.rotated_at / 1000) * 1000) {
    throw new Error('Invalid or expired agent token: the agent key was replaced');
  }
  touchSession(getAutoLockMinutes());
  markSeen(String(payload['agent_id']));
  return {
    agent_id: String(payload['agent_id']),
    agent_name: String(payload['agent_name']),
    profiles: payload['profiles'] as string[],
    can_write: payload['can_write'] === true,
  };
}

// ─── UI session token check ───────────────────────────────────────────────────

/**
 * Verifies the owner UI token (Bearer header). The agent handshake token in
 * sessions/current.token is deliberately NOT accepted here.
 */
export function verifyUiToken(token: string): boolean {
  if (isLocked()) return false;
  return safeEqual(token, getUiToken());
}

/** Returns the new UI token: the old one stops working. */
export async function changePassphrase(
  oldPassphrase: string,
  newPassphrase: string,
  callerIp: string,
): Promise<string> {
  // 1. Verify current passphrase
  const saltBuf = readFileSync(getSaltPath());
  const oldKey  = await deriveKey(oldPassphrase, saltBuf);
  const db      = getDb();
  const row     = db.prepare(`SELECT value FROM meta WHERE key = 'verify_blob'`).get() as { value: string } | undefined;
  if (!row || !verifyKey(row.value, oldKey)) {
    oldKey.fill(0);
    throw new Error('Current passphrase is incorrect');
  }

  // 2. Derive new key with the same salt
  const newKey     = await deriveKey(newPassphrase, saltBuf);
  const newBlob    = createVerifyBlob(newKey);

  // 3. Re-encrypt every secret field in a single transaction
  const secrets = db.prepare(`SELECT id, label, value, metadata FROM secrets`).all() as Array<{
    id: string; label: string; value: string; metadata: string;
  }>;

  const update = db.prepare(`UPDATE secrets SET label=?, value=?, metadata=? WHERE id=?`);
  const updateBlob = db.prepare(`UPDATE meta SET value=? WHERE key='verify_blob'`);

  db.transaction(() => {
    for (const s of secrets) {
      const label    = decryptField(s.label,    oldKey);
      const value    = decryptField(s.value,    oldKey);
      const metadata = decryptField(s.metadata, oldKey);
      update.run(
        encryptField(label,    newKey),
        encryptField(value,    newKey),
        encryptField(metadata, newKey),
        s.id,
      );
    }
    // Mail draft payloads are encrypted with the same key
    const drafts = db.prepare(`SELECT id, payload FROM mail_drafts`).all() as Array<{ id: string; payload: string }>;
    const updateDraft = db.prepare(`UPDATE mail_drafts SET payload=? WHERE id=?`);
    for (const d of drafts) {
      updateDraft.run(encryptField(decryptField(d.payload, oldKey), newKey), d.id);
    }
    // So are agent board items
    const items = db.prepare(`SELECT id, payload FROM board_items`).all() as Array<{ id: string; payload: string }>;
    const updateItem = db.prepare(`UPDATE board_items SET payload=? WHERE id=?`);
    for (const it of items) {
      updateItem.run(encryptField(decryptField(it.payload, oldKey), newKey), it.id);
    }
    updateBlob.run(newBlob);
  })();

  // 4. Zero old key, create new session with new key
  oldKey.fill(0);
  const uiToken = createSession(newKey, getAutoLockMinutes());

  await writeAudit({
    profile_id: null, item_id: null, item_label: 'passphrase changed',
    action: 'unlock', caller: 'ui', ip: callerIp,
  });

  return uiToken;
}

function newKeyHash(): { raw_key: string; key_hash: string } {
  const raw_key  = randomBytes(40).toString('hex'); // 80-char hex key
  const keySalt  = randomBytes(16).toString('hex');
  const keyHash  = pbkdf2Sync(raw_key, keySalt, 100_000, 32, 'sha256').toString('hex');
  return { raw_key, key_hash: `${keySalt}:${keyHash}` }; // store salt:hash together
}

export async function createAgentKey(
  name: string,
  profiles: string[],
  canWrite: boolean,
  extra: { client?: string | null; skills?: string[]; about?: string } = {},
): Promise<{ id: string; raw_key: string }> {
  const db = getDb();
  const existing = db.prepare(`SELECT revoked_at FROM agent_keys WHERE name = ?`).get(name) as { revoked_at: number | null } | undefined;
  if (existing) {
    throw new Error(existing.revoked_at
      ? `The name "${name}" was used by a revoked key. Pick another name.`
      : `Agent key "${name}" already exists`);
  }

  const { raw_key, key_hash } = newKeyHash();
  const id = randomBytes(16).toString('hex');

  db.prepare(`
    INSERT INTO agent_keys (id, name, key_hash, profiles, can_write, created_at, client, skills, about)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, key_hash, JSON.stringify(profiles), canWrite ? 1 : 0, Date.now(),
    extra.client ?? null, JSON.stringify(cleanSkills(extra.skills ?? [])), (extra.about ?? '').slice(0, 300));
  publish({ type: 'agents' });

  return { id, raw_key };
}

/**
 * Gives an existing agent a new key and new permissions, keeping its name
 * (its board address), skills and history. Tokens from the old key stop
 * working at once.
 */
export function rotateAgentKey(
  id: string,
  opts: { profiles: string[]; canWrite: boolean; client?: string | null },
): { id: string; raw_key: string } {
  const db = getDb();
  const row = db.prepare(`SELECT revoked_at FROM agent_keys WHERE id = ?`).get(id) as { revoked_at: number | null } | undefined;
  if (!row) throw new Error('Agent key not found');
  if (row.revoked_at !== null) throw new Error('This agent key was revoked. Connect it under a new name.');
  const { raw_key, key_hash } = newKeyHash();
  db.prepare(`UPDATE agent_keys SET key_hash = ?, profiles = ?, can_write = ?, client = COALESCE(?, client), rotated_at = ? WHERE id = ?`)
    .run(key_hash, JSON.stringify(opts.profiles), opts.canWrite ? 1 : 0, opts.client ?? null, Date.now(), id);
  publish({ type: 'agents' });
  return { id, raw_key };
}

const SKILL_RE = /^[a-z0-9][a-z0-9._-]{0,39}$/;

/** Lowercase, trimmed, unique, at most 20 skills of up to 40 characters. */
export function cleanSkills(skills: unknown): string[] {
  if (!Array.isArray(skills)) return [];
  const out: string[] = [];
  for (const s of skills) {
    const v = String(s).trim().toLowerCase().replace(/\s+/g, '-');
    if (SKILL_RE.test(v) && !out.includes(v)) out.push(v);
    if (out.length >= 20) break;
  }
  return out;
}

/** Owner (UI) or the agent itself sets its skills and one-line description. */
export function updateAgentProfile(id: string, patch: { skills?: unknown; about?: unknown }): AgentKey {
  const db = getDb();
  const row = db.prepare(`SELECT id FROM agent_keys WHERE id = ? AND revoked_at IS NULL`).get(id);
  if (!row) throw new Error('Agent key not found');
  if (patch.skills !== undefined) db.prepare(`UPDATE agent_keys SET skills = ? WHERE id = ?`).run(JSON.stringify(cleanSkills(patch.skills)), id);
  if (patch.about !== undefined) db.prepare(`UPDATE agent_keys SET about = ? WHERE id = ?`).run(String(patch.about).replace(/[\r\n]+/g, ' ').slice(0, 300), id);
  publish({ type: 'agents' });
  return listAgentKeys().find((a) => a.id === id)!;
}

interface AgentRow {
  id: string; name: string; key_hash: string; profiles: string; can_write: number; created_at: number;
  revoked_at: number | null; last_used_at: number | null; skills: string | null; about: string | null; client: string | null;
}

export function listAgentKeys(): AgentKey[] {
  const db = getDb();
  const rows = db.prepare(`SELECT * FROM agent_keys ORDER BY created_at DESC`).all() as AgentRow[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    profiles: JSON.parse(r.profiles) as string[],
    can_write: r.can_write === 1,
    created_at: r.created_at,
    revoked_at: r.revoked_at,
    last_used_at: r.last_used_at,
    skills: r.skills ? (JSON.parse(r.skills) as string[]) : [],
    about: r.about ?? '',
    client: r.client,
    last_seen_at: agentLastSeen(r.id),
  }));
}

/** Removes a key that was just made and never used (the Connect wizard failed to write it anywhere). */
export function deleteUnusedAgentKey(id: string): void {
  getDb().prepare(`DELETE FROM agent_keys WHERE id = ? AND last_used_at IS NULL`).run(id);
  publish({ type: 'agents' });
}

export function revokeAgentKey(id: string): void {
  const db = getDb();
  db.prepare(`UPDATE agent_keys SET revoked_at = ? WHERE id = ?`).run(Date.now(), id);
  publish({ type: 'agents' });
}

// ─── Wipe ────────────────────────────────────────────────────────────────────

/**
 * Permanently deletes the vault: database, salt, audit log and session files.
 * Requires the current passphrase. Only files VaultF itself created in the
 * data directory are removed; the directory and anything else in it stay.
 */
export async function wipeVault(passphrase: string): Promise<void> {
  const saltBuf = readFileSync(getSaltPath());
  const key = await deriveKey(passphrase, saltBuf);
  const row = getDb().prepare(`SELECT value FROM meta WHERE key = 'verify_blob'`).get() as { value: string } | undefined;
  const ok = !!row && verifyKey(row.value, key);
  key.fill(0);
  if (!ok) throw new Error('Wrong passphrase');

  lockVault();
  closeDb();
  const dir = getDataDir();
  for (const f of ['vault.db', 'vault.db-wal', 'vault.db-shm']) rmSync(join(dir, f), { force: true });
  rmSync(getSaltPath(), { force: true });
  rmSync(getAuditLogPath(), { force: true });
  rmSync(getSessionsDir(), { recursive: true, force: true });
}
