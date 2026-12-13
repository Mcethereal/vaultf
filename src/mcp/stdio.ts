/**
 * VaultF MCP stdio bridge.
 *
 * Usage in mcp.json:
 *   "command": "node",
 *   "args": ["C:\\path\\to\\vaultf\\dist\\mcp\\stdio.js"],
 *   "env": { "VAULTF_AGENT_KEY": "<key from the Agents page>" }
 *
 * The vault key exists only in the running VaultF server's memory, so this
 * process holds no secrets and opens no database. It relays each JSON-RPC
 * message from the agent to http://127.0.0.1:<PORT>/mcp and writes the reply
 * back. For `authenticate` it fills in VAULTF_AGENT_KEY and the session token
 * file, so agents only need the agent key in their env.
 *
 * With VAULTF_AGENT_KEY set it also signs in by itself: it hides the
 * scoped_token argument from the agent's tool list and adds a fresh token to
 * every call (VAULTF_AUTO_AUTH=false turns this off).
 *
 * MCP hub: in that mode it also lists the hub tools this agent may use (the
 * owner's other MCP servers, as <server>__<tool>) next to VaultF's own tools,
 * turns a call to one of them into vaultf_hub_call, and tells the agent when
 * that list changes (notifications/tools/list_changed).
 */

import 'dotenv/config';
import { createInterface } from 'node:readline';
import { resolveSessionToken } from './server.js';
import { BOARD_HOW_TO, MEMORY_HOW_TO } from '../board/guide.js';

const PORT = process.env['PORT'] ?? '4737';
const ENDPOINT = process.env['VAULTF_URL'] ?? `http://127.0.0.1:${PORT}/mcp`;
const SERVER_DOWN = 'VaultF is not running. Start it (run.bat or `npm run dev`), unlock the vault, then try again.';

type Msg = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> };

function write(msg: unknown): void {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function withCredentials(msg: Msg): Msg {
  if (msg.method !== 'tools/call') return msg;
  const params = msg.params ?? {};
  if (params['name'] !== 'authenticate') return msg;
  const args = { ...((params['arguments'] as Record<string, unknown> | undefined) ?? {}) };
  if (!args['agent_key'] && process.env['VAULTF_AGENT_KEY']) args['agent_key'] = process.env['VAULTF_AGENT_KEY'];
  if (!args['session_token']) {
    const token = resolveSessionToken();
    if (token) args['session_token'] = token;
  }
  return { ...msg, params: { ...params, arguments: args } };
}

/** POST one JSON-RPC message; returns the reply messages (none for notifications). */
async function post(msg: Msg): Promise<Array<Record<string, unknown>>> {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify(msg),
  });
  const text = await res.text();
  if (!text.trim()) return []; // 202 for notifications
  const ctype = res.headers.get('content-type') ?? '';
  if (ctype.includes('text/event-stream')) {
    const out: Array<Record<string, unknown>> = [];
    for (const line of text.split('\n')) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data) { try { out.push(JSON.parse(data) as Record<string, unknown>); } catch { /* skip */ } }
    }
    return out;
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    return (Array.isArray(parsed) ? parsed : [parsed]) as Array<Record<string, unknown>>;
  } catch {
    throw new HttpError(res.status);
  }
}

class HttpError extends Error { constructor(public status: number) { super(`VaultF returned HTTP ${status}`); } }

// ─── Automatic sign-in ──────────────────────────────────────────────────────
// With VAULTF_AGENT_KEY set, the bridge gets the scoped token itself and adds
// it to every call, and hides the scoped_token argument from the agent. The
// token stays inside this process; agents never have to handle it.

const AUTO = Boolean(process.env['VAULTF_AGENT_KEY']) && process.env['VAULTF_AUTO_AUTH'] !== 'false';
let cached: { token: string; expiresAt: number } | null = null;
/** Why the last automatic sign-in failed, for the agent. */
let authError = '';
let internalId = 0;

function firstText(reply: Record<string, unknown> | undefined): string {
  const result = reply?.['result'] as { content?: Array<{ text?: string }> } | undefined;
  return result?.content?.[0]?.text ?? '';
}

