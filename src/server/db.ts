/**
 * SQLite setup and migrations via better-sqlite3.
 * Fields containing sensitive data are stored as ENCRYPTED TEXT blobs
 * — the DB itself is not whole-file encrypted (SQLCipher adds weight);
 * instead every sensitive column is encrypted at the application layer
 * before it touches SQLite.
 */

import Database from 'better-sqlite3';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { getDataDir } from './paths.js';

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;
  const dir = getDataDir();
  mkdirSync(dir, { recursive: true });
  const dbPath = join(dir, 'vault.db');
  _db = new Database(dbPath);
  _db.pragma('journal_mode = WAL');
  _db.pragma('foreign_keys = ON');
  runMigrations(_db);
  return _db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

// ─── Migrations ──────────────────────────────────────────────────────────────

function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      id         TEXT PRIMARY KEY,
      display    TEXT NOT NULL,
      color      TEXT NOT NULL DEFAULT '#6366f1',
      icon       TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS secrets (
      id         TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      category   TEXT NOT NULL DEFAULT 'credential',
      label      TEXT NOT NULL,          -- ENCRYPTED
      value      TEXT NOT NULL,          -- ENCRYPTED
      metadata   TEXT NOT NULL DEFAULT '{}', -- ENCRYPTED JSON
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_secrets_profile ON secrets(profile_id);

    CREATE TABLE IF NOT EXISTS agent_keys (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL UNIQUE,
      key_hash    TEXT NOT NULL,          -- bcrypt-style hash via argon2
      profiles    TEXT NOT NULL,          -- JSON array of profile slugs
      can_write   INTEGER NOT NULL DEFAULT 0,
      created_at  INTEGER NOT NULL,
      revoked_at  INTEGER,
      last_used_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS audit_log (
      id         TEXT PRIMARY KEY,
      ts         INTEGER NOT NULL,
      profile_id TEXT,
      item_id    TEXT,
      item_label TEXT,
      action     TEXT NOT NULL,
      caller     TEXT NOT NULL,
      ip         TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_ts     ON audit_log(ts DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_caller ON audit_log(caller);
    CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_log(action);

    -- Mail drafts saved by agents. The payload (recipients, subject, body) is
    -- ENCRYPTED. content_hash is a SHA-256 over the canonical payload; mail_send
    -- must present the same hash, so a draft cannot change after it was shown.
    CREATE TABLE IF NOT EXISTS mail_drafts (
      id                TEXT PRIMARY KEY,
      profile_id        TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      mailbox_id        TEXT NOT NULL REFERENCES secrets(id) ON DELETE CASCADE,
      payload           TEXT NOT NULL,          -- ENCRYPTED JSON
      content_hash      TEXT NOT NULL,
      remote_message_id TEXT,
      status            TEXT NOT NULL DEFAULT 'draft',  -- draft | sent
      approved_at       INTEGER,                -- set by the owner in the UI (strict mode)
      created_by        TEXT NOT NULL,
      created_at        INTEGER NOT NULL,
      sent_at           INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_mail_drafts_mailbox ON mail_drafts(mailbox_id);

    -- Owner approvals for vault-proxied API calls (credential_request), one per
    -- agent key + credential. No secret material is stored here.
    CREATE TABLE IF NOT EXISTS api_grants (
      id           TEXT PRIMARY KEY,
      secret_id    TEXT NOT NULL REFERENCES secrets(id) ON DELETE CASCADE,
      profile_id   TEXT NOT NULL,
      agent_id     TEXT NOT NULL REFERENCES agent_keys(id) ON DELETE CASCADE,
      agent_name   TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'pending',  -- pending | approved | denied
      requested_at INTEGER NOT NULL,
      decided_at   INTEGER,
      last_used_at INTEGER,
      use_count    INTEGER NOT NULL DEFAULT 0,
      UNIQUE (secret_id, agent_id)
    );

    CREATE INDEX IF NOT EXISTS idx_api_grants_status ON api_grants(status);

    -- Agent collaboration board: tasks and notes agents leave for each other.
    -- payload (title, body, result) is ENCRYPTED. rev goes up on every change
    -- so agents can ask for "everything since rev N".
    CREATE TABLE IF NOT EXISTS board_items (
      id              TEXT PRIMARY KEY,
      kind            TEXT NOT NULL,             -- task | note
      thread_id       TEXT,                      -- root item of a reply chain
      from_id         TEXT,                      -- agent key id, NULL for the owner
      from_name       TEXT NOT NULL,
      to_name         TEXT NOT NULL,             -- agent name, '*' (any agent) or 'owner'
      status          TEXT NOT NULL,             -- note: posted | task: open, claimed, done, failed, cancelled
      claimed_by_id   TEXT,
      claimed_by_name TEXT,
      payload         TEXT NOT NULL,             -- ENCRYPTED JSON
      rev             INTEGER NOT NULL,
      created_at      INTEGER NOT NULL,
      updated_at      INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_board_rev    ON board_items(rev);
    CREATE INDEX IF NOT EXISTS idx_board_thread ON board_items(thread_id);

    -- Projects agents work on together (usually one git repository).
    CREATE TABLE IF NOT EXISTS projects (
      id         TEXT PRIMARY KEY,
      name       TEXT NOT NULL,
      repo_path  TEXT,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    -- Task dependencies: task_id may start once depends_on is done.
    CREATE TABLE IF NOT EXISTS board_deps (
      task_id    TEXT NOT NULL REFERENCES board_items(id) ON DELETE CASCADE,
      depends_on TEXT NOT NULL REFERENCES board_items(id) ON DELETE CASCADE,
      PRIMARY KEY (task_id, depends_on)
    );
    CREATE INDEX IF NOT EXISTS idx_board_deps_on ON board_deps(depends_on);

    -- File/area locks (leases). Paths are not secret: they are plain text so
    -- overlaps can be checked while locked too.
    CREATE TABLE IF NOT EXISTS locks (
      id          TEXT PRIMARY KEY,
      project_id  TEXT NOT NULL,
      path        TEXT NOT NULL,
      norm        TEXT NOT NULL,
      holder_id   TEXT NOT NULL,
      holder_name TEXT NOT NULL,
      task_id     TEXT,
      reason      TEXT NOT NULL DEFAULT '',
      acquired_at INTEGER NOT NULL,
      expires_at  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_locks_project ON locks(project_id);

    -- Per-agent git worktrees (one per agent per task).
    CREATE TABLE IF NOT EXISTS worktrees (
      id         TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      agent_id   TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      task_id    TEXT,
      branch     TEXT NOT NULL,
      path       TEXT NOT NULL,
      base       TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    -- Shared project memory: state document versions, decisions, notes.
    -- payload (title, body, tags) is ENCRYPTED.
    CREATE TABLE IF NOT EXISTS memory_entries (
      id         TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      kind       TEXT NOT NULL,       -- state | decision | note
      version    INTEGER,             -- state only
      author     TEXT NOT NULL,
      payload    TEXT NOT NULL,       -- ENCRYPTED JSON
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memory_project ON memory_entries(project_id, kind);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_memory_state_version ON memory_entries(project_id, version) WHERE kind = 'state';

    -- Shared MCP hub: the owner's other MCP servers, proxied for agents.
    -- config (command, args, URL, env/header bindings) is ENCRYPTED; bindings
    -- point at vault secrets by id. tools_cache is the upstream's last tool
    -- list (names and schemas, not secret).
    CREATE TABLE IF NOT EXISTS hub_servers (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL UNIQUE,      -- tool prefix: <name>__<tool>
      enabled     INTEGER NOT NULL DEFAULT 1,
      config      TEXT NOT NULL,             -- ENCRYPTED JSON
      tools_cache TEXT,
      created_at  INTEGER NOT NULL,
      updated_at  INTEGER NOT NULL
    );

    -- Which agent may use which upstream tools. tools is a JSON list, ["*"] = all.
    CREATE TABLE IF NOT EXISTS hub_access (
      server_id  TEXT NOT NULL REFERENCES hub_servers(id) ON DELETE CASCADE,
      agent_id   TEXT NOT NULL REFERENCES agent_keys(id) ON DELETE CASCADE,
      tools      TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (server_id, agent_id)
    );
  `);

  // Columns added after the first release. ALTER TABLE has no IF NOT EXISTS.
  addColumn(db, 'agent_keys', 'skills', 'TEXT');       // JSON array: what this agent is good at (board routing)
  addColumn(db, 'agent_keys', 'about', 'TEXT');        // one line the agent or owner writes about it
  addColumn(db, 'agent_keys', 'client', 'TEXT');       // claude-desktop | claude-code | antigravity | other
  addColumn(db, 'agent_keys', 'rotated_at', 'INTEGER'); // tokens issued before this are refused
  addColumn(db, 'board_items', 'project_id', 'TEXT');   // project a task belongs to (NULL = default)
  addColumn(db, 'board_items', 'parent_id', 'TEXT');    // task this one was split from
  addColumn(db, 'board_items', 'areas', 'TEXT');        // JSON list of paths/areas the task locks when claimed
  addColumn(db, 'projects', 'lead_agent_id', 'TEXT');   // the project's lead/planner agent (set by the owner)
}

function addColumn(db: Database.Database, table: string, column: string, type: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}
