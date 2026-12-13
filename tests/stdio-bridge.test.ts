/**
 * The stdio bridge signs in by itself when it has VAULTF_AGENT_KEY: agents see
 * no scoped_token argument and never handle a token.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-bridge-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import express from 'express';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { initVault, createAgentKey, unlockVault } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { mountMcpHttp } from '../src/mcp/http.js';

const PASS = 'bridge-test-pass';
let server: Server;
let url = '';
let client: Client;
let bridgeArgs: string[] = [];
let bridgeEnv: Record<string, string> = {};

function text(r: unknown): string {
  return ((r as { content: Array<{ text?: string }> }).content[0]?.text) ?? '';
}

beforeAll(async () => {
  await initVault(PASS);
  createProfile({ display: 'Work' });
  const { raw_key } = await createAgentKey('Claude D', ['work'], false);
  await createAgentKey('Antigravity', ['work'], false);
  const app = express();
  app.use(express.json());
  mountMcpHttp(app);
  await new Promise<void>((r) => { server = app.listen(0, '127.0.0.1', () => r()); });
  const addr = server.address();
  url = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/mcp`;

  client = new Client({ name: 'bridge-test', version: '1' });
  const tsx = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  bridgeArgs = [tsx, join(process.cwd(), 'src', 'mcp', 'stdio.ts')];
  // Session token: read from VAULT_DATA_DIR like on a real PC
  bridgeEnv = { ...process.env as Record<string, string>, VAULTF_URL: url, VAULTF_AGENT_KEY: raw_key };
  await client.connect(new StdioClientTransport({ command: process.execPath, args: bridgeArgs, env: bridgeEnv }));
}, 30_000);

afterAll(async () => {
  await client?.close();
  await new Promise((r) => server.close(r));
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('stdio bridge auto sign-in', () => {
  it('hides scoped_token from the tool list and says so', async () => {
    const { tools } = await client.listTools();
    const board = tools.find((t) => t.name === 'vaultf_board_agents')!;
    expect(board).toBeDefined();
    expect(Object.keys(board.inputSchema.properties ?? {})).not.toContain('scoped_token');
    for (const t of tools) expect((t.inputSchema.required ?? []) as string[]).not.toContain('scoped_token');
    expect(client.getInstructions()).toMatch(/signs in automatically/);
  });

  it('calls a tool with no token at all', async () => {
    const r = await client.callTool({ name: 'vaultf_board_agents', arguments: {} });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r)).you).toBe('Claude D');
    const post = await client.callTool({ name: 'vaultf_board_post', arguments: { kind: 'task', to: 'Antigravity', title: 'Say hello' } });
    expect(JSON.parse(text(post)).from).toBe('Claude D');
  }, 20_000);

  it('says the vault is locked instead of asking for a token', async () => {
    lockVault();
    const r = await client.callTool({ name: 'vaultf_board_agents', arguments: {} });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/locked/i);
    expect(text(r)).not.toMatch(/scoped_token/);
    // Once the cached token is gone too, the bridge's own sign-in says why
    const again = await client.callTool({ name: 'vaultf_board_list', arguments: {} });
    expect(text(again)).toMatch(/locked/i);
    expect(text(again)).not.toMatch(/scoped_token/);
    // A bridge that starts while the vault is locked explains it too
    const fresh = new Client({ name: 'bridge-test-2', version: '1' });
    await fresh.connect(new StdioClientTransport({ command: process.execPath, args: bridgeArgs, env: bridgeEnv }));
    const cold = await fresh.callTool({ name: 'vaultf_board_agents', arguments: {} });
    await fresh.close();
    expect(cold.isError).toBe(true);
    expect(text(cold)).toMatch(/sign-in failed: .*locked.*unlock VaultF at http:\/\/127\.0\.0\.1/i);
    await unlockVault(PASS, '127.0.0.1');
  }, 20_000);

  it('signs in again after a lock and unlock', async () => {
    lockVault();
    await unlockVault(PASS, '127.0.0.1');
    // Its cached token died with the old session: it signs in again by itself
    const r = await client.callTool({ name: 'vaultf_board_list', arguments: { box: 'sent' } });
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(text(r)).items.map((i: { title: string }) => i.title)).toContain('Say hello');
  }, 20_000);
});
