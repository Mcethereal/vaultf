/**
 * Upstream lifecycle. One MCP client per upstream server, shared by every
 * agent that may use it (the upstream acts as the owner either way).
 *
 *   start      lazily, on the first call or tool listing that needs it
 *   crash      the next call starts it again, after a backoff that grows
 *              with each crash (1s, 2s, 4s ... 60s) and resets once it ran
 *              for 5 minutes
 *   idle       stdio upstreams unused for HUB_IDLE_MINUTES (15) are stopped
 *   lock       every upstream stops: they were started with secrets from
 *              the unlocked vault
 *   config     a changed or deleted server stops; the next call starts the
 *              new config
 *
 * Upstream stderr is kept as a short log for the owner, with the vault
 * values the upstream was given masked out. Tool results are scrubbed the
 * same way before they reach an agent.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { getSecret } from '../server/secrets.js';
import { isLocked, onLock } from '../server/session.js';
import { redactText } from '../shared/redact.js';
import { secretVariants, scrubSecrets, scrubError } from '../proxy/redact.js';
import { getServer, listServers, saveTools, bumpRev } from './store.js';
import { HubError, LIMITS } from './types.js';
import type { HubBinding, HubServer, HubToolInfo, UpstreamStatus, UpstreamState } from './types.js';

const VERSION = '0.1.0';
const HEALTHY_MS = 5 * 60_000;
const MAX_BACKOFF_MS = 60_000;
/** A call waits this long for a crashed upstream's backoff before giving up. */
const WAIT_FOR_RETRY_MS = 5_000;

function idleMs(): number {
  const m = Number(process.env['HUB_IDLE_MINUTES'] ?? 15);
  return (Number.isFinite(m) && m > 0 ? m : 15) * 60_000;
}

/** Reads a binding's value. Vault values are read here and nowhere else. */
function resolveBinding(b: HubBinding): { value: string; secret: string | null } {
  if (!b.secret_id) return { value: `${b.prefix ?? ''}${b.value ?? ''}`, secret: null };
  let s;
  try { s = getSecret(b.secret_id); } catch { throw new HubError(`${b.name}: its vault item no longer exists`); }
  const field = b.field ?? 'value';
  let v: string | undefined;
  if (field === 'value') v = s.value;
  else if (field === 'secret_value') v = s.metadata.secret_value;
  else if (field === 'username') v = s.metadata.username;
  else if (field.startsWith('extra:')) v = s.metadata.extras?.find((e) => e.key === field.slice(6))?.value;
  if (!v) throw new HubError(`${b.name}: "${s.label}" has no ${field}`);
  return { value: `${b.prefix ?? ''}${v}`, secret: v };
}

class Upstream {
  state: UpstreamState = 'stopped';
  client: Client | null = null;
  transport: Transport | null = null;
  pid: number | null = null;
  lastError: string | null = null;
  restarts = 0;
  crashes = 0;
  startedAt: number | null = null;
  lastUsedAt: number | null = null;
  retryAt: number | null = null;
  log: string[] = [];
  tools: HubToolInfo[] = [];
  private starting: Promise<void> | null = null;
  private stopping = false;
  private variants: string[] = [];

  constructor(readonly id: string) {}

  status(): UpstreamStatus {
    return {
      state: this.state, pid: this.pid, tools: this.tools.length, last_error: this.lastError,
      restarts: this.restarts, started_at: this.startedAt, last_used_at: this.lastUsedAt,
      retry_at: this.retryAt && this.retryAt > Date.now() ? this.retryAt : null, log: [...this.log],
    };
  }

  scrub(text: string): string { return scrubSecrets(text, this.variants); }

  private addLog(chunk: string): void {
    for (const line of chunk.split(/\r?\n/)) {
      if (!line.trim()) continue;
      this.log.push(scrubError(line, this.variants).slice(0, 500));
    }
    if (this.log.length > LIMITS.logLines) this.log.splice(0, this.log.length - LIMITS.logLines);
  }

  async ensure(): Promise<Client> {
    if (this.state === 'ready' && this.client) return this.client;
    if (this.starting) { await this.starting; return this.ensure(); }
    if (this.retryAt && this.retryAt > Date.now()) {
      const wait = this.retryAt - Date.now();
      if (wait > WAIT_FOR_RETRY_MS) {
        throw new HubError(`Upstream crashed and restarts in ${Math.ceil(wait / 1000)}s. Last error: ${this.lastError ?? 'unknown'}`);
      }
      await new Promise((r) => setTimeout(r, wait));
    }
    this.starting = this.start().finally(() => { this.starting = null; });
    await this.starting;
    if (!this.client) throw new HubError(this.lastError ?? 'Upstream did not start');
    return this.client;
  }

