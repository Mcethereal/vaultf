/**
 * Typed API client for the VaultF server.
 * Session token is kept in memory only — never localStorage.
 */

import type {
  Profile,
  Secret,
  SecretSummary,
  AgentKey,
  AgentKeyCreated,
  AuditEntry,
  CreateSecretInput,
  UpdateSecretInput,
  SessionStatus,
} from '../shared/types.js';
import type { MailboxSummary, SendMode } from '../mail/types.js';
import type { ApiAccessConfig, ApiGrant } from '../proxy/types.js';
import type { HubBinding, HubServerConfig, UpstreamStatus } from '../hub/types.js';
import type { BoardItem } from '../board/types.js';

export type { BoardItem };
export type {
  ImportPreview, FilePreview, PreviewRow, CommitFile, CommitFileResult, ImportTarget, ConflictAction,
} from '../import/env-import.js';
import type { ImportPreview, CommitFile, CommitFileResult, ImportTarget } from '../import/env-import.js';

export type { ApiAccessConfig, ApiGrant };

export type { MailboxSummary, SendMode, Profile };

export interface PendingDraft {
  id: string; from: string; to: string[]; cc: string[]; bcc: string[];
  subject: string; body: string; format: 'text' | 'html'; content_hash: string;
  /** Set when the draft is a reply in an existing thread. */
  reply?: { message_id: string; original_from: string; original_subject: string };
  approved_at: number | null; created_by: string; created_at: number;
}

let _sessionToken: string | null = null;

export function setSessionToken(t: string | null) { _sessionToken = t; }
export function getSessionToken() { return _sessionToken; }
export function isAuthenticated() { return _sessionToken !== null; }

const BASE = '/api';

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (_sessionToken) headers['Authorization'] = `Bearer ${_sessionToken}`;
  const SERVER_DOWN = 'VaultF server is not running. Close the VaultF windows and start run.bat again.';
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(SERVER_DOWN);
  }
  const text = await res.text();
  let json: { ok: boolean; data?: T; error?: string };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    // The UI dev server answers with an empty 5xx when the API on port 4737 is down
    throw new Error(res.status >= 500 ? SERVER_DOWN : `Unexpected response from VaultF (HTTP ${res.status})`);
  }
  if (!json.ok) throw new Error(json.error ?? 'Request failed');
  return json.data as T;
}

// Status
export const status = () => req<SessionStatus & { initialized: boolean }>('GET', '/status');

// Auth
export const initialize = (passphrase: string, first_profile?: string) =>
  req<{ message: string }>('POST', '/init', { passphrase, first_profile });
export const wipe = (passphrase: string) => req<{ wiped: boolean }>('POST', '/wipe', { passphrase, confirm: 'WIPE' });
export const lock = () => req<{ message: string }>('POST', '/lock');
export const unlock = (passphrase: string) => req<{ session_token: string }>('POST', '/unlock', { passphrase });
export const changePassphrase = async (old_passphrase: string, new_passphrase: string) => {
  const r = await req<{ message: string; session_token: string }>('POST', '/change-passphrase', { old_passphrase, new_passphrase });
  // The server starts a new session with the re-derived key; keep the UI signed in
  setSessionToken(r.session_token);
  return r;
};

// Profiles
export const listProfiles = () => req<Profile[]>('GET', '/profiles');
export const createProfile = (d: { display: string; color?: string; icon?: string }) =>
  req<Profile>('POST', '/profiles', d);
export const updateProfile = (id: string, d: Partial<Profile>) => req<Profile>('PUT', `/profiles/${id}`, d);
export const deleteProfile = (id: string) => req<{ deleted: boolean }>('DELETE', `/profiles/${id}`);

// Secrets
export const listSecrets = (profileId: string) => req<SecretSummary[]>('GET', `/profiles/${profileId}/secrets`);
export const createSecret = (profileId: string, d: Omit<CreateSecretInput, 'profile_id'>) =>
  req<SecretSummary>('POST', `/profiles/${profileId}/secrets`, { ...d, profile_id: profileId });
export const getSecret = (id: string) => req<Secret>('GET', `/secrets/${id}`);
export const updateSecret = (id: string, d: UpdateSecretInput) => req<SecretSummary>('PUT', `/secrets/${id}`, d);
export const deleteSecret = (id: string) => req<{ deleted: boolean }>('DELETE', `/secrets/${id}`);

// Agents
export const listAgents = () => req<AgentKey[]>('GET', '/agents');
export const createAgent = (d: { name: string; profiles: string[]; can_write?: boolean }) =>
  req<AgentKeyCreated>('POST', '/agents', d);
