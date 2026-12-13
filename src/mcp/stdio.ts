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
 */

import 'dotenv/config';
import { createInterface } from 'node:readline';
import { resolveSessionToken } from './server.js';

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

async function forward(msg: Msg): Promise<void> {
  const isRequest = msg.id !== undefined && msg.id !== null && typeof msg.method === 'string';
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify(withCredentials(msg)),
    });
  } catch {
    if (!isRequest) return;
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

  const text = await res.text();
  if (!text.trim()) return; // 202 for notifications
  const ctype = res.headers.get('content-type') ?? '';
  if (ctype.includes('text/event-stream')) {
    for (const line of text.split('\n')) {
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim();
        if (data) process.stdout.write(data + '\n');
      }
    }
    return;
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    for (const m of Array.isArray(parsed) ? parsed : [parsed]) write(m);
  } catch {
    if (isRequest) write({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: `VaultF returned HTTP ${res.status}` } });
  }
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
