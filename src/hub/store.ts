/**
 * Hub storage: upstream server configs (encrypted, like secrets), which agent
 * may use which upstream tools, and the last tool list each upstream reported
 * (so agents can see tools without starting every upstream).
 */
import { randomBytes } from 'node:crypto';
import { getDb } from '../server/db.js';
import { getKey } from '../server/session.js';
import { encryptField, decryptField } from '../server/crypto.js';
import { getSecret } from '../server/secrets.js';
import { listAgentKeys } from '../server/auth.js';
import { publish } from '../server/events.js';
import { ALL_TOOLS, HubError, LIMITS, NS_SEP } from './types.js';
import type { HubAccess, HubBinding, HubServer, HubServerConfig, HubToolInfo } from './types.js';

interface Row {
  id: string; name: string; enabled: number; config: string; tools_cache: string | null;
  created_at: number; updated_at: number;
}

// ─── Revision: goes up on any change agents would see in their tool list ────

const BOOT = randomBytes(3).toString('hex');
let rev = 0;
export function hubRev(): string { return `${BOOT}.${rev}`; }
export function bumpRev(): void {
  rev++;
  publish({ type: 'hub', rev: hubRev() });
}

// ─── Validation ──────────────────────────────────────────────────────────────

const NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const ENV_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER_RE = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;
/** Hop-by-hop and transport headers the hub sets itself. */
const RESERVED_HEADERS = new Set(['host', 'content-length', 'content-type', 'accept', 'connection', 'mcp-session-id', 'mcp-protocol-version', 'transfer-encoding']);

export function validateName(name: unknown): string {
  const n = String(name ?? '').trim().toLowerCase();
  if (!n || n.length > LIMITS.nameMax || !NAME_RE.test(n) || n.includes(NS_SEP) || n.endsWith('-')) {
    throw new HubError(`Name must be 1-${LIMITS.nameMax} lowercase letters, digits or "-" (it becomes the tool prefix, e.g. "graphify")`);
  }
  return n;
}

function cleanBindings(list: unknown, kind: 'env' | 'header'): HubBinding[] {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new HubError(`${kind === 'env' ? 'env' : 'headers'} must be a list`);
  if (list.length > LIMITS.maxBindings) throw new HubError(`At most ${LIMITS.maxBindings} ${kind === 'env' ? 'variables' : 'headers'}`);
  const seen = new Set<string>();
  return list.map((raw) => {
    const b = (raw ?? {}) as Record<string, unknown>;
    const name = String(b['name'] ?? '').trim();
    if (kind === 'env' && !ENV_RE.test(name)) throw new HubError(`"${name}" is not a valid environment variable name`);
    if (kind === 'header') {
      if (!HEADER_RE.test(name)) throw new HubError(`"${name}" is not a valid header name`);
      if (RESERVED_HEADERS.has(name.toLowerCase())) throw new HubError(`The hub sets the ${name} header itself`);
    }
    const key = kind === 'header' ? name.toLowerCase() : name;
    if (seen.has(key)) throw new HubError(`${name} is set twice`);
    seen.add(key);
    const out: HubBinding = { name };
    const secretId = b['secret_id'] ? String(b['secret_id']) : '';
    if (secretId) {
      try { getSecret(secretId); } catch { throw new HubError(`${name}: the vault item it points to no longer exists`); }
      out.secret_id = secretId;
      const field = b['field'] ? String(b['field']) : 'value';
      if (!['value', 'secret_value', 'username'].includes(field) && !field.startsWith('extra:')) {
        throw new HubError(`${name}: field must be value, secret_value, username or extra:<key>`);
      }
      if (field !== 'value') out.field = field;
    } else {
      out.value = String(b['value'] ?? '');
    }
    if (b['prefix']) out.prefix = String(b['prefix']);
    const all = `${out.prefix ?? ''}${out.value ?? ''}`;
    if (/[\r\n\0]/.test(all)) throw new HubError(`${name}: value contains a line break`);
    return out;
  });
}

