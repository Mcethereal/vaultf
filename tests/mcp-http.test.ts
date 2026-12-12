/**
 * Agents reach VaultF's tools through the running server (the key only lives
 * in that process). The stdio bridge forwards to this endpoint.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import type { Server } from 'node:http';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-mcphttp-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import express from 'express';
import { initVault, createAgentKey } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { mountMcpHttp } from '../src/mcp/http.js';

let server: Server;
let url = '';
let agentKey = '';

async function call(name: string, args: Record<string, unknown>) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const body = await res.json() as { result: { content: Array<{ text: string }>; isError?: boolean } };
  return { text: body.result.content[0]!.text, isError: body.result.isError === true };
}

beforeAll(async () => {
  await initVault('mcp-http-test-pass');
  createProfile({ display: 'Work' });
  agentKey = (await createAgentKey('http-agent', ['work'], false)).raw_key;
  const app = express();
  app.use(express.json());
  mountMcpHttp(app);
  await new Promise<void>((r) => { server = app.listen(0, '127.0.0.1', () => r()); });
  const addr = server.address();
  url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/mcp`;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('MCP over HTTP', () => {
  it('does not lend the server\'s own session file to callers', async () => {
    const r = await call('authenticate', { agent_key: agentKey });
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/No session token/);
  });

  it('authenticates with agent key + session token and serves tools', async () => {
    const auth = await call('authenticate', { agent_key: agentKey, session_token: getSessionToken() });
    expect(auth.isError).toBe(false);
    const { scoped_token } = JSON.parse(auth.text) as { scoped_token: string };
    const profiles = await call('list_profiles', { scoped_token });
    expect(JSON.parse(profiles.text)).toEqual([expect.objectContaining({ id: 'work' })]);
  });

  it('reports a locked vault', async () => {
    const token = getSessionToken();
    lockVault();
    const r = await call('authenticate', { agent_key: agentKey, session_token: token });
    expect(r.text).toMatch(/locked/i);
  });
});