  private async start(): Promise<void> {
    if (isLocked()) throw new HubError('Vault is locked');
    const server = getServer(this.id);
    if (!server.enabled) throw new HubError(`Hub server "${server.name}" is turned off`);
    this.state = 'starting';
    this.lastError = null;
    if (this.startedAt !== null) this.restarts++;
    const secrets: string[] = [];
    try {
      const transport = this.makeTransport(server, secrets);
      this.variants = secretVariants(secrets);
      const client = new Client({ name: 'vaultf-hub', version: VERSION });
      client.setNotificationHandler(ToolListChangedNotificationSchema, () => { void this.refreshTools().catch(() => undefined); });
      client.onclose = () => this.onClosed(client);
      client.onerror = (e) => this.addLog(`[transport] ${e.message}`);
      await this.connect(client, transport, server);
      this.client = client;
      this.pid = transport instanceof StdioClientTransport ? transport.pid : null;
      this.startedAt = Date.now();
      this.lastUsedAt = Date.now();
      this.state = 'ready';
      await this.refreshTools();
    } catch (e) {
      const msg = this.scrubMsg(e);
      await this.teardown();
      this.state = 'error';
      this.lastError = msg;
      this.crashes++;
      this.retryAt = Date.now() + this.backoff();
      bumpRev();
      throw new HubError(`Could not start "${server.name}": ${msg}`);
    }
  }

  private scrubMsg(e: unknown): string {
    return scrubError(e instanceof Error ? e.message : String(e), this.variants).slice(0, 500);
  }

  private backoff(): number {
    return Math.min(1000 * 2 ** Math.max(this.crashes - 1, 0), MAX_BACKOFF_MS);
  }

  private makeTransport(server: HubServer, secrets: string[]): Transport {
    const c = server.config;
    if (c.transport === 'stdio') {
      const env: Record<string, string> = { ...getDefaultEnvironment() };
      for (const b of c.env ?? []) {
        const r = resolveBinding(b);
        env[b.name] = r.value;
        if (r.secret) secrets.push(r.secret);
      }
      const t = new StdioClientTransport({
        command: c.command!, args: c.args ?? [], env, stderr: 'pipe',
        ...(c.cwd ? { cwd: c.cwd } : {}),
      });
      t.stderr?.on('data', (d: Buffer) => this.addLog(d.toString('utf8')));
      return t;
    }
    const headers: Record<string, string> = {};
    for (const b of c.headers ?? []) {
      const r = resolveBinding(b);
      headers[b.name] = r.value;
      if (r.secret) secrets.push(r.secret);
    }
    return new StreamableHTTPClientTransport(new URL(c.url!), { requestInit: { headers } });
  }

  private async connect(client: Client, transport: Transport, server: HubServer): Promise<void> {
    const timeout = LIMITS.connectTimeoutMs;
    try {
      await client.connect(transport, { timeout });
      this.transport = transport;
    } catch (e) {
      // Older servers speak HTTP+SSE: the spec's backwards-compatible fallback
      if (server.config.transport !== 'http') throw e;
      this.addLog(`[hub] Streamable HTTP failed (${this.scrubMsg(e)}), trying HTTP+SSE`);
      await transport.close().catch(() => undefined);
      const headers: Record<string, string> = {};
      for (const b of server.config.headers ?? []) headers[b.name] = resolveBinding(b).value;
      const sse = new SSEClientTransport(new URL(server.config.url!), { requestInit: { headers } });
      await client.connect(sse, { timeout });
      this.transport = sse;
    }
  }

  async refreshTools(): Promise<HubToolInfo[]> {
    const client = this.client;
    if (!client) return this.tools;
    const out: HubToolInfo[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 50; page++) {
      const r = await client.listTools(cursor ? { cursor } : undefined, { timeout: 30_000 });
      for (const t of r.tools) {
        out.push({
          name: t.name,
          ...(t.title ? { title: t.title } : {}),
          ...(t.description ? { description: t.description } : {}),
          inputSchema: t.inputSchema as Record<string, unknown>,
          ...(t.annotations ? { annotations: t.annotations as Record<string, unknown> } : {}),
        });
      }
      cursor = r.nextCursor;
      if (!cursor) break;
    }
    this.tools = out;
    saveTools(this.id, out);
    return out;
  }

  async call(tool: string, args: Record<string, unknown>, timeoutMs: number): Promise<CallToolResult> {
    const client = await this.ensure();
    this.lastUsedAt = Date.now();
    if (this.startedAt && Date.now() - this.startedAt > HEALTHY_MS) { this.crashes = 0; this.retryAt = null; }
    const r = await client.callTool({ name: tool, arguments: args }, undefined, {
      timeout: timeoutMs, resetTimeoutOnProgress: true, maxTotalTimeout: LIMITS.maxTimeoutMs,
    }) as CallToolResult;
    this.lastUsedAt = Date.now();
    return this.scrubResult(r);
  }