async function scopedToken(): Promise<string | null> {
  if (cached && cached.expiresAt - Date.now() > 60_000) return cached.token;
  cached = null;
  const replies = await post(withCredentials({
    jsonrpc: '2.0', id: `vaultf-bridge-auth-${++internalId}`, method: 'tools/call',
    params: { name: 'authenticate', arguments: {} },
  }));
  try {
    const data = JSON.parse(firstText(replies[0])) as { scoped_token?: string; expires_at?: number };
    if (data.scoped_token) cached = { token: data.scoped_token, expiresAt: data.expires_at ?? Date.now() + 3_600_000 };
  } catch {
    authError = firstText(replies[0]).replace(/^Error:\s*/, '') || 'VaultF did not answer the sign-in.';
  }
  return cached?.token ?? null;
}

/** Drop scoped_token from every tool's schema: the bridge supplies it. */
function hideTokenArg(reply: Record<string, unknown>): Record<string, unknown> {
  const result = reply['result'] as { tools?: Array<{ name: string; description?: string; inputSchema?: { properties?: Record<string, unknown>; required?: string[] } }> } | undefined;
  if (!result?.tools) return reply;
  for (const t of result.tools) {
    const schema = t.inputSchema;
    if (!schema?.properties || !('scoped_token' in schema.properties)) continue;
    delete schema.properties['scoped_token'];
    if (schema.required) schema.required = schema.required.filter((r) => r !== 'scoped_token');
  }
  const auth = result.tools.find((t) => t.name === 'authenticate');
  if (auth) auth.description = 'Optional here: this connection signs in to VaultF automatically. Call it only to check that the vault is unlocked and see which profiles you can use. Takes no arguments.';
  return reply;
}

const AUTO_INSTRUCTIONS = [
  'VaultF is the owner\'s local credential vault on this PC. This connection signs in automatically: call any tool directly, no token needed.',
  'When the owner mentions "the VaultF board", "the agent board" or tasks from another agent (Antigravity, Claude...), use the vaultf_board_* tools',
  '(vaultf_board_list to see tasks, vaultf_board_claim, vaultf_board_update to report), not the board or task tools of other connectors such as Vercel.',
  BOARD_HOW_TO,
  MEMORY_HOW_TO,
].join(' ');

const TOKEN_ERROR = /Invalid or expired token/i;

async function callWithToken(msg: Msg): Promise<Array<Record<string, unknown>>> {
  const params = msg.params ?? {};
  const args = { ...((params['arguments'] as Record<string, unknown> | undefined) ?? {}) };
  if (args['scoped_token']) return post(msg);
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await scopedToken();
    if (!token) {
      // Say why (locked, revoked key...) instead of a schema error about scoped_token
      const port = new URL(ENDPOINT).port || PORT;
      const hint = /locked|session token/i.test(authError)
        ? ` Ask the owner to unlock VaultF at http://127.0.0.1:${port}, then try again.`
        : '';
      return [{ jsonrpc: '2.0', id: msg.id ?? null, result: {
        content: [{ type: 'text', text: `Error: VaultF sign-in failed: ${authError}${hint}` }], isError: true,
      } }];
    }
    const replies = await post({ ...msg, params: { ...params, arguments: { ...args, scoped_token: token } } });
    // A restart or a lock + unlock ends old tokens: sign in again once
    if (attempt === 0 && TOKEN_ERROR.test(firstText(replies[0]))) { cached = null; continue; }
    return replies;
  }
  return post(msg);
}

// ─── MCP hub tools as native tools ──────────────────────────────────────────

/** Hub tool names contain "__"; VaultF's own tools never do. */
const isHubName = (name: unknown): name is string => typeof name === 'string' && name.includes('__');
let hubRevSeen: string | null = null;
let hubPoll: NodeJS.Timeout | null = null;
const HUB_POLL_MS = Number(process.env['VAULTF_HUB_POLL_MS'] ?? 30_000);

async function internalCall(name: string, args: Record<string, unknown>): Promise<string | null> {
  const replies = await callWithToken({ jsonrpc: '2.0', id: `vaultf-bridge-${++internalId}`, method: 'tools/call', params: { name, arguments: args } });
  const result = replies[0]?.['result'] as { isError?: boolean } | undefined;
  if (!result || result.isError) return null;
  return firstText(replies[0]);
}

