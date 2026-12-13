// ─── Profiles ────────────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  display: string;
  color: string;
  icon?: string | undefined;
  created_at: number;
}

// ─── Secrets ─────────────────────────────────────────────────────────────────

/**
 * Five broad categories — generic enough to cover any project.
 *
 * credential  — API keys, tokens, passwords, OAuth credentials, SSH keys, DB URLs
 * env         — Environment variables to inject into a process
 * note        — Free-text notes, markdown, context strings for agents
 * mcp         — MCP server configs (command + args + env) for agent consumption
 * file        — Paths or small blobs (certs, PEM files, config snippets)
 * mail_oauth  — Mailbox OAuth refresh token. AGENT-OPAQUE: never returned by any
 *               read tool or route. Only the mail module uses it, inside the server.
 */
export type SecretCategory = 'credential' | 'env' | 'note' | 'mcp' | 'file' | 'mail_oauth';

/** Categories whose values never leave the server process. */
export const AGENT_OPAQUE_CATEGORIES: readonly SecretCategory[] = ['mail_oauth'];

/**
 * Credential subtypes — shown as a secondary label inside the credential form.
 * No user-facing logic depends on this; it's informational + helps agents filter.
 */
export type CredentialSubtype =
  | 'api-key'
  | 'oauth-token'
  | 'username-password'
  | 'ssh-key'
  | 'database-url'
  | 'service-account'
  | 'certificate'
  | 'webhook-secret'
  | 'other';

export interface SecretMeta {
  // ── All categories ───────────────────────────────
  notes?: string;
  /** Service this secret belongs to (see src/shared/providers.ts). Detected when absent. */
  provider?: string;
  tags?: string[];

  // ── credential ───────────────────────────────────
  subtype?: CredentialSubtype;
  url?: string;
  url_normalized?: string;
  username?: string;
  /** Secondary secret value (e.g. API secret paired with an API key). Stripped from summaries. */
  secret_value?: string;
  /** Arbitrary key/value extras — Account ID, Zone ID, Project, etc. */
  extras?: Array<{ key: string; value: string }>;

  // ── env ──────────────────────────────────────────
  var_name?: string;

  // ── mcp ──────────────────────────────────────────
  command?: string;
  args?: string[];
  env?: Record<string, string>;

  // ── note ─────────────────────────────────────────
  markdown?: string;

  // ── file ─────────────────────────────────────────
  filename?: string;
  mime_type?: string;

  // ── credential / env: vault-proxied API calls (see src/proxy/) ──
  /** Set by the owner only. Without it, credential_request refuses the secret. */
  api_access?: import('../proxy/types.js').ApiAccessConfig;

  // ── mail_oauth (see src/mail/) ───────────────────
  mail?: import('../mail/types.js').MailboxConfig;
}

export interface Secret {
  id: string;
  profile_id: string;
  category: SecretCategory;
  label: string;
  value: string;
  metadata: SecretMeta;
  created_at: number;
  updated_at: number;
}

/** Safe version returned to agents — no raw secondary secret */
export interface SecretSummary {
  id: string;
  profile_id: string;
  category: SecretCategory;
  label: string;
  metadata: Omit<SecretMeta, 'secret_value'>;
  /** Explicit or detected provider id (cloudflare, github...), null if unknown. */
  provider: string | null;
  created_at: number;
  updated_at: number;
}

export interface CreateSecretInput {
  profile_id: string;
  category: SecretCategory;
  label: string;
  value: string;
  metadata?: SecretMeta;
}

export interface UpdateSecretInput {
  label?: string;
  value?: string;
  metadata?: SecretMeta;
}

// ─── Agent Keys ──────────────────────────────────────────────────────────────

export interface AgentKey {
  id: string;
  name: string;
  profiles: string[];
  can_write: boolean;
  created_at: number;
  revoked_at: number | null;
  last_used_at: number | null;
  /** What the agent is good at, e.g. ["images", "code-review"]. Board tasks can be addressed to "skill:<name>". */
  skills: string[];
  /** One line about the agent, written by the owner or the agent itself. */
  about: string;
  /** Which app this key was connected to by the Connect wizard, if any. */
  client: string | null;
  /** Last time this agent made any call (memory only, null after a restart). */
  last_seen_at: number | null;
}

/** Returned once at creation — raw key never stored */
export interface AgentKeyCreated extends AgentKey {
  raw_key: string;
}

// ─── Audit ───────────────────────────────────────────────────────────────────

export type AuditAction =
  | 'read'
  | 'list'
  | 'unlock'
  | 'lock'
  | 'create'
  | 'update'
  | 'delete'
  | 'agent_auth'
  | 'mail_list'
  | 'mail_search'
  | 'mail_read'
  | 'mail_draft'
  | 'mail_send'
  | 'mail_update'
  | 'mail_denied'
  | 'api_request'
  | 'api_denied'
  | 'api_grant'
  | 'board_post'
  | 'board_claim'
  | 'board_update'
  | 'agent_connect'
  | 'agent_update'
  | 'hub_call'
  | 'hub_denied'
  | 'hub_update'
  | 'lock_acquire'
  | 'lock_release'
  | 'project_update'
  | 'worktree_create'
  | 'worktree_remove'
  | 'memory_read'
  | 'memory_write'
  | 'import';

export interface AuditEntry {
  id: string;
  ts: number;
  profile_id: string | null;
  item_id: string | null;
  item_label: string | null;
  action: AuditAction;
  caller: string;
  ip: string;
}

// ─── Session ─────────────────────────────────────────────────────────────────

export interface SessionStatus {
  locked: boolean;
  profiles_count: number;
  unlocked_at: number | null;
  auto_lock_at: number | null;
}

// ─── API responses ───────────────────────────────────────────────────────────

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiError {
  ok: false;
  error: string;
  code?: string;
}

export type ApiResult<T> = ApiOk<T> | ApiError;

// ─── MCP ─────────────────────────────────────────────────────────────────────

export interface McpServerConfig {
  command: string;
  args: string[];
  env: Record<string, string>;
}

/** Stored in an agent key's profile list: the key may use every profile, including future ones. */
export const ALL_PROFILES = '*';
