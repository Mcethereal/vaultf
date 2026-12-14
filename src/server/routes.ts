import { Router } from 'express';
import {
  unlockVault,
  lockVaultAction,
  agentAuth,
  createAgentKey,
  listAgentKeys,
  revokeAgentKey,
  isVaultInitialized,
  initVault,
  changePassphrase,
  wipeVault,
} from './auth.js';
import { isLocked, getSessionStatus } from './session.js';
import {
  requireUiAuth,
  requireAgentAuth,
  unlockRateLimit,
  recordUnlockFailure,
  clearUnlockFailures,
} from './middleware.js';
import {
  listProfiles,
  getProfile,
  createProfile,
  updateProfile,
  deleteProfile,
} from './profiles.js';
import {
  listSecrets,
  getSecret,
  createSecret,
  updateSecret,
  deleteSecret,
} from './secrets.js';
import { getAuditLog, writeAudit } from './audit.js';
import { isOpaqueCategory } from './secrets.js';
import { redactText } from '../shared/redact.js';
import { isMailEnabled } from '../mail/http.js';
import { ZOHO_REGIONS, ZOHO_SCOPES } from '../mail/regions.js';
import {
  listMailboxes, getMailbox, connectMailbox, testMailbox, updateMailboxSettings, removeMailbox, toMailboxSummary,
} from '../mail/mailboxes.js';
import { listDraftRecords, getDraftRecord, markDraftApproved, discardDraftRecord } from '../mail/drafts.js';
import { registerProxyRoutes } from '../proxy/routes.js';
import { registerBoardRoutes } from '../board/routes.js';
import { isBoardEnabled } from '../board/mcp-tools.js';
import { registerLiveRoutes } from './live.js';
import { registerConnectRoutes } from '../connect/routes.js';
import { registerHubRoutes } from '../hub/routes.js';
import { registerWorkRoutes } from '../work/routes.js';
import { registerImportRoutes } from '../import/routes.js';
import type { Request, Response } from 'express';
import type { CreateSecretInput, UpdateSecretInput } from '../shared/types.js';

const r = Router();

function ok<T>(res: Response, data: T, status = 200) {
  res.status(status).json({ ok: true, data });
}

function err(res: Response, message: string, status = 400) {
  res.status(status).json({ ok: false, error: message });
}

function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : 'Internal error';
      // Redact anything that looks sensitive
      const safe = msg.replace(/(passphrase|password|token|key|secret)\s*[:=]\s*\S+/gi, '[REDACTED]');
      res.status(500).json({ ok: false, error: safe });
    });
  };
}

// ─── Status / init ────────────────────────────────────────────────────────────

r.get('/api/status', (req, res) => {
  const status = getSessionStatus();
  const db_profiles = isLocked() ? 0 : listProfiles().length;
  ok(res, {
    locked: status.locked,
    initialized: isVaultInitialized(),
    profiles_count: db_profiles,
    unlocked_at: status.unlockedAt,
    auto_lock_at: status.autoLockAt,
  });
});

r.post('/api/init', wrap(async (req, res) => {
  if (isVaultInitialized()) return err(res, 'Vault already initialized');
  const { passphrase, first_profile } = req.body as { passphrase?: string; first_profile?: string };
  if (!passphrase || passphrase.length < 8) return err(res, 'Passphrase must be at least 8 characters');
  await initVault(passphrase);
  // Create the user's first profile if provided
  if (first_profile?.trim()) {
    createProfile({ display: first_profile.trim() });
  }
  ok(res, { message: 'Vault initialized' }, 201);
}));

// ─── Unlock / lock ────────────────────────────────────────────────────────────

r.post('/api/unlock', unlockRateLimit, wrap(async (req, res) => {
  const { passphrase } = req.body as { passphrase?: string };
  if (!passphrase) return err(res, 'Passphrase required');
  try {
    const token = await unlockVault(passphrase, req.callerIp);
    clearUnlockFailures(req.callerIp);
    ok(res, { session_token: token });
  } catch (e: unknown) {
    recordUnlockFailure(req.callerIp);
    return err(res, 'Wrong passphrase', 401);
  }
}));

r.post('/api/lock', requireUiAuth, wrap(async (req, res) => {
  await lockVaultAction(req.callerIp);
  ok(res, { message: 'Vault locked' });
}));

