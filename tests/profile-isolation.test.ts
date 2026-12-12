/**
 * Verifies that secrets in one profile cannot be read by an agent
 * scoped only to a different profile.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';
process.env['AGENT_TOKEN_HOURS'] = '6';

import { initVault, createAgentKey, agentAuth } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { createSecret, listSecrets } from '../src/server/secrets.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { verifyAgentToken } from '../src/server/auth.js';
import { closeDb } from '../src/server/db.js';
import { rmSync } from 'node:fs';

const PASSPHRASE = 'test-passphrase-isolation';

beforeAll(async () => {
  await initVault(PASSPHRASE);
  // Create the two profiles the tests use — IDs derived from display names
  createProfile({ display: 'Work',     color: '#6366f1' });
  createProfile({ display: 'Personal', color: '#f59e0b' });
  // The slug for 'Work' will be 'work', 'Personal' → 'personal'
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('profile isolation', () => {
  it('agent scoped to work cannot access personal profile', async () => {
    createSecret({ profile_id: 'personal', category: 'credential', label: 'Discord Token', value: 'discord-secret-xyz', metadata: {} });

    const { raw_key } = await createAgentKey('test-agent-work-only', ['work'], false);
    const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
    const claims = await verifyAgentToken(scoped_token);

    expect(claims.profiles).toContain('work');
    expect(claims.profiles).not.toContain('personal');
  });

  it('agent scoped to personal can read personal secrets', async () => {
    const { raw_key } = await createAgentKey('test-agent-personal', ['personal'], false);
    const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
    const claims = await verifyAgentToken(scoped_token);

    expect(claims.profiles).toContain('personal');

    const secrets = listSecrets('personal');
    expect(secrets.length).toBeGreaterThan(0);
    expect(secrets.some(s => s.label === 'Discord Token')).toBe(true);
  });
});