export function validateConfig(input: unknown): HubServerConfig {
  const c = (input ?? {}) as Record<string, unknown>;
  const transport = c['transport'];
  if (transport !== 'stdio' && transport !== 'http') throw new HubError('transport must be "stdio" or "http"');
  const out: HubServerConfig = { transport };
  if (c['description']) out.description = String(c['description']).slice(0, 300);

  if (transport === 'stdio') {
    const command = String(c['command'] ?? '').trim();
    if (!command) throw new HubError('A stdio server needs a command, e.g. "npx" or "node"');
    if (/[\r\n\0]/.test(command)) throw new HubError('command contains a line break');
    out.command = command;
    const args = c['args'] ?? [];
    if (!Array.isArray(args) || args.length > LIMITS.maxArgs) throw new HubError(`args must be a list of at most ${LIMITS.maxArgs} strings`);
    out.args = args.map((a) => String(a));
    if (c['cwd']) out.cwd = String(c['cwd']);
    out.env = cleanBindings(c['env'], 'env');
  } else {
    let url: URL;
    try { url = new URL(String(c['url'] ?? '')); } catch { throw new HubError('An http server needs a full URL, e.g. https://mcp.example.com/mcp'); }
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
      throw new HubError('Use https (plain http only for servers on this PC)');
    }
    if (url.username || url.password) throw new HubError('Put credentials in a header from the vault, not in the URL');
    out.url = url.toString();
    out.headers = cleanBindings(c['headers'], 'header');
  }

  const disabled = c['disabled_tools'] ?? [];
  if (!Array.isArray(disabled)) throw new HubError('disabled_tools must be a list');
  out.disabled_tools = [...new Set(disabled.map((t) => String(t)))];
  if (c['timeout_ms'] !== undefined && c['timeout_ms'] !== null && c['timeout_ms'] !== '') {
    const t = Number(c['timeout_ms']);
    if (!Number.isFinite(t) || t < 1000 || t > LIMITS.maxTimeoutMs) throw new HubError(`timeout_ms must be 1000-${LIMITS.maxTimeoutMs}`);
    out.timeout_ms = Math.round(t);
  }
  return out;
}

// ─── Servers ─────────────────────────────────────────────────────────────────