r.post('/api/change-passphrase', requireUiAuth, wrap(async (req, res) => {
  const { old_passphrase, new_passphrase } = req.body as {
    old_passphrase?: string; new_passphrase?: string;
  };
  if (!old_passphrase) return err(res, 'old_passphrase required');
  if (!new_passphrase || new_passphrase.length < 8) return err(res, 'new_passphrase must be at least 8 characters');
  if (old_passphrase === new_passphrase) return err(res, 'New passphrase must differ from the current one');
  try {
    // A new session is created with the new key: hand the UI its new token
    const session_token = await changePassphrase(old_passphrase, new_passphrase, req.callerIp);
    ok(res, { message: 'Passphrase changed — vault re-encrypted', session_token });
  } catch (e: unknown) {
    return err(res, e instanceof Error ? e.message : 'Failed', 401);
  }
}));

r.post('/api/wipe', requireUiAuth, wrap(async (req, res) => {
  const { passphrase, confirm } = req.body as { passphrase?: string; confirm?: string };
  if (confirm !== 'WIPE') return err(res, 'Type WIPE to confirm');
  if (!passphrase) return err(res, 'Passphrase required');
  try {
    await wipeVault(passphrase);
  } catch (e: unknown) {
    return err(res, e instanceof Error && e.message === 'Wrong passphrase' ? 'Wrong passphrase' : 'Wipe failed', 401);
  }
  ok(res, { wiped: true });
}));

// ─── Agent auth ───────────────────────────────────────────────────────────────

r.post('/api/agent/auth', wrap(async (req, res) => {
  const { agent_key, session_token } = req.body as { agent_key?: string; session_token?: string };
  if (!agent_key || !session_token) return err(res, 'agent_key and session_token required');
  try {
    const result = await agentAuth(agent_key, session_token, req.callerIp);
    ok(res, result);
  } catch (e: unknown) {
    return err(res, e instanceof Error ? e.message : 'Auth failed', 401);
  }
}));

// ─── Profiles ─────────────────────────────────────────────────────────────────

r.get('/api/profiles', requireUiAuth, (_, res) => ok(res, listProfiles()));

r.post('/api/profiles', requireUiAuth, wrap(async (req, res) => {
  const { display, color, icon } = req.body as { display?: string; color?: string; icon?: string };
  if (!display?.trim()) return err(res, 'display name required');
  const profile = createProfile({
    display: display.trim(),
    ...(color ? { color } : {}),
    ...(icon  ? { icon  } : {}),
  });
  await writeAudit({ profile_id: profile.id, item_id: null, item_label: profile.display, action: 'create', caller: 'ui', ip: req.callerIp });
  ok(res, profile, 201);
}));

r.put('/api/profiles/:id', requireUiAuth, wrap(async (req, res) => {
  const id = String(req.params['id']);
  const p = updateProfile(id, req.body as Partial<{ display: string; color: string; icon: string }>);
  ok(res, p);
}));

r.delete('/api/profiles/:id', requireUiAuth, wrap(async (req, res) => {
  const id = String(req.params['id']);
  deleteProfile(id);
  await writeAudit({ profile_id: id, item_id: null, item_label: null, action: 'delete', caller: 'ui', ip: req.callerIp });
  ok(res, { deleted: true });
}));

// ─── Secrets ──────────────────────────────────────────────────────────────────

r.get('/api/profiles/:id/secrets', requireUiAuth, (req, res) => {
  ok(res, listSecrets(String(req.params['id'])));
});

r.post('/api/profiles/:id/secrets', requireUiAuth, wrap(async (req, res) => {
  const body = req.body as CreateSecretInput;
  body.profile_id = String(req.params['id']);
  if (!body.label?.trim()) return err(res, 'label required');
  if (body.value === undefined) return err(res, 'value required');
  if (isOpaqueCategory(String(body.category))) return err(res, 'Mailboxes are added from the Mail page');
  const s = createSecret(body);
  await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: s.label, action: 'create', caller: 'ui', ip: req.callerIp });
  const { value: _v, ...summary } = s;
  ok(res, summary, 201);
}));

r.get('/api/secrets/:id', requireUiAuth, wrap(async (req, res) => {
  const s = getSecret(String(req.params['id']));
  await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: s.label, action: 'read', caller: 'ui', ip: req.callerIp });
  ok(res, s);
}));