/** Appends the agent's hub tools to a tools/list reply (first page only). */
async function addHubTools(reply: Record<string, unknown>): Promise<void> {
  const result = reply['result'] as { tools?: Array<Record<string, unknown>> } | undefined;
  if (!result?.tools) return;
  let data: { rev?: string; tools?: Array<{ name: string; title?: string; description?: string; input_schema?: Record<string, unknown>; annotations?: Record<string, unknown> }> };
  try {
    const t = await internalCall('vaultf_hub_tools', {});
    if (!t) return;
    data = JSON.parse(t) as typeof data;
  } catch { return; }
  const taken = new Set(result.tools.map((t) => t['name']));
  for (const t of data.tools ?? []) {
    if (taken.has(t.name)) continue;
    result.tools.push({
      name: t.name,
      ...(t.title ? { title: t.title } : {}),
      description: t.description ?? '',
      inputSchema: t.input_schema ?? { type: 'object' },
      ...(t.annotations ? { annotations: t.annotations } : {}),
    });
  }
  hubRevSeen = data.rev ?? hubRevSeen;
  startHubPoll();
}

/** Checks the hub revision now and then; a change asks the agent to list tools again. */
function startHubPoll(): void {
  if (hubPoll || !(HUB_POLL_MS > 0)) return;
  hubPoll = setInterval(() => {
    queue = queue.then(async () => {
      try {
        const t = await internalCall('vaultf_hub_tools', { rev_only: true });
        const rev = t ? (JSON.parse(t) as { rev?: string }).rev : undefined;
        if (rev && hubRevSeen && rev !== hubRevSeen) {
          hubRevSeen = rev;
          write({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' });
        }
      } catch { /* VaultF down or locked: try again later */ }
    }).catch(() => undefined);
  }, HUB_POLL_MS);
  hubPoll.unref();
}

/** A call to graphify__search becomes vaultf_hub_call { tool, arguments }. */
function toHubCall(msg: Msg): Msg {
  const params = msg.params ?? {};
  const args = (params['arguments'] as Record<string, unknown> | undefined) ?? {};
  return { ...msg, params: { name: 'vaultf_hub_call', arguments: { tool: params['name'], arguments: args } } };
}

async function forward(msg: Msg): Promise<void> {
  const isRequest = msg.id !== undefined && msg.id !== null && typeof msg.method === 'string';
  let replies: Array<Record<string, unknown>>;
  try {
    const isToolCall = msg.method === 'tools/call' && (msg.params?.['name'] as string | undefined) !== 'authenticate';
    if (AUTO && isToolCall && isHubName(msg.params?.['name'])) msg = toHubCall(msg);
    replies = AUTO && isToolCall ? await callWithToken(msg) : await post(withCredentials(msg));
  } catch (e) {
    if (!isRequest) return;
    if (e instanceof HttpError) {
      write({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: e.message } });
      return;
    }
    if (msg.method === 'initialize') {
      // Let the agent connect anyway; tool calls will explain what to do.
      const requested = (msg.params?.['protocolVersion'] as string | undefined) ?? '2025-03-26';
      write({ jsonrpc: '2.0', id: msg.id, result: {
        protocolVersion: requested,
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: 'vaultf', version: '0.1.0' },
        instructions: SERVER_DOWN,
      } });
      return;
    }
    write({ jsonrpc: '2.0', id: msg.id, error: { code: -32000, message: SERVER_DOWN } });
    return;
  }
  for (const r of replies) {
    if (AUTO && msg.method === 'tools/list') {
      hideTokenArg(r);
      if (!msg.params?.['cursor']) await addHubTools(r);
    }
    if (AUTO && msg.method === 'initialize') {
      const result = r['result'] as { instructions?: string } | undefined;
      if (result) result.instructions = AUTO_INSTRUCTIONS;
    }
    write(r);
  }
  // Sign in right away, so VaultF (and the Connect wizard) sees the agent
  // connect as soon as its app loads the server, before the first tool call.
  if (AUTO && msg.method === 'initialize') void scopedToken().catch(() => undefined);
}

// Handle messages one at a time, in order (initialize must finish first).
let queue: Promise<void> = Promise.resolve();
const rl = createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg: Msg;
  try {
    msg = JSON.parse(trimmed) as Msg;
  } catch {
    write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    return;
  }
  queue = queue.then(() => forward(msg)).catch(() => undefined);
});
rl.on('close', () => {
  void queue.then(() => process.exit(0));
});