function toServer(r: Row): HubServer {
  return {
    id: r.id,
    name: r.name,
    enabled: r.enabled === 1,
    config: JSON.parse(decryptField(r.config, getKey())) as HubServerConfig,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

export function listServers(): HubServer[] {
  const rows = getDb().prepare(`SELECT * FROM hub_servers ORDER BY name`).all() as Row[];
  return rows.map(toServer);
}

export function getServer(id: string): HubServer {
  const r = getDb().prepare(`SELECT * FROM hub_servers WHERE id = ?`).get(id) as Row | undefined;
  if (!r) throw new HubError(`Hub server "${id}" not found`);
  return toServer(r);
}

export function findServerByName(name: string): HubServer | null {
  const r = getDb().prepare(`SELECT * FROM hub_servers WHERE name = ?`).get(name) as Row | undefined;
  return r ? toServer(r) : null;
}

export function createServer(input: { name: unknown; enabled?: unknown; config: unknown }): HubServer {
  const name = validateName(input.name);
  if (findServerByName(name)) throw new HubError(`A hub server named "${name}" already exists`);
  const config = validateConfig(input.config);
  const now = Date.now();
  const id = `hub_${randomBytes(8).toString('hex')}`;
  getDb().prepare(`INSERT INTO hub_servers (id, name, enabled, config, tools_cache, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?)`)
    .run(id, name, input.enabled === false ? 0 : 1, encryptField(JSON.stringify(config), getKey()), now, now);
  bumpRev();
  return getServer(id);
}

export function updateServer(id: string, patch: { name?: unknown; enabled?: unknown; config?: unknown }): HubServer {
  const cur = getServer(id);
  const name = patch.name !== undefined ? validateName(patch.name) : cur.name;
  if (name !== cur.name && findServerByName(name)) throw new HubError(`A hub server named "${name}" already exists`);
  const config = patch.config !== undefined ? validateConfig(patch.config) : cur.config;
  const enabled = patch.enabled !== undefined ? patch.enabled !== false : cur.enabled;
  // A new command or URL may serve other tools: forget the old list
  const sameTarget = JSON.stringify([cur.config.transport, cur.config.command, cur.config.args, cur.config.url])
    === JSON.stringify([config.transport, config.command, config.args, config.url]);
  getDb().prepare(`UPDATE hub_servers SET name = ?, enabled = ?, config = ?, updated_at = ?${sameTarget ? '' : ', tools_cache = NULL'} WHERE id = ?`)
    .run(name, enabled ? 1 : 0, encryptField(JSON.stringify(config), getKey()), Date.now(), id);
  bumpRev();
  return getServer(id);
}

export function deleteServer(id: string): void {
  getServer(id);
  getDb().prepare(`DELETE FROM hub_servers WHERE id = ?`).run(id);
  bumpRev();
}

// ─── Tool list cache ─────────────────────────────────────────────────────────

export function cachedTools(id: string): HubToolInfo[] | null {
  const r = getDb().prepare(`SELECT tools_cache FROM hub_servers WHERE id = ?`).get(id) as { tools_cache: string | null } | undefined;
  if (!r?.tools_cache) return null;
  try { return JSON.parse(r.tools_cache) as HubToolInfo[]; } catch { return null; }
}

export function saveTools(id: string, tools: HubToolInfo[]): void {
  const json = JSON.stringify(tools);
  const r = getDb().prepare(`SELECT tools_cache FROM hub_servers WHERE id = ?`).get(id) as { tools_cache: string | null } | undefined;
  if (!r || r.tools_cache === json) return;
  getDb().prepare(`UPDATE hub_servers SET tools_cache = ? WHERE id = ?`).run(json, id);
  bumpRev();
}

// ─── Access (per agent, per server, per tool) ────────────────────────────────

export function listAccess(serverId?: string): HubAccess[] {
  const rows = (serverId
    ? getDb().prepare(`SELECT * FROM hub_access WHERE server_id = ?`).all(serverId)
    : getDb().prepare(`SELECT * FROM hub_access`).all()) as Array<{ server_id: string; agent_id: string; tools: string }>;
  return rows.map((r) => ({ server_id: r.server_id, agent_id: r.agent_id, tools: JSON.parse(r.tools) as string[] }));
}

/** tools: ["*"] for every tool, a list of upstream tool names, or [] to remove access. */
export function setAccess(serverId: string, agentId: string, tools: unknown): HubAccess | null {
  getServer(serverId);
  if (!listAgentKeys().some((a) => a.id === agentId && !a.revoked_at)) throw new HubError('Unknown or revoked agent');
  if (!Array.isArray(tools)) throw new HubError('tools must be a list ("*" for all)');
  const list = [...new Set(tools.map((t) => String(t)).filter(Boolean))];
  if (!list.length) {
    getDb().prepare(`DELETE FROM hub_access WHERE server_id = ? AND agent_id = ?`).run(serverId, agentId);
    bumpRev();
    return null;
  }
  const value = list.includes(ALL_TOOLS) ? [ALL_TOOLS] : list;
  getDb().prepare(`INSERT INTO hub_access (server_id, agent_id, tools, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(server_id, agent_id) DO UPDATE SET tools = excluded.tools, updated_at = excluded.updated_at`)
    .run(serverId, agentId, JSON.stringify(value), Date.now());
  bumpRev();
  return { server_id: serverId, agent_id: agentId, tools: value };
}

/** May this agent call this upstream tool? Disabled servers and tools count as no. */
export function mayUse(agentId: string, server: HubServer, tool: string): boolean {
  if (!server.enabled) return false;
  if (server.config.disabled_tools?.includes(tool)) return false;
  const a = listAccess(server.id).find((x) => x.agent_id === agentId);
  if (!a) return false;
  return a.tools.includes(ALL_TOOLS) || a.tools.includes(tool);
}

// ─── Names ───────────────────────────────────────────────────────────────────

/** "graphify" + "search" -> "graphify__search". Characters MCP does not allow become "_". */
export function namespaced(server: string, tool: string): string {
  return `${server}${NS_SEP}${tool.replace(/[^A-Za-z0-9_.-]/g, '_')}`;
}

/** Splits "graphify__search" at the first "__" (server names cannot contain it). */
export function splitName(full: string): { server: string; tool: string } | null {
  const i = full.indexOf(NS_SEP);
  if (i <= 0) return null;
  return { server: full.slice(0, i), tool: full.slice(i + NS_SEP.length) };
}
