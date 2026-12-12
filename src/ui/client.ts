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

let _sessionToken: string | null = null;

export function setSessionToken(t: string | null) { _sessionToken = t; }
export function getSessionToken() { return _sessionToken; }
export function isAuthenticated() { return _sessionToken !== null; }

const BASE = '/api';

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (_sessionToken) headers['Authorization'] = `Bearer ${_sessionToken}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json() as { ok: boolean; data?: T; error?: string };
  if (!json.ok) throw new Error(json.error ?? 'Request failed');
  return json.data as T;
}

// Status
export const status = () => req<SessionStatus & { initialized: boolean }>('GET', '/status');

// Auth
export const initialize = (passphrase: string, first_profile?: string) =>
  req<{ message: string }>('POST', '/init', { passphrase, first_profile });
export const unlock = (passphrase: string) => req<{ session_token: string }>('POST', '/unlock', { passphrase });
export const changePassphrase = (old_passphrase: string, new_passphrase: string) =>
  req<{ message: string }>('POST', '/change-passphrase', { old_passphrase, new_passphrase });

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
