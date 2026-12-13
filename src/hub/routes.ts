/**
 * Owner UI routes for the MCP hub: add upstream servers, choose which agents
 * may use which tools, start, stop, restart and test upstreams. Only the
 * owner (UI token) can change any of it; agents only call tools.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from '../server/middleware.js';
import { writeAudit } from '../server/audit.js';
import { getSecret } from '../server/secrets.js';
import { listAgentKeys } from '../server/auth.js';
import { redactText } from '../shared/redact.js';
import {
  cachedTools, createServer, deleteServer, getServer, hubRev, listAccess, listServers, namespaced, setAccess, updateServer,
} from './store.js';
import { dropUpstream, restartUpstream, stopUpstream, upstreamStatus } from './manager.js';
import { HubError } from './types.js';
import type { HubBinding, HubServer } from './types.js';

function ok<T>(res: Response, data: T, status = 200) { res.status(status).json({ ok: true, data }); }

function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      const msg = e instanceof HubError ? e.message : redactText(e instanceof Error ? e.message : 'Request failed');
      res.status(400).json({ ok: false, error: msg });
    });
  };
}

/** Bindings for the UI: vault references carry the item's label, never its value. */
function showBindings(list: HubBinding[] | undefined) {
  return (list ?? []).map((b) => {
    if (!b.secret_id) return b;
    let label = '(deleted vault item)';
    let profile_id: string | null = null;
    try { const s = getSecret(b.secret_id); label = s.label; profile_id = s.profile_id; } catch { /* gone */ }
    return { ...b, secret_label: label, secret_profile: profile_id };
  });
}

function view(s: HubServer) {
  const tools = cachedTools(s.id) ?? [];
  return {
    id: s.id, name: s.name, enabled: s.enabled, created_at: s.created_at, updated_at: s.updated_at,
    config: { ...s.config, env: showBindings(s.config.env), headers: showBindings(s.config.headers) },
    status: upstreamStatus(s.id),
    tools: tools.map((t) => ({
      name: t.name, full_name: namespaced(s.name, t.name), description: t.description ?? '',
      disabled: s.config.disabled_tools?.includes(t.name) ?? false,
      read_only: (t.annotations as { readOnlyHint?: boolean } | undefined)?.readOnlyHint === true,
    })),
    access: listAccess(s.id),
  };
}

async function audit(req: Request, label: string, id: string | null = null) {
  await writeAudit({ profile_id: null, item_id: id, item_label: `hub: ${label}`.slice(0, 200), action: 'hub_update', caller: 'ui', ip: req.callerIp });
}

export function registerHubRoutes(r: Router): void {
  r.get('/api/hub', requireUiAuth, wrap(async (_req, res) => {
    const agents = listAgentKeys().filter((a) => !a.revoked_at).map((a) => ({ id: a.id, name: a.name }));
    ok(res, { rev: hubRev(), enabled: process.env['HUB_ENABLED'] !== 'false', servers: listServers().map(view), agents });
  }));

  r.post('/api/hub', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { name?: unknown; enabled?: unknown; config?: unknown };
    const s = createServer({ name: b.name, enabled: b.enabled, config: b.config });
    await audit(req, `added server ${s.name}`, s.id);
    ok(res, view(s), 201);
  }));

  r.put('/api/hub/:id', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const b = req.body as { name?: unknown; enabled?: unknown; config?: unknown };
    const s = updateServer(id, b);
    await stopUpstream(id); // the next call starts the new settings
    await audit(req, `changed server ${s.name}`, id);
    ok(res, view(getServer(id)));
  }));

  r.delete('/api/hub/:id', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const s = getServer(id);
    await dropUpstream(id);
    deleteServer(id);
    await audit(req, `removed server ${s.name}`, id);
    ok(res, { deleted: true });
  }));

  /** Start (or restart) and list tools: the owner's "Test" button. */
  r.post('/api/hub/:id/restart', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const s = getServer(id);
    try {
      const tools = await restartUpstream(id);
      await audit(req, `started ${s.name} (${tools.length} tools)`, id);
      ok(res, view(getServer(id)));
    } catch (e) {
      await audit(req, `start of ${s.name} failed`, id);
      throw e;
    }
  }));

  r.post('/api/hub/:id/stop', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const s = getServer(id);
    await stopUpstream(id);
    await audit(req, `stopped ${s.name}`, id);
    ok(res, view(getServer(id)));
  }));

  /** body: { agent_id, tools: ["*"] | ["search", ...] | [] } */
  r.put('/api/hub/:id/access', requireUiAuth, wrap(async (req, res) => {
    const id = String(req.params['id']);
    const b = req.body as { agent_id?: unknown; tools?: unknown };
    const agentId = String(b.agent_id ?? '');
    const a = setAccess(id, agentId, b.tools);
    const agent = listAgentKeys().find((k) => k.id === agentId)?.name ?? agentId;
    const s = getServer(id);
    await audit(req, a ? `${agent} may use ${s.name}: ${a.tools.join(', ')}` : `${agent} may no longer use ${s.name}`, id);
    ok(res, view(s));
  }));
}
