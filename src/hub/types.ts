/**
 * Shared MCP hub: VaultF connects to the owner's other MCP servers once and
 * hands their tools to every agent it allows, under namespaced names
 * (<server>__<tool>). Upstream secrets stay in the vault: they are resolved
 * only when VaultF starts the upstream, and never shown to agents.
 */

export type HubTransport = 'stdio' | 'http';

/**
 * An environment variable (stdio) or request header (http) for an upstream.
 * Either a literal value, or a reference to a vault secret, which VaultF
 * reads only when it starts the upstream.
 */
export interface HubBinding {
  name: string;
  /** Literal value. For things that are not secret (a workspace name, a region). */
  value?: string;
  /** Vault secret id. The value is read at start time and never leaves VaultF. */
  secret_id?: string;
  /** Which part of the secret: "value" (default), "secret_value", "username" or "extra:<key>". */
  field?: string;
  /** Put in front of the value, e.g. "Bearer ". */
  prefix?: string;
}

export interface HubServerConfig {
  transport: HubTransport;
  description?: string;
  // stdio
  command?: string;
  args?: string[];
  cwd?: string;
  env?: HubBinding[];
  // http (Streamable HTTP, with a fallback to the older HTTP+SSE transport)
  url?: string;
  headers?: HubBinding[];
  /** Upstream tools no agent may use, whatever their access says. */
  disabled_tools?: string[];
  /** Per tool call, ms. Default 60000, at most 600000. */
  timeout_ms?: number;
}

export interface HubServer {
  id: string;
  /** Namespace: lowercase letters, digits and "-". Tools appear as <name>__<tool>. */
  name: string;
  enabled: boolean;
  config: HubServerConfig;
  created_at: number;
  updated_at: number;
}

/** One upstream tool, as the hub last saw it. Schemas are not secret. */
export interface HubToolInfo {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export type UpstreamState = 'stopped' | 'starting' | 'ready' | 'error';

export interface UpstreamStatus {
  state: UpstreamState;
  pid: number | null;
  tools: number;
  last_error: string | null;
  restarts: number;
  started_at: number | null;
  last_used_at: number | null;
  /** When a crashed upstream may start again (backoff), or null. */
  retry_at: number | null;
  /** Last lines the upstream wrote to stderr, with vault secrets masked. */
  log: string[];
}

/** "*" means every tool of the server (except disabled_tools). */
export type HubAccess = { server_id: string; agent_id: string; tools: string[] };

export const NS_SEP = '__';
export const ALL_TOOLS = '*';

export const LIMITS = {
  nameMax: 32,
  toolNameMax: 128,
  defaultTimeoutMs: 60_000,
  maxTimeoutMs: 600_000,
  connectTimeoutMs: 60_000,
  logLines: 60,
  maxBindings: 40,
  maxArgs: 64,
} as const;

export class HubError extends Error {}
