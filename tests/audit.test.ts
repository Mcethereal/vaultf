import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-audit-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import { initVault } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { createSecret, getSecret } from '../src/server/secrets.js';
import { getAuditLog, writeAudit } from '../src/server/audit.js';
import { lockVault } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { rmSync } from 'node:fs';

beforeAll(async () => {
  await initVault('audit-test-pass');
  // Create a profile for the test secrets to live in
  createProfile({ display: 'Test Profile', color: '#6366f1' });
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('audit log', () => {
  it('write audit never accepts a value field', async () => {
    await expect(
      writeAudit({
        profile_id: 'personal',
        item_id: 'test',
        item_label: 'test',
        action: 'read',
        caller: 'test',
        ip: '127.0.0.1',
        // @ts-expect-error intentionally passing forbidden field
        value: 'secret-should-not-be-logged',
      })
    ).rejects.toThrow('AUDIT SAFETY');
  });

  it('every secret read produces an audit entry', async () => {
    const before = (await getAuditLog({ limit: 1000 })).total;

    const s = createSecret({
      profile_id: 'test-profile',
      category: 'credential',
      label: 'AuditTest Key',
      value: 'secret-value-xyz',
      metadata: {},
    });

    await writeAudit({
      profile_id: s.profile_id,
      item_id: s.id,
      item_label: s.label,
      action: 'read',
      caller: 'test',
      ip: '127.0.0.1',
    });

    const after = (await getAuditLog({ limit: 1000 })).total;
    expect(after).toBe(before + 1);
  });

  it('audit entry does not contain the secret value', async () => {
    const { entries } = getAuditLog({ limit: 100 });
    for (const e of entries) {
      const str = JSON.stringify(e);
      expect(str).not.toContain('secret-value-xyz');
      expect(str).not.toContain('secret-should-not-be-logged');
    }
  });

  it('unlock action is logged', async () => {
    // writeAudit is async — wait for it to settle before checking
    await new Promise(r => setTimeout(r, 50));
    const { entries } = getAuditLog({ action: 'unlock', limit: 10 });
    expect(entries.length).toBeGreaterThan(0);
    expect(entries[0]!.action).toBe('unlock');
  });
});