export const revokeAgent = (id: string) => req<{ revoked: boolean }>('DELETE', `/agents/${id}`);

// Audit
export const getAudit = (params: { limit?: number; offset?: number; profile_id?: string; caller?: string }) => {
  const q = new URLSearchParams();
  if (params.limit)      q.set('limit',      String(params.limit));
  if (params.offset)     q.set('offset',     String(params.offset));
  if (params.profile_id) q.set('profile_id', params.profile_id);
  if (params.caller)     q.set('caller',     params.caller);
  return req<{ entries: AuditEntry[]; total: number }>('GET', `/audit?${q}`);
};

// Mail
export const mailStatus = () => req<{ enabled: boolean; regions: string[]; scopes: string }>('GET', '/mail/status');
export const listMailboxes = (profileId: string) => req<MailboxSummary[]>('GET', `/profiles/${profileId}/mailboxes`);
export const connectMailbox = (profileId: string, d: {
  email: string; region: string; client_id: string; client_secret: string;
  label?: string; grant_code?: string; refresh_token?: string;
}) => req<MailboxSummary>('POST', `/profiles/${profileId}/mailboxes`, d);
export const testMailbox = (id: string) => req<{ ok: true; folders: number }>('POST', `/mailboxes/${id}/test`);
export const updateMailbox = (id: string, d: { label?: string; send_mode?: SendMode; sends_per_hour?: number; recipient_allowlist?: string[] }) =>
  req<MailboxSummary>('PUT', `/mailboxes/${id}`, d);
export const removeMailbox = (id: string) => req<{ deleted: boolean }>('DELETE', `/mailboxes/${id}`);
export const listPendingDrafts = (mailboxId: string) => req<PendingDraft[]>('GET', `/mailboxes/${mailboxId}/drafts`);
export const approveDraft = (id: string) => req<{ approved: boolean }>('POST', `/mail/drafts/${id}/approve`);
export const discardDraft = (id: string) => req<{ discarded: boolean }>('DELETE', `/mail/drafts/${id}`);

// Agent API access (vault-proxied calls)
export interface ApiGrantView extends ApiGrant { secret_label?: string }
export const getApiAccess = (secretId: string) =>
  req<{ config: ApiAccessConfig | null; grants: ApiGrant[]; agents: Array<{ id: string; name: string }> }>('GET', `/secrets/${secretId}/api-access`);
export const setApiAccess = (secretId: string, config: ApiAccessConfig) => req<ApiAccessConfig>('PUT', `/secrets/${secretId}/api-access`, config);
export const clearApiAccess = (secretId: string) => req<{ removed: boolean }>('DELETE', `/secrets/${secretId}/api-access`);
export const grantApiAccess = (secretId: string, agent_id: string, status: 'approved' | 'denied') =>
  req<ApiGrant>('POST', `/secrets/${secretId}/api-access/grants`, { agent_id, status });
export const listApiGrants = (status?: 'pending' | 'approved' | 'denied') =>
  req<ApiGrantView[]>('GET', `/api-access/grants${status ? `?status=${status}` : ''}`);
export const decideApiGrant = (id: string, status: 'approved' | 'denied') => req<ApiGrant>('POST', `/api-grants/${id}`, { status });
export const deleteApiGrant = (id: string) => req<{ deleted: boolean }>('DELETE', `/api-grants/${id}`);

// ─── Agent board ─────────────────────────────────────────────────────────────

export interface BoardAgent { name: string; skills: string[]; about: string; client: string | null; online: boolean; last_seen_at: number | null; last_used_at: number | null }
export interface BoardSnapshot { rev: number; items: BoardItem[]; agents: BoardAgent[] }

/** With since_rev and wait, the server holds the request until something changes (long poll). */
export const getBoard = (opts: { since_rev?: number; wait?: number } = {}) => {
  const q = new URLSearchParams();
  if (opts.since_rev !== undefined) q.set('since_rev', String(opts.since_rev));
  if (opts.wait) q.set('wait', String(opts.wait));
  const qs = q.toString();
  return req<BoardSnapshot>('GET', `/board${qs ? `?${qs}` : ''}`);
};
export const getBoardItem = (id: string) => req<{ item: BoardItem; thread: BoardItem[] }>('GET', `/board/${encodeURIComponent(id)}`);
export const postBoard = (input: { kind: 'task' | 'note' | 'artifact'; to: string; title?: string; body: string; reply_to?: string }) =>
  req<BoardItem>('POST', '/board', input);
