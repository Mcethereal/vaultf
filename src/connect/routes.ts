/**
 * Owner UI routes for the "Connect an agent" wizard. The new agent key is
 * written into the agent app's config by the server and is never sent to
 * the browser.
 */
import type { Router, Request, Response } from 'express';
import { requireUiAuth } from '../server/middleware.js';
import { writeAudit } from '../server/audit.js';
import { createAgentKey, rotateAgentKey, listAgentKeys, deleteUnusedAgentKey, updateAgentProfile } from '../server/auth.js';
import { listProfiles } from '../server/profiles.js';
import { redactText } from '../shared/redact.js';
import {
  CLIENTS, ConnectError, checkKey, detectClients, isClientId, nextSteps, resolveCustomConfigPath, restartClaudeDesktop, writeClientConfig, claudeDesktopPids,
} from './clients.js';

function ok<T>(res: Response, data: T, status = 200) { res.status(status).json({ ok: true, data }); }

function wrap(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response) => {
    fn(req, res).catch((e: unknown) => {
      const msg = e instanceof ConnectError ? e.message : redactText(e instanceof Error ? e.message : 'Request failed');
      res.status(400).json({ ok: false, error: msg });
    });
  };
}

export function registerConnectRoutes(r: Router): void {
  r.get('/api/connect/clients', requireUiAuth, wrap(async (_req, res) => {
    ok(res, { clients: detectClients(), platform: process.platform });
  }));

  /**
   * Body: { client, name, profiles, can_write, agent_id?, config_path? }. With agent_id the
   * existing agent gets a new key (its name, skills and board history stay).
   */
  r.post('/api/connect', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { client?: unknown; name?: unknown; profiles?: unknown; can_write?: unknown; agent_id?: unknown; config_path?: unknown };
    if (!isClientId(b.client)) throw new ConnectError(`client must be one of: ${Object.keys(CLIENTS).join(', ')}`);
    const client = b.client;
    let configPath: string | undefined;
    if (client === 'custom') {
      if (typeof b.config_path !== 'string' || !b.config_path.trim()) {
        throw new ConnectError("Enter the path to the app's mcp.json file");
      }
      configPath = resolveCustomConfigPath(b.config_path);
    }
    const profiles = Array.isArray(b.profiles) ? b.profiles.map(String) : [];
    if (!profiles.length) throw new ConnectError('Pick at least one profile');
    if (profiles.includes('*') && profiles.length !== 1) throw new ConnectError('Use either all profiles or a list, not both');
    const known = new Set(listProfiles().map((p) => p.id));
    const unknown = profiles.filter((p) => p !== '*' && !known.has(p));
    if (unknown.length) throw new ConnectError(`Unknown profile(s): ${unknown.join(', ')}`);
    const canWrite = b.can_write === true;

    let id: string; let rawKey: string; let name: string; let fresh = false;
    if (typeof b.agent_id === 'string' && b.agent_id) {
      const existing = listAgentKeys().find((a) => a.id === b.agent_id);
      if (!existing) throw new ConnectError('Agent key not found');
      ({ id, raw_key: rawKey } = rotateAgentKey(existing.id, { profiles, canWrite, client }));
      name = existing.name;
    } else {
      name = String(b.name ?? '').trim();
      if (!name) throw new ConnectError('Give the agent a name');
      if (name.length > 64) throw new ConnectError('Name is too long (64 characters at most)');
      ({ id, raw_key: rawKey } = await createAgentKey(name, profiles, canWrite, { client }));
      fresh = true;
    }

    let written;
    try {
      written = writeClientConfig(client, rawKey, configPath ? { configPath } : undefined);
    } catch (e) {
      if (fresh) deleteUnusedAgentKey(id);
      throw e;
    }
    await writeAudit({ profile_id: null, item_id: id, item_label: `agent:${name} connected to ${CLIENTS[client].name}`, action: 'agent_connect', caller: 'ui', ip: req.callerIp });

    // A real round trip through the bridge the app will start
    const check = await checkKey(rawKey);
    rawKey = '';

    ok(res, {
      agent: { id, name },
      client,
      files: written.files,
      backups: written.backups,
      check,
      next_steps: nextSteps(client),
      claude_desktop_running: client === 'claude-desktop' ? claudeDesktopPids().length > 0 : undefined,
    });
  }));

  r.post('/api/connect/restart-claude-desktop', requireUiAuth, wrap(async (req, res) => {
    const result = restartClaudeDesktop();
    await writeAudit({ profile_id: null, item_id: null, item_label: `Claude Desktop restart: ${result.ok ? 'ok' : 'failed'}`, action: 'agent_update', caller: 'ui', ip: req.callerIp });
    ok(res, result);
  }));

  /** Owner edits an agent's skills and description (agents can set their own with vaultf_board_profile). */
  r.put('/api/agents/:id', requireUiAuth, wrap(async (req, res) => {
    const b = req.body as { skills?: unknown; about?: unknown };
    const a = updateAgentProfile(String(req.params['id']), { ...(b.skills !== undefined ? { skills: b.skills } : {}), ...(b.about !== undefined ? { about: b.about } : {}) });
    await writeAudit({ profile_id: null, item_id: a.id, item_label: `agent:${a.name} profile (${a.skills.join(', ') || 'no skills'})`, action: 'agent_update', caller: 'ui', ip: req.callerIp });
    ok(res, a);
  }));
}