r.put('/api/secrets/:id', requireUiAuth, wrap(async (req, res) => {
  const s = updateSecret(String(req.params['id']), req.body as UpdateSecretInput);
  await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: s.label, action: 'update', caller: 'ui', ip: req.callerIp });
  const { value: _v, ...summary } = s;
  ok(res, summary);
}));

r.delete('/api/secrets/:id', requireUiAuth, wrap(async (req, res) => {
  const id = String(req.params['id']);
  const s = getSecret(id);
  deleteSecret(id);
  await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: s.label, action: 'delete', caller: 'ui', ip: req.callerIp });
  ok(res, { deleted: true });
}));

registerImportRoutes(r);

// ─── Agent Keys ───────────────────────────────────────────────────────────────

r.get('/api/agents', requireUiAuth, (_, res) => ok(res, listAgentKeys()));

r.post('/api/agents', requireUiAuth, wrap(async (req, res) => {
  const { name, profiles, can_write } = req.body as {
    name?: string;
    profiles?: string[];
    can_write?: boolean;
  };
  if (!name?.trim()) return err(res, 'name required');
  if (!Array.isArray(profiles) || profiles.length === 0) return err(res, 'profiles array required');
  const known = new Set(listProfiles().map((p) => p.id));
  if (profiles.includes('*') && profiles.length !== 1) return err(res, 'Use either "*" (all profiles) or a list of profiles, not both');
  const unknown = profiles.filter((p) => typeof p !== 'string' || (p !== '*' && !known.has(p)));
  if (unknown.length) return err(res, `Unknown profile(s): ${unknown.join(', ')}`);
  const result = await createAgentKey(name.trim(), profiles, can_write ?? false);
  await writeAudit({ profile_id: null, item_id: result.id, item_label: `agent:${name.trim()}`, action: 'create', caller: 'ui', ip: req.callerIp });
  ok(res, result, 201);
}));

r.delete('/api/agents/:id', requireUiAuth, wrap(async (req, res) => {
  const id = String(req.params['id']);
  revokeAgentKey(id);
  await writeAudit({ profile_id: null, item_id: id, item_label: 'agent key revoked', action: 'delete', caller: 'ui', ip: req.callerIp });
  ok(res, { revoked: true });
}));

// ─── Audit log ────────────────────────────────────────────────────────────────

r.get('/api/audit', requireUiAuth, (req, res) => {
  const profileId = req.query['profile_id'];
  const caller    = req.query['caller'];
  const result = getAuditLog({
    limit:  parseInt(String(req.query['limit']  ?? '50'), 10),
    offset: parseInt(String(req.query['offset'] ?? '0'),  10),
    ...(typeof profileId === 'string' ? { profile_id: profileId } : {}),
    ...(typeof caller    === 'string' ? { caller }                : {}),
  });
  ok(res, result);
});

// ─── Mail (owner UI) ─────────────────────────────────────────────────────────
// None of these routes ever return a refresh token or client secret.

function mailWrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      res.status(400).json({ ok: false, error: redactText(e instanceof Error ? e.message : 'Mail request failed') });
    });
  };
}

r.get('/api/mail/status', requireUiAuth, (_req, res) => {
  ok(res, { enabled: isMailEnabled(), regions: Object.keys(ZOHO_REGIONS), scopes: ZOHO_SCOPES });
});

r.get('/api/profiles/:id/mailboxes', requireUiAuth, (req, res) => {
  ok(res, listMailboxes([String(req.params['id'])]).map(toMailboxSummary));
});

r.post('/api/profiles/:id/mailboxes', requireUiAuth, mailWrap(async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const summary = await connectMailbox({
    profile_id: String(req.params['id']),
    email: String(b['email'] ?? ''),
    region: String(b['region'] ?? 'com'),
    client_id: String(b['client_id'] ?? ''),
    client_secret: String(b['client_secret'] ?? ''),
    ...(typeof b['label'] === 'string' ? { label: b['label'] } : {}),
    ...(typeof b['grant_code'] === 'string' ? { grant_code: b['grant_code'] } : {}),
    ...(typeof b['refresh_token'] === 'string' ? { refresh_token: b['refresh_token'] } : {}),
  });
  await writeAudit({ profile_id: summary.profile_id, item_id: summary.id, item_label: `mail:${summary.email}`, action: 'create', caller: 'ui', ip: req.callerIp });
  ok(res, summary, 201);
}));

