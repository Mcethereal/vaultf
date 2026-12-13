import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { request, type Server } from 'node:http';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-session-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';
process.env['AGENT_TOKEN_HOURS'] = '6';

import express from 'express';
import {
  initVault, unlockVault, createAgentKey, agentAuth, verifyAgentToken,
  verifyUiToken, revokeAgentKey, changePassphrase,
} from '../src/server/auth.js';
import { lockVault, getSessionToken, getUiToken } from '../src/server/session.js';
import { getSessionsDir } from '../src/server/paths.js';
import { loopbackOnly, loopbackHostOnly } from '../src/server/middleware.js';
import routes from '../src/server/routes.js';
import { closeDb } from '../src/server/db.js';

const PASS = 'session-token-test-pass';
let server: Server;
let base = '';

function readTokenFile(): string {
  return readFileSync(join(getSessionsDir(), 'current.token'), 'utf8').trim();
}

// node:http rather than fetch: fetch will not let a test set the Host header.
function get(path: string, token: string, host?: string): Promise<number> {
  const url = new URL(path, base);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (host) headers['Host'] = host;
  return new Promise((resolve, reject) => {
    const r = request({ hostname: url.hostname, port: url.port, path: url.pathname, headers }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    r.on('error', reject);
    r.end();
  });
}

beforeAll(async () => {
  await initVault(PASS);
  const app = express();
  app.use(loopbackOnly);
  app.use(loopbackHostOnly);
  app.use(express.json());
  app.use(routes);
  await new Promise<void>((resolve) => { server = app.listen(0, '127.0.0.1', () => resolve()); });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.close();
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('session token file', () => {
  it('holds the agent handshake token, not the UI token', async () => {
    const uiToken = await unlockVault(PASS, '127.0.0.1');
    const fileToken = readTokenFile();
    expect(fileToken).toBe(getSessionToken());
    expect(fileToken).not.toBe(uiToken);
    expect(uiToken).toBe(getUiToken());
  });

  it('the file token is rejected by the owner API', async () => {
    const fileToken = readTokenFile();
    expect(verifyUiToken(fileToken)).toBe(false);
    expect(await get('/api/profiles', fileToken)).toBe(401);
    expect(await get('/api/agents', fileToken)).toBe(401);
    expect(await get('/api/secrets/anything', fileToken)).toBe(401);
  });

  it('the UI token returned by unlock is accepted', async () => {
    const uiToken = await unlockVault(PASS, '127.0.0.1');
    expect(await get('/api/profiles', uiToken)).toBe(200);
  });

  it('the file token alone cannot get an agent token', async () => {
    await expect(agentAuth('not-a-real-agent-key', readTokenFile(), '127.0.0.1'))
      .rejects.toThrow('Invalid agent key');
  });

  it('the file token plus a real agent key still works for agents', async () => {
    const { raw_key } = await createAgentKey('st-agent-ok', ['personal'], false);
    const { scoped_token } = await agentAuth(raw_key, readTokenFile(), '127.0.0.1');
    const claims = await verifyAgentToken(scoped_token);
    expect(claims.agent_name).toBe('st-agent-ok');
  });
});

describe('agent token lifetime', () => {
  it('a revoked agent key loses its existing tokens', async () => {
    const { id, raw_key } = await createAgentKey('st-agent-revoke', ['personal'], false);
    const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
    await expect(verifyAgentToken(scoped_token)).resolves.toBeTruthy();
    revokeAgentKey(id);
    await expect(verifyAgentToken(scoped_token)).rejects.toThrow('revoked');
  });

  it('tokens from before a lock stay dead after the next unlock', async () => {
    const { raw_key } = await createAgentKey('st-agent-relock', ['personal'], false);
    const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
    lockVault();
    await unlockVault(PASS, '127.0.0.1');
    await expect(verifyAgentToken(scoped_token)).rejects.toThrow('earlier session');
  });
});

describe('passphrase change', () => {
  it('returns a new UI token and the old one stops working', async () => {
    const oldUi = await unlockVault(PASS, '127.0.0.1');
    const newUi = await changePassphrase(PASS, `${PASS}-2`, '127.0.0.1');
    expect(newUi).not.toBe(oldUi);
    expect(await get('/api/profiles', oldUi)).toBe(401);
    expect(await get('/api/profiles', newUi)).toBe(200);
    await changePassphrase(`${PASS}-2`, PASS, '127.0.0.1');
  });
});

describe('Host header check', () => {
  it('rejects requests that name a non-loopback host (DNS rebinding)', async () => {
    const ui = await unlockVault(PASS, '127.0.0.1');
    expect(await get('/api/profiles', ui, 'evil.example:4737')).toBe(421);
    expect(await get('/api/status', ui, 'evil.example')).toBe(421);
    expect(await get('/api/profiles', ui, 'localhost:4737')).toBe(200);
  });
});