export const cancelBoardItem = (id: string) => req<BoardItem>('POST', `/board/${encodeURIComponent(id)}/cancel`);
export const deleteBoardItem = (id: string) => req<{ deleted: number }>('DELETE', `/board/${encodeURIComponent(id)}`);
export const clearBoardFinished = () => req<{ deleted: number }>('POST', '/board/clear-finished');
export const handoffBoardItem = (id: string, to: string, notes: string) =>
  req<BoardItem>('POST', `/board/${encodeURIComponent(id)}/handoff`, { to, notes });

// ─── Approvals, live events, Connect wizard ─────────────────────────────────

export interface PendingApproval {
  kind: 'api_grant' | 'mail_draft' | 'board_task';
  id: string; agent: string; title: string; detail: string; created_at: number;
  draft?: { from: string; to: string[]; cc: string[]; bcc: string[]; subject: string; body: string; format: string };
}
export const listApprovals = () => req<{ items: PendingApproval[]; desktop_notifications: boolean }>('GET', '/approvals');

export type LiveEvent =
  | { type: 'hello'; approvals: number; desktop_notifications: boolean }
  | { type: 'audit'; action: string; caller: string; label: string | null; profile_id: string | null }
  | { type: 'board'; rev: number }
  | { type: 'agents' }
  | { type: 'hub'; rev: string }
  | { type: 'work' }
  | { type: 'approval'; kind: PendingApproval['kind']; id: string; agent: string; title: string; detail: string }
  | { type: 'approvals'; count: number }
  | { type: 'lock' };

/**
 * Opens the server-sent event stream with fetch (not EventSource) so the
 * owner token stays in the Authorization header, never in a URL.
 * Resolves when the stream ends; rejects on HTTP errors.
 */
export async function streamEvents(onEvent: (e: LiveEvent) => void, signal: AbortSignal): Promise<void> {
  const res = await fetch(`${BASE}/events`, {
    headers: { Authorization: `Bearer ${_sessionToken ?? ''}`, Accept: 'text/event-stream' },
    signal,
  });
  if (!res.ok || !res.body) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      let ev = ''; let data = '';
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event: ')) ev = line.slice(7);
        else if (line.startsWith('data: ')) data += line.slice(6);
      }
      if (!ev || !data) continue;
      try { onEvent({ ...(JSON.parse(data) as object), type: ev } as LiveEvent); } catch { /* skip */ }
    }
  }
}

export type ClientId = 'claude-desktop' | 'claude-code' | 'antigravity' | 'freebuff' | 'custom';
export interface ClientInfo { id: ClientId; name: string; detected: boolean; configured: boolean; where: string; running?: boolean }
export const connectClients = () => req<{ clients: ClientInfo[]; platform: string }>('GET', '/connect/clients');
export interface ConnectResult {
  agent: { id: string; name: string };
  client: ClientId;
  files: string[];
  backups: string[];
  check: { ok: true; profiles: string[]; you: string | null } | { ok: false; message: string };
  next_steps: string[];
  claude_desktop_running?: boolean;
}
export const connectAgent = (d: { client: ClientId; name?: string; agent_id?: string; profiles: string[]; can_write: boolean; config_path?: string }) =>
  req<ConnectResult>('POST', '/connect', d);
export const restartClaudeDesktop = () => req<{ ok: boolean; message: string }>('POST', '/connect/restart-claude-desktop');
export const updateAgent = (id: string, d: { skills?: string[]; about?: string }) => req<AgentKey>('PUT', `/agents/${encodeURIComponent(id)}`, d);

// ─── MCP hub ──────────────────────────────────────────────────────────────────
export type { HubBinding, HubServerConfig, UpstreamStatus };
export interface HubBindingView extends HubBinding { secret_label?: string; secret_profile?: string | null }
export interface HubServerView {
  id: string; name: string; enabled: boolean; created_at: number; updated_at: number;
  config: HubServerConfig & { env: HubBindingView[]; headers: HubBindingView[] };
  status: UpstreamStatus;
  tools: Array<{ name: string; full_name: string; description: string; disabled: boolean; read_only: boolean }>;
  access: Array<{ server_id: string; agent_id: string; tools: string[] }>;
}
export interface HubSnapshot { rev: string; enabled: boolean; servers: HubServerView[]; agents: Array<{ id: string; name: string }> }
export const getHub = () => req<HubSnapshot>('GET', '/hub');
export const createHubServer = (d: { name: string; enabled?: boolean; config: HubServerConfig }) => req<HubServerView>('POST', '/hub', d);
export const updateHubServer = (id: string, d: { name?: string; enabled?: boolean; config?: HubServerConfig }) => req<HubServerView>('PUT', `/hub/${encodeURIComponent(id)}`, d);
export const deleteHubServer = (id: string) => req<{ deleted: boolean }>('DELETE', `/hub/${encodeURIComponent(id)}`);
export const restartHubServer = (id: string) => req<HubServerView>('POST', `/hub/${encodeURIComponent(id)}/restart`);
export const stopHubServer = (id: string) => req<HubServerView>('POST', `/hub/${encodeURIComponent(id)}/stop`);
export const setHubAccess = (id: string, agent_id: string, tools: string[]) => req<HubServerView>('PUT', `/hub/${encodeURIComponent(id)}/access`, { agent_id, tools });