r.post('/api/mailboxes/:id/test', requireUiAuth, mailWrap(async (req, res) => {
  ok(res, await testMailbox(String(req.params['id'])));
}));

r.put('/api/mailboxes/:id', requireUiAuth, mailWrap(async (req, res) => {
  const summary = updateMailboxSettings(String(req.params['id']), req.body as Record<string, never>);
  await writeAudit({ profile_id: summary.profile_id, item_id: summary.id, item_label: `mail:${summary.email}`, action: 'update', caller: 'ui', ip: req.callerIp });
  ok(res, summary);
}));

r.delete('/api/mailboxes/:id', requireUiAuth, mailWrap(async (req, res) => {
  const m = getMailbox(String(req.params['id']));
  removeMailbox(m.id);
  await writeAudit({ profile_id: m.profile_id, item_id: m.id, item_label: `mail:${m.config.email}`, action: 'delete', caller: 'ui', ip: req.callerIp });
  ok(res, { deleted: true });
}));

r.get('/api/mailboxes/:id/drafts', requireUiAuth, mailWrap(async (req, res) => {
  const m = getMailbox(String(req.params['id']));
  ok(res, listDraftRecords([m.id]).map((d) => ({
    id: d.id, from: d.from, ...d.draft,
    ...(d.draft.reply ? { reply: { message_id: d.draft.reply.message_id, original_from: d.draft.reply.original_from, original_subject: d.draft.reply.original_subject } } : {}),
    content_hash: d.content_hash,
    approved_at: d.approved_at, created_by: d.created_by, created_at: d.created_at,
  })));
}));

r.post('/api/mail/drafts/:id/approve', requireUiAuth, mailWrap(async (req, res) => {
  const d = getDraftRecord(String(req.params['id']));
  markDraftApproved(d.id);
  await writeAudit({ profile_id: d.profile_id, item_id: d.id, item_label: 'mail:draft-approved', action: 'update', caller: 'ui', ip: req.callerIp });
  ok(res, { approved: true });
}));

r.delete('/api/mail/drafts/:id', requireUiAuth, mailWrap(async (req, res) => {
  const d = getDraftRecord(String(req.params['id']));
  discardDraftRecord(d.id);
  await writeAudit({ profile_id: d.profile_id, item_id: d.id, item_label: 'mail:draft-discarded', action: 'delete', caller: 'ui', ip: req.callerIp });
  ok(res, { discarded: true });
}));

// ─── Vault-proxied API calls (owner UI) ──────────────────────────────────────

registerProxyRoutes(r);

// ─── Agent board (owner UI) ──────────────────────────────────────────────────

if (isBoardEnabled()) registerBoardRoutes(r);

// ─── Live updates, approvals, Connect wizard (owner UI) ─────────────────────

registerLiveRoutes(r);
registerConnectRoutes(r);
registerHubRoutes(r);
if (isBoardEnabled()) registerWorkRoutes(r);

// ─── MCP Agent REST endpoints ─────────────────────────────────────────────────

r.get('/api/mcp/profiles', requireAgentAuth, (req, res) => {
  const claims = req.agentClaims!;
  const all = listProfiles();
  ok(res, all.filter((p) => claims.profiles.includes(p.id)));
});

r.get('/api/mcp/profiles/:id/secrets', requireAgentAuth, wrap(async (req, res) => {
  const claims    = req.agentClaims!;
  const profileId = String(req.params['id']);
  if (!claims.profiles.includes(profileId)) return err(res, 'Not authorized for this profile', 403);
  const secrets = listSecrets(profileId);
  await writeAudit({ profile_id: profileId, item_id: null, item_label: null, action: 'list', caller: claims.agent_name, ip: req.callerIp });
  ok(res, secrets);
}));

r.get('/api/mcp/secrets/:id', requireAgentAuth, wrap(async (req, res) => {
  const claims = req.agentClaims!;
  const s = getSecret(String(req.params['id']));
  if (!claims.profiles.includes(s.profile_id)) return err(res, 'Not authorized for this profile', 403);
  await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: s.label, action: 'read', caller: claims.agent_name, ip: req.callerIp });
  ok(res, s);
}));

export default r;
