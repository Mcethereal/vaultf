import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-agentauth-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';
process.env['AGENT_TOKEN_HOURS'] = '6';

import { initVault, createAgentKey, agentAuth, verifyAgentToken, revokeAgentKey } from '../src/server/auth.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { createProfile } from '../src/server/profiles.js';
import { rmSync } from 'node:fs';

beforeAll(async () => {
  await initVault('agent-auth-test-pass');
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('agent authentication', () => {
  it('valid agent key + session token returns a scoped JWT', async () => {
    const { raw_key } = await createAgentKey('kiro-test', ['webfixies', 'personal'], false);
    const { scoped_token, profiles } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
    expect(typeof scoped_token).toBe('string');
    expect(profiles).toContain('webfixies');
  });

  it('an all-profiles key covers every profile, including ones added later', async () => {
    createProfile({ display: 'First' });
    const { raw_key } = await createAgentKey('all-profiles', ['*'], false);
    createProfile({ display: 'Added Later' });
    const { profiles } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
    expect(profiles).toEqual(expect.arrayContaining(['first', 'added-later']));
    expect(profiles).not.toContain('*');
  });

  it('a revoked key name gives a clear error when reused', async () => {
    const { id } = await createAgentKey('reuse-me', ['webfixies'], false);
    revokeAgentKey(id);
    await expect(createAgentKey('reuse-me', ['webfixies'], false)).rejects.toThrow(/revoked key/);
  });

  it('wrong agent key is rejected', async () => {
    await expect(
      agentAuth('wrong-key-xxxxxxxx', getSessionToken(), '127.0.0.1')
    ).rejects.toThrow('Invalid agent key');
  });

  it('wrong session token is rejected', async () => {
    const { raw_key } = await createAgentKey('kiro-test-2', ['webfixies'], false);
    await expect(
      agentAuth(raw_key, 'wrong-session-token', '127.0.0.1')
    ).rejects.toThrow('Invalid session token');
  });

  it('locked vault rejects all agent auth attempts', async () => {
    const { raw_key } = await createAgentKey('kiro-test-3', ['webfixies'], false);
    const sessionToken = getSessionToken();
    lockVault();
    await expect(
      agentAuth(raw_key, sessionToken, '127.0.0.1')
    ).rejects.toThrow('Vault is locked');
  });

  it('scoped token is invalid after vault locks', async () => {
    // Use a fresh temp dir so we can init a second vault
    const tmpDir2 = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-relock-${randomBytes(4).toString('hex')}`;
    process.env['VAULT_DATA_DIR'] = tmpDir2;
    try {
      await initVault('re-lock-test');
      const { raw_key } = await createAgentKey('kiro-test-4-relock', ['personal'], false);
      const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
      lockVault();
      await expect(verifyAgentToken(scoped_token)).rejects.toThrow('Vault is locked');
    } finally {
      lockVault();
      closeDb();
      rmSync(tmpDir2, { recursive: true, force: true });
      // restore original
      process.env['VAULT_DATA_DIR'] = tmpDir;
    }
  });
});
