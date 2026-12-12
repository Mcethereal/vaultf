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
    await changePassphrase(old_passphrase, new_passphrase, req.callerIp);
    ok(res, { message: 'Passphrase changed — vault re-encrypted' });
  } catch (e: unknown) {
    return err(res, e instanceof Error ? e.message : 'Failed', 401);
  }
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
  const result = await createAgentKey(name.trim(), profiles, can_write ?? false);
  ok(res, result, 201);
}));

r.delete('/api/agents/:id', requireUiAuth, (req, res) => {
  revokeAgentKey(String(req.params['id']));
  ok(res, { revoked: true });
});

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
