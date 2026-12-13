/**
 * VaultF MCP tool definitions.
 * Shared by both the stdio and HTTP transports.
 *
 * Quick-start for agents:
 *   Set VAULTF_AGENT_KEY in the agent's env.
 *   Call `authenticate` once per session — it auto-reads the session token
 *   from VAULTF_SESSION_FILE (or %LOCALAPPDATA%\VaultF\sessions\current.token).
 *   Pass the returned scoped_token to every subsequent call.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { getSessionsDir } from '../server/paths.js';
import { isLocked } from '../server/session.js';
import { listProfiles } from '../server/profiles.js';
import { listSecrets, getSecret } from '../server/secrets.js';
import { writeAudit } from '../server/audit.js';
import { getProvider } from '../shared/providers.js';
import { agentAuth, verifyAgentToken } from '../server/auth.js';
import type { AgentClaims } from '../server/auth.js';
import { registerMailTools } from '../mail/mcp-tools.js';
import { isMailEnabled } from '../mail/http.js';
import { registerProxyTools } from '../proxy/mcp-tools.js';
import { registerBoardTools, isBoardEnabled } from '../board/mcp-tools.js';
import { BOARD_HOW_TO, MEMORY_HOW_TO } from '../board/guide.js';
import { registerHubTools, isHubEnabled } from '../hub/mcp-tools.js';
import { registerWorkTools } from '../work/mcp-tools.js';

// ─── Session token auto-resolution ───────────────────────────────────────────

export function resolveSessionToken(): string | null {
  // 1. Explicit env var
  if (process.env['VAULTF_SESSION_TOKEN']) {
    return process.env['VAULTF_SESSION_TOKEN'];
  }
  // 2. File path from env
  const filePath = process.env['VAULTF_SESSION_FILE'];
  if (filePath && existsSync(filePath)) {
    return readFileSync(filePath, 'utf8').trim();
  }
  // 3. The data directory (honours VAULT_DATA_DIR, else the platform default)
  const defaultPath = join(getSessionsDir(), 'current.token');
  if (existsSync(defaultPath)) {
    return readFileSync(defaultPath, 'utf8').trim();
  }
  return null;
}

// ─── Response helpers ─────────────────────────────────────────────────────────

function locked() {
  return {
    content: [{ type: 'text' as const, text: 'Error: Vault is locked. Owner must unlock the vault first (open the VaultF UI and enter the passphrase).' }],
    isError: true,
  };
}

function unauthorized(msg: string) {
  return { content: [{ type: 'text' as const, text: `Error: ${msg}` }], isError: true };
}

function json(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

// ─── Build server ─────────────────────────────────────────────────────────────

export interface BuildOptions {
  /**
   * In-process use only (tests, embedding). Over HTTP this must be false: the
   * caller has to present the session token itself, so the endpoint never
   * lends the server's own token file to whoever calls it.
   */
  readLocalSession?: boolean;
}