// ─── Projects, locks, worktrees, memory, dashboard ───────────────────────────
export interface ProjectInfo { id: string; name: string; repo_path: string | null; lead_agent_id: string | null }
export interface DashTask { id: string; title: string; to: string; by?: string; blocked_by?: string[]; areas?: string[]; parent_id?: string; result?: string | null }
export interface DashWorktree { id: string; project: string; agent: string; task_id: string | null; branch: string; path: string; base: string; exists: boolean; changed_files: number; ahead: number; behind: number; head: string | null; created_at: number }
export interface DashMemory { id: string; kind: string; title: string; body: string; tags: string[]; author: string; version: number | null; created_at: number }
export interface Dashboard {
  projects: ProjectInfo[];
  agents_all: Array<{ id: string; name: string }>;
  overview: {
    project: { id: string; name: string; repo_path: string | null; lead: string | null };
    agents: Array<{ name: string; skills: string[]; about: string; online: boolean; in_progress: number }>;
    tasks: { to_review: DashTask[]; open: DashTask[]; blocked: DashTask[]; in_progress: DashTask[]; failed: DashTask[]; done: number };
    suggestions: Array<{ task_id: string; title: string; suggest: string; why: string }>;
    locks: Array<{ id: string; path: string; holder: string; task_id: string | null; until: string }>;
  };
  blockers: Record<string, { title: string; status: string }>;
  worktrees: DashWorktree[];
  memory: { state: DashMemory | null; entries: DashMemory[] };
  activity: Array<{ ts: number; action: string; caller: string; label: string | null }>;
}
export interface LockInfo { id: string; project: string; path: string; holder: string; task_id: string | null; reason: string; expires_at: number }
export const getDashboard = (project: string) => req<Dashboard>('GET', `/dashboard?project=${encodeURIComponent(project)}`);
export const createProject = (name: string, repo_path: string | null) => req<ProjectInfo>('POST', '/projects', { name, repo_path });
export const setProjectLead = (id: string, agent_id: string | null) => req<ProjectInfo>('PUT', `/projects/${encodeURIComponent(id)}/lead`, { agent_id });
export const listLocks = (project: string) => req<LockInfo[]>('GET', `/locks?project=${encodeURIComponent(project)}`);
export const breakLock = (id: string) => req<LockInfo>('DELETE', `/locks/${encodeURIComponent(id)}`);
export const reviewTask = (id: string, verdict: 'approve' | 'changes', notes: string) => req<BoardItem>('POST', `/board/${encodeURIComponent(id)}/review`, { verdict, notes });
export const assignTask = (id: string, to: string) => req<BoardItem>('POST', `/board/${encodeURIComponent(id)}/assign`, { to });
export const saveState = (project: string, body: string, expected_version: number, summary: string) =>
  req<DashMemory>('PUT', '/memory/state', { project, body, expected_version, summary });
export const addMemory = (project: string, kind: 'decision' | 'note', title: string, body: string) => req<DashMemory>('POST', '/memory', { project, kind, title, body });
export const deleteMemory = (id: string) => req<{ deleted: boolean }>('DELETE', `/memory/${encodeURIComponent(id)}`);

// Import .env — the file text is sent once, to parse; later calls only refer to the import id
export const importEnvParse = (files: Array<{ name: string; text: string }>, targets: Array<ImportTarget | null>) =>
  req<ImportPreview>('POST', '/import/env', { files, targets });
export const importEnvPreview = (id: string, targets: Array<ImportTarget | null>) =>
  req<ImportPreview>('POST', `/import/env/${encodeURIComponent(id)}/preview`, { targets });
export const importEnvCommit = (id: string, files: CommitFile[]) =>
  req<{ files: CommitFileResult[] }>('POST', `/import/env/${encodeURIComponent(id)}/commit`, { files });
export const importEnvCancel = (id: string) =>
  req<{ cancelled: boolean }>('DELETE', `/import/env/${encodeURIComponent(id)}`);
