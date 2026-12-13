/**
 * Owner UI routes for vault-proxied API calls: the per-credential settings and
 * the per-agent approvals. None of them return a secret value.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from '../server/middleware.js';
import { getSecret, updateSecret } from '../server/secrets.js';
import { listAgentKeys } from '../server/auth.js';
import { writeAudit } from '../server/audit.js';
import { redactText } from '../shared/redact.js';
import { validateConfig } from './hosts.js';
import { listGrants, getGrant, setGrant, deleteGrant } from './grants.js';
import type { ApiGrant } from './types.js';

function ok<T>(res: Response, data: T, status = 200) { res.status(status).json({ ok: true, data }); }

function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      res.status(400).json({ ok: false, error: redactText(e instanceof Error ? e.message : 'Request failed') });
    });
  };
}

function usableSecret(id: string) {
  const s = getSecret(id);
  if (s.category !== 'credential' && s.category !== 'env') throw new Error('Only credentials and env variables can be used for API calls');
  return s;
}

function withLabel(g: ApiGrant) {
  let secret_label = '(deleted)';
  try { secret_label = getSecret(g.secret_id).label; } catch { /* gone */ }
  return { ...g, secret_label };
}

export function registerProxyRoutes(r: Router): void {
  // Pending (or all) requests across the vault, for the Agents page
  r.get('/api/api-access/grants', requireUiAuth, wrap(async (req, res) => {
    const status = req.query['status'];
    const grants = listGrants(status === 'pending' || status === 'approved' || status === 'denied' ? { status } : {});
    ok(res, grants.map(withLabel));
  }));

  r.get('/api/secrets/:id/api-access', requireUiAuth, wrap(async (req, res) => {
    const s = usableSecret(String(req.params['id']));
    const agents = listAgentKeys()
      .filter((a) => a.revoked_at === null && (a.profiles.includes('*') || a.profiles.includes(s.profile_id)))
      .map((a) => ({ id: a.id, name: a.name }));
    ok(res, { config: s.metadata.api_access ?? null, grants: listGrants({ secret_id: s.id }), agents });
  }));

  r.put('/api/secrets/:id/api-access', requireUiAuth, wrap(async (req, res) => {
    const s = usableSecret(String(req.params['id']));
    const config = validateConfig(req.body);
    updateSecret(s.id, { metadata: { ...s.metadata, api_access: config } });
    await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: `api: access set (${config.hosts.join(', ')})`.slice(0, 240), action: 'update', caller: 'ui', ip: req.callerIp });
    ok(res, config);
  }));

  r.delete('/api/secrets/:id/api-access', requireUiAuth, wrap(async (req, res) => {
    const s = usableSecret(String(req.params['id']));
    const { api_access: _gone, ...rest } = s.metadata;
    updateSecret(s.id, { metadata: rest });
    await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: 'api: access removed', action: 'update', caller: 'ui', ip: req.callerIp });
    ok(res, { removed: true });
  }));

  // Approve or deny an agent for a credential, whether or not it has asked yet
  r.post('/api/secrets/:id/api-access/grants', requireUiAuth, wrap(async (req, res) => {
    const s = usableSecret(String(req.params['id']));
    const { agent_id, status } = req.body as { agent_id?: string; status?: string };
    if (status !== 'approved' && status !== 'denied') throw new Error('status must be "approved" or "denied"');
    const agent = listAgentKeys().find((a) => a.id === agent_id && a.revoked_at === null);
    if (!agent) throw new Error('Agent key not found or revoked');
    if (!agent.profiles.includes('*') && !agent.profiles.includes(s.profile_id)) throw new Error(`Agent "${agent.name}" cannot read this profile`);
    const g = setGrant(s.id, s.profile_id, agent.id, agent.name, status);
    await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: `api: ${status} for ${agent.name}`, action: 'api_grant', caller: 'ui', ip: req.callerIp });
    ok(res, g);
  }));

  r.post('/api/api-grants/:id', requireUiAuth, wrap(async (req, res) => {
    const g = getGrant(String(req.params['id']));
    const { status } = req.body as { status?: string };
    if (status !== 'approved' && status !== 'denied') throw new Error('status must be "approved" or "denied"');
    const updated = setGrant(g.secret_id, g.profile_id, g.agent_id, g.agent_name, status);
    await writeAudit({ profile_id: g.profile_id, item_id: g.secret_id, item_label: `api: ${status} for ${g.agent_name}`, action: 'api_grant', caller: 'ui', ip: req.callerIp });
    ok(res, updated);
  }));

  r.delete('/api/api-grants/:id', requireUiAuth, wrap(async (req, res) => {
    const g = getGrant(String(req.params['id']));
    deleteGrant(g.id);
    await writeAudit({ profile_id: g.profile_id, item_id: g.secret_id, item_label: `api: access request removed (${g.agent_name})`, action: 'api_grant', caller: 'ui', ip: req.callerIp });
    ok(res, { deleted: true });
  }));
}
