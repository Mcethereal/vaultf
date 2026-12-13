/**
 * Mailbox store: connected mailboxes live as agent-opaque `mail_oauth` secrets.
 * Access tokens are cached in memory only and dropped when the vault locks.
 */

import {
  createSecret, listOpaqueSecrets, getOpaqueSecret, updateOpaqueSecret, deleteOpaqueSecret,
} from '../server/secrets.js';
import { onLock } from '../server/session.js';
import { exchangeGrantCode, refreshAccessToken, listZohoAccounts, ZohoProvider } from './zoho.js';
import { getRegion } from './regions.js';
import type { Secret } from '../shared/types.js';
import type { MailboxConfig, MailboxSummary, MailProvider, SendMode } from './types.js';

const CATEGORY = 'mail_oauth' as const;
const EMAIL_RE = /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/;

// ─── In-memory access tokens ─────────────────────────────────────────────────

const tokenCache = new Map<string, { token: string; expires_at: number }>();
onLock(() => tokenCache.clear());

/** Test hook. */
export function clearTokenCache(): void {
  tokenCache.clear();
}

export interface Mailbox {
  id: string;
  profile_id: string;
  label: string;
  config: MailboxConfig;
}

function toMailbox(s: Secret): Mailbox {
  const config = s.metadata.mail;
  if (!config) throw new Error('Mailbox record is missing its config');
  return { id: s.id, profile_id: s.profile_id, label: s.label, config };
}

export function toMailboxSummary(m: Mailbox): MailboxSummary {
  return {
    id: m.id,
    profile_id: m.profile_id,
    label: m.label,
    provider: m.config.provider,
    region: m.config.region,
    email: m.config.email,
    send_mode: m.config.send_mode,
    sends_per_hour: m.config.sends_per_hour,
    recipient_allowlist: m.config.recipient_allowlist,
  };
}

export function listMailboxes(profileIds: string[] | null): Mailbox[] {
  const all = listOpaqueSecrets(null, CATEGORY).map(toMailbox);
  return profileIds === null ? all : all.filter((m) => profileIds.includes(m.profile_id));
}

export function getMailbox(id: string): Mailbox {
  return toMailbox(getOpaqueSecret(id, CATEGORY));
}

async function getAccessToken(id: string, forceRefresh = false): Promise<string> {
  const cached = tokenCache.get(id);
  if (!forceRefresh && cached && cached.expires_at > Date.now()) return cached.token;
  const s = getOpaqueSecret(id, CATEGORY);
  const cfg = toMailbox(s).config;
  const { access_token, expires_at } = await refreshAccessToken(
    cfg.region, cfg.client_id, s.metadata.secret_value ?? '', s.value,
  );
  tokenCache.set(id, { token: access_token, expires_at });
  return access_token;
}

export function getProvider(m: Mailbox): MailProvider {
  if (m.config.provider !== 'zoho') throw new Error(`Unsupported mail provider "${m.config.provider}"`);
  return new ZohoProvider(m.config.region, m.config.account_id, (force) => getAccessToken(m.id, force));
}

// ─── Connect / settings (owner only — called from UI routes) ─────────────────

export interface ConnectInput {
  profile_id: string;
  label?: string;
  email: string;
  region: string;
  client_id: string;
  client_secret: string;
  /** Either a fresh grant code from the Self Client ... */
  grant_code?: string;
  /** ... or a refresh token the owner already has. */
  refresh_token?: string;
}

/**
 * Exchanges the grant code (if given), proves the credentials work by listing
 * the Zoho accounts, finds the account for `email`, then stores the mailbox.
 * Nothing is stored if any step fails.
 */
export async function connectMailbox(input: ConnectInput): Promise<MailboxSummary> {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('A valid mailbox email address is required');
  getRegion(input.region);
  const clientId = input.client_id.trim();
  const clientSecret = input.client_secret.trim();
  if (!clientId || !clientSecret) throw new Error('Client ID and client secret are required');

  let refreshToken = input.refresh_token?.trim() ?? '';
  if (!refreshToken) {
    const code = input.grant_code?.trim() ?? '';
    if (!code) throw new Error('Paste either a grant code or a refresh token');
    refreshToken = await exchangeGrantCode(input.region, clientId, clientSecret, code);
  }

  const { access_token } = await refreshAccessToken(input.region, clientId, clientSecret, refreshToken);
  const accounts = await listZohoAccounts(input.region, access_token);
  const account = accounts.find((a) => a.emails.includes(email));
  if (!account) {
    throw new Error(
      `Connected to Zoho, but ${email} is not one of this login's mail accounts. ` +
      'Generate the Self Client code while signed in as this mailbox.',
    );
  }

  const config: MailboxConfig = {
    provider: 'zoho',
    region: input.region,
    email,
    client_id: clientId,
    account_id: account.account_id,
    send_mode: 'confirm',
    sends_per_hour: 10,
    recipient_allowlist: [],
  };

  const s = createSecret({
    profile_id: input.profile_id,
    category: CATEGORY,
    label: input.label?.trim() || email,
    value: refreshToken,
    metadata: { secret_value: clientSecret, mail: config },
  });
  tokenCache.set(s.id, { token: access_token, expires_at: Date.now() + 50 * 60_000 });
  return toMailboxSummary(toMailbox(s));
}

/** Refreshes the access token and lists folders. Returns the folder count. */
export async function testMailbox(id: string): Promise<{ ok: true; folders: number }> {
  const m = getMailbox(id);
  await getAccessToken(id, true);
  const folders = await getProvider(m).listFolders();
  return { ok: true, folders: folders.length };
}

export interface MailboxSettings {
  label?: string;
  send_mode?: SendMode;
  sends_per_hour?: number;
  recipient_allowlist?: string[];
}

export function updateMailboxSettings(id: string, input: MailboxSettings): MailboxSummary {
  const s = getOpaqueSecret(id, CATEGORY);
  const m = toMailbox(s);
  const cfg: MailboxConfig = { ...m.config };
  if (input.send_mode !== undefined) {
    if (!['confirm', 'ui_approval', 'disabled'].includes(input.send_mode)) throw new Error('Invalid send_mode');
    cfg.send_mode = input.send_mode;
  }
  if (input.sends_per_hour !== undefined) {
    const n = Math.floor(Number(input.sends_per_hour));
    if (!Number.isFinite(n) || n < 0 || n > 500) throw new Error('sends_per_hour must be 0–500');
    cfg.sends_per_hour = n;
  }
  if (input.recipient_allowlist !== undefined) {
    if (!Array.isArray(input.recipient_allowlist)) throw new Error('recipient_allowlist must be an array');
    cfg.recipient_allowlist = input.recipient_allowlist
      .map((e) => String(e).trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 200);
  }
  const updated = updateOpaqueSecret(id, CATEGORY, {
    ...(input.label?.trim() ? { label: input.label.trim() } : {}),
    metadata: { ...s.metadata, mail: cfg },
  });
  return toMailboxSummary(toMailbox(updated));
}

export function removeMailbox(id: string): void {
  deleteOpaqueSecret(id, CATEGORY);
  tokenCache.delete(id);
}