  /** Masks any vault value the upstream echoes back. */
  scrubResult(r: CallToolResult): CallToolResult {
    if (!this.variants.length) return r;
    const text = JSON.stringify(r);
    const clean = this.scrub(text);
    return clean === text ? r : JSON.parse(clean) as CallToolResult;
  }

  private onClosed(client: Client): void {
    if (this.client !== client) return; // an old client closing after a restart
    this.client = null;
    this.transport = null;
    this.pid = null;
    if (this.stopping) { this.state = 'stopped'; return; }
    // Unexpected exit: the next call starts it again after a backoff
    this.state = 'error';
    this.crashes++;
    this.lastError = this.lastError ?? 'The upstream server exited';
    const tail = this.log.slice(-3).join(' | ');
    if (tail) this.lastError = `The upstream server exited. Last output: ${tail}`.slice(0, 500);
    this.retryAt = Date.now() + this.backoff();
    bumpRev();
  }

  private async teardown(): Promise<void> {
    const client = this.client;
    const transport = this.transport;
    this.client = null;
    this.transport = null;
    this.pid = null;
    try { if (client) await client.close(); else if (transport) await transport.close(); } catch { /* already gone */ }
  }

  async stop(): Promise<void> {
    this.stopping = true;
    try {
      if (this.starting) await this.starting.catch(() => undefined);
      await this.teardown();
    } finally {
      this.stopping = false;
      this.state = 'stopped';
      this.variants = [];
    }
  }

  /** Owner asked for a restart: forget the crash backoff. */
  resetBackoff(): void { this.crashes = 0; this.retryAt = null; this.lastError = null; }
}

// ─── Registry ────────────────────────────────────────────────────────────────

const upstreams = new Map<string, Upstream>();

function upstream(id: string): Upstream {
  let u = upstreams.get(id);
  if (!u) { u = new Upstream(id); upstreams.set(id, u); }
  return u;
}

export function upstreamStatus(id: string): UpstreamStatus {
  return upstream(id).status();
}

/** Starts the upstream if needed and returns its current tools. */
export async function discoverTools(id: string): Promise<HubToolInfo[]> {
  const u = upstream(id);
  await u.ensure();
  return u.tools.length ? u.tools : u.refreshTools();
}

export async function callUpstream(id: string, tool: string, args: Record<string, unknown>): Promise<CallToolResult> {
  const server = getServer(id);
  const timeout = Math.min(server.config.timeout_ms ?? LIMITS.defaultTimeoutMs, LIMITS.maxTimeoutMs);
  return upstream(id).call(tool, args, timeout);
}

/** Masks the upstream's vault values in a message (for errors from a call). */
export function scrubFor(id: string, text: string): string {
  return redactText(upstream(id).scrub(text));
}

export async function stopUpstream(id: string): Promise<void> {
  const u = upstreams.get(id);
  if (!u) return;
  await u.stop();
  bumpRev();
}

export async function restartUpstream(id: string): Promise<HubToolInfo[]> {
  const u = upstream(id);
  await u.stop();
  u.resetBackoff();
  return discoverTools(id);
}

export async function stopAllUpstreams(): Promise<void> {
  await Promise.all([...upstreams.values()].map((u) => u.stop()));
}

/** Forgets a deleted server. */
export async function dropUpstream(id: string): Promise<void> {
  const u = upstreams.get(id);
  if (u) await u.stop();
  upstreams.delete(id);
}

// ─── Housekeeping ────────────────────────────────────────────────────────────

let sweeper: NodeJS.Timeout | null = null;

function sweep(): void {
  const now = Date.now();
  let stdioIds: Set<string>;
  try { stdioIds = new Set(listServers().filter((s) => s.config.transport === 'stdio').map((s) => s.id)); } catch { return; }
  for (const [id, u] of upstreams) {
    if (u.state === 'ready' && stdioIds.has(id) && u.lastUsedAt && now - u.lastUsedAt > idleMs()) void u.stop();
  }
}

export function startHubHousekeeping(): void {
  if (sweeper) return;
  sweeper = setInterval(sweep, 60_000);
  sweeper.unref();
}

// Upstreams hold secrets from the unlocked vault: locking stops them all.
onLock(() => { void stopAllUpstreams(); });

// Do not leave child processes behind when VaultF exits.
process.once('exit', () => {
  for (const u of upstreams.values()) {
    if (u.pid) { try { process.kill(u.pid); } catch { /* gone */ } }
  }
});