export function buildMcpServer(opts: BuildOptions = {}): McpServer {
  const readLocal = opts.readLocalSession ?? true;
  const server = new McpServer({ name: 'vaultf', version: '0.1.0' }, {
    instructions: [
      'VaultF is the owner\'s local credential vault. Call authenticate first and pass its scoped_token to every other tool.',
      'When the owner mentions "the VaultF board", "the agent board" or tasks from another agent (Antigravity, Claude...), use the vaultf_board_* tools',
      '(vaultf_board_list to see tasks, vaultf_board_claim, vaultf_board_update to report), not the board or task tools of other connectors such as Vercel.',
      ...(isBoardEnabled() ? [BOARD_HOW_TO, MEMORY_HOW_TO] : []),
    ].join(' '),
  });

  // ── authenticate ──────────────────────────────────────────────────────────
  // Auto-reads the session token from env/file — agent only needs VAULTF_AGENT_KEY.
  server.tool(
    'authenticate',
    [
      'Get a scoped access token. Required before any other call.',
      'The agent key comes from VAULTF_AGENT_KEY env var (or pass agent_key directly).',
      'The session token is read automatically from the default file path — no manual input needed.',
      'Returns: { scoped_token, profiles, expires_at }',
    ].join(' '),
    {
      agent_key: z.string().optional().describe('Agent key. Defaults to VAULTF_AGENT_KEY env var.'),
      session_token: z.string().optional().describe('Session token. Auto-read from file if omitted.'),
    },
    async ({ agent_key, session_token }) => {
      if (isLocked()) return locked();

      const key = agent_key ?? (readLocal ? process.env['VAULTF_AGENT_KEY'] : undefined);
      if (!key) return unauthorized('No agent key provided. Set VAULTF_AGENT_KEY env var or pass agent_key.');

      const token = session_token ?? (readLocal ? resolveSessionToken() : null);
      if (!token) return unauthorized('No session token found. Unlock the vault first (open VaultF UI → enter passphrase).');

      try {
        const result = await agentAuth(key, token, '127.0.0.1');
        return json({ scoped_token: result.scoped_token, profiles: result.profiles, expires_at: result.expires_at });
      } catch (e: unknown) {
        return unauthorized(e instanceof Error ? e.message : 'Auth failed');
      }
    },
  );

  // ── list_profiles ─────────────────────────────────────────────────────────
  server.tool(
    'list_profiles',
    'List all profiles this agent is authorized to access.',
    { scoped_token: z.string() },
    async ({ scoped_token }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token — call authenticate again.'); }
      const all = listProfiles();
      return json(all.filter(p => claims.profiles.includes(p.id)));
    },
  );

  // ── list_secrets ──────────────────────────────────────────────────────────
  server.tool(
    'list_secrets',
    'List secret labels and metadata in a profile. Values are NOT returned — use get_secret or get_secret_by_label to retrieve them.',
    {
      scoped_token: z.string(),
      profile_id: z.string().describe('Profile ID (slug). Get available IDs from list_profiles.'),
      category: z.enum(['credential', 'env', 'note', 'mcp', 'file']).optional().describe('Filter by category.'),
      provider: z.string().optional().describe('Filter by provider id, e.g. "cloudflare" or "github". See list_accounts.'),
    },
    async ({ scoped_token, profile_id, category, provider }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token.'); }
      if (!claims.profiles.includes(profile_id)) return unauthorized(`Not authorized for profile "${profile_id}".`);

      let secrets = listSecrets(profile_id);
      if (category) secrets = secrets.filter(s => s.category === category);
      if (provider) secrets = secrets.filter(s => s.provider === provider.toLowerCase());
      await writeAudit({ profile_id, item_id: null, item_label: null, action: 'list', caller: claims.agent_name, ip: '127.0.0.1' });
      return json(secrets);
    },
  );

  // ── list_accounts ─────────────────────────────────────────────────────────
  server.tool(
    'list_accounts',
    [
      'List the accounts you can use, grouped by service (Cloudflare, GitHub, Zoho...), across every profile this agent may read.',
      'Use it to pick the right account when there are several for one service. Values are NOT returned:',
      'pass the chosen id to get_secret.',
    ].join(' '),
    {
      scoped_token: z.string(),
      provider: z.string().optional().describe('Only this provider id, e.g. "cloudflare".'),
    },
    async ({ scoped_token, provider }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token.'); }

      const want = provider?.toLowerCase();
      const groups = new Map<string, { provider: string; name: string; accounts: unknown[] }>();
      for (const profile of listProfiles().filter(p => claims.profiles.includes(p.id))) {
        for (const s of listSecrets(profile.id)) {
          if (s.category !== 'credential' && s.category !== 'env') continue;
          const pid = s.provider ?? 'other';
          if (want && pid !== want) continue;
          const g = groups.get(pid) ?? { provider: pid, name: getProvider(pid)?.name ?? 'Other', accounts: [] };
          g.accounts.push({
            id: s.id,
            label: s.label,
            profile_id: profile.id,
            profile: profile.display,
            username: s.metadata.username,
            subtype: s.metadata.subtype,
            extras: s.metadata.extras?.map(e => e.key),
          });
          groups.set(pid, g);
        }
        await writeAudit({ profile_id: profile.id, item_id: null, item_label: 'accounts', action: 'list', caller: claims.agent_name, ip: '127.0.0.1' });
      }
      const out = [...groups.values()].sort((a, b) => (a.provider === 'other' ? 1 : b.provider === 'other' ? -1 : a.name.localeCompare(b.name)));
      return json(out);
    },
  );

  // ── get_secret ────────────────────────────────────────────────────────────
  server.tool(
    'get_secret',
    'Get a decrypted secret by ID. Every call is logged in the audit log.',
    {
      scoped_token: z.string(),
      secret_id: z.string().describe('Secret ID from list_secrets.'),
    },
    async ({ scoped_token, secret_id }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token.'); }
      try {
        const s = getSecret(secret_id);
        if (!claims.profiles.includes(s.profile_id)) return unauthorized(`Not authorized for profile "${s.profile_id}".`);
        await writeAudit({ profile_id: s.profile_id, item_id: s.id, item_label: s.label, action: 'read', caller: claims.agent_name, ip: '127.0.0.1' });
        return json({ id: s.id, label: s.label, value: s.value, category: s.category, metadata: s.metadata });
      } catch (e: unknown) {
        return { content: [{ type: 'text' as const, text: `Error: ${e instanceof Error ? e.message : 'Not found'}` }], isError: true };
      }
    },
  );

  // ── get_secret_by_label ───────────────────────────────────────────────────
  server.tool(
    'get_secret_by_label',
    'Find and retrieve a secret by its label (case-insensitive partial match). Useful when you know the name but not the ID.',
    {
      scoped_token: z.string(),
      profile_id: z.string(),
      label: z.string().describe('Label to search for — partial match, case-insensitive.'),
    },
    async ({ scoped_token, profile_id, label }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token.'); }
      if (!claims.profiles.includes(profile_id)) return unauthorized(`Not authorized for profile "${profile_id}".`);

      const summaries = listSecrets(profile_id);
      const needle = label.toLowerCase();
      const matches = summaries.filter(s => s.label.toLowerCase().includes(needle));

      if (!matches.length) return { content: [{ type: 'text' as const, text: `No secret found matching "${label}" in profile "${profile_id}".` }], isError: true };
      if (matches.length > 1) {
        // Multiple matches — return summaries so the agent can pick the right ID
        return json({ multiple_matches: true, matches: matches.map(s => ({ id: s.id, label: s.label, category: s.category })) });
      }

      // Exactly one match — return full decrypted secret
      const s = getSecret(matches[0]!.id);
      await writeAudit({ profile_id, item_id: s.id, item_label: s.label, action: 'read', caller: claims.agent_name, ip: '127.0.0.1' });
      return json({ id: s.id, label: s.label, value: s.value, category: s.category, metadata: s.metadata });
    },
  );

  // ── get_context ───────────────────────────────────────────────────────────
  server.tool(
    'get_context',
    'Get all note-category items for a profile. Use this to load identity context, instructions, or background info for the agent.',
    {
      scoped_token: z.string(),
      profile_id: z.string(),
    },
    async ({ scoped_token, profile_id }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token.'); }
      if (!claims.profiles.includes(profile_id)) return unauthorized(`Not authorized for profile "${profile_id}".`);

      const notes = listSecrets(profile_id).filter(s => s.category === 'note');
      if (!notes.length) return { content: [{ type: 'text' as const, text: 'No notes/context set for this profile.' }] };

      const full = notes.map(n => {
        try { return getSecret(n.id); } catch { return null; }
      }).filter(Boolean);

      await writeAudit({ profile_id, item_id: null, item_label: 'context/notes', action: 'read', caller: claims.agent_name, ip: '127.0.0.1' });
      return json(full.map(n => ({ label: n!.label, value: n!.value })));
    },
  );

  // ── list_mcp_servers ──────────────────────────────────────────────────────
  server.tool(
    'list_mcp_servers',
    'Get MCP server configurations stored in a profile.',
    {
      scoped_token: z.string(),
      profile_id: z.string(),
    },
    async ({ scoped_token, profile_id }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token.'); }
      if (!claims.profiles.includes(profile_id)) return unauthorized(`Not authorized for profile "${profile_id}".`);

      const mcpItems = listSecrets(profile_id).filter(s => s.category === 'mcp');
      await writeAudit({ profile_id, item_id: null, item_label: 'mcp_servers', action: 'list', caller: claims.agent_name, ip: '127.0.0.1' });
      return json(mcpItems);
    },
  );

  // ── create_secret (write-scoped only) ─────────────────────────────────────
  server.tool(
    'create_secret',
    'Create a new secret in a profile. Requires the agent key to have write permission.',
    {
      scoped_token: z.string(),
      profile_id: z.string(),
      category: z.enum(['credential', 'env', 'note', 'mcp', 'file']),
      label: z.string().describe('Human-readable name for this secret.'),
      value: z.string().describe('The primary secret value.'),
      metadata: z.record(z.string(), z.unknown()).optional().describe('Optional metadata (url, username, notes, extras, etc.)'),
    },
    async ({ scoped_token, profile_id, category, label, value, metadata }) => {
      if (isLocked()) return locked();
      let claims: AgentClaims;
      try { claims = await verifyAgentToken(scoped_token); } catch { return unauthorized('Invalid or expired token.'); }
      if (!claims.profiles.includes(profile_id)) return unauthorized(`Not authorized for profile "${profile_id}".`);
      if (!claims.can_write) return unauthorized('This agent key is read-only. Generate a new key with write permission from the VaultF UI.');

      const { createSecret: createSec } = await import('../server/secrets.js');
      // API access settings are the owner's to set: an agent cannot allowlist hosts for a key
      const { api_access: _ignored, ...safeMeta } = (metadata ?? {}) as Record<string, unknown>;
      const s = createSec({ profile_id, category, label, value, metadata: safeMeta as never });
      await writeAudit({ profile_id, item_id: s.id, item_label: s.label, action: 'create', caller: claims.agent_name, ip: '127.0.0.1' });
      return json({ id: s.id, label: s.label, category: s.category });
    },
  );

  // ── credential_request (vault-proxied API calls) ──────────────────────────
  registerProxyTools(server);

  // ── board_* (agent-to-agent tasks and notes; BOARD_ENABLED=false turns off) ─
  if (isBoardEnabled()) registerBoardTools(server);

  // ── vaultf_project_* / vaultf_lock_* (projects, file and area locks) ──────
  if (isBoardEnabled()) registerWorkTools(server);

  // ── vaultf_hub_* (the owner's other MCP servers, shared; HUB_ENABLED=false turns off)
  if (isHubEnabled()) registerHubTools(server);

  // ── mail_* (opt-in: MAIL_ENABLED=true) ───────────────────────────────────
  if (isMailEnabled()) registerMailTools(server);

  return server;
}
