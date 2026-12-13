/**
 * Import .env: parser, preview statuses, commit, audit, and that plaintext
 * never lands anywhere but the encrypted secrets table.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Server } from 'node:http';

const tmpDir = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-envimport-${randomBytes(4).toString('hex')}`;
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import express from 'express';
import { parseDotenv, maskValue, profileNameFromFile } from '../src/import/dotenv.js';
import { pendingImportCount, parseImport, commitImport } from '../src/import/env-import.js';
import { initVault, unlockVault } from '../src/server/auth.js';
import { createProfile, listProfiles } from '../src/server/profiles.js';
import { listSecrets, getSecret } from '../src/server/secrets.js';
import { lockVault, getUiToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { getAuditLog } from '../src/server/audit.js';
import routes from '../src/server/routes.js';

const PASS = 'env-import-test-pass';
let server: Server;
let base = '';

// A unique marker in every value, so a leak is easy to find in any file
const MARK = `zqx${randomBytes(4).toString('hex')}`;
function v(i: number) { return `${MARK}-value-${i}-${randomBytes(6).toString('hex')}`; }

/** 40 keys in every supported form, plus a couple of broken lines. */
function fortyKeyFile(): { text: string; values: Record<string, string> } {
  const values: Record<string, string> = {};
  const lines: string[] = ['# platform production', ''];
  for (let i = 1; i <= 40; i++) {
    const key = `KEY_${String(i).padStart(2, '0')}`;
    const val = v(i);
    values[key] = val;
    switch (i % 5) {
      case 0: lines.push(`${key}=${val}`); break;
      case 1: lines.push(`export ${key}=${val}   # inline note`); break;
      case 2: lines.push(`${key}="${val}"`); break;
      case 3: lines.push(`${key}='${val}' # quoted then comment`); break;
      case 4: lines.push(`${key}="${val}`, `second line"`); values[key] = `${val}\nsecond line`; break;
    }
    if (i === 20) lines.push('this line is broken', '');
  }
  lines.push('9BAD=nope');
  return { text: lines.join('\r\n'), values };
}

async function api<T>(method: string, path: string, body?: unknown): Promise<{ status: number; ok: boolean; data: T; error?: string }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getUiToken()}` },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const j = await res.json() as { ok: boolean; data: T; error?: string };
  return { status: res.status, ...j };
}

beforeAll(async () => {
  await initVault(PASS);
  createProfile({ display: 'Platform' });
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use((req, _res, next) => { (req as unknown as { callerIp: string }).callerIp = '127.0.0.1'; next(); });
  app.use(routes);
  await new Promise<void>((r) => { server = app.listen(0, '127.0.0.1', () => r()); });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

afterAll(async () => {
  await new Promise((r) => server.close(r));
  lockVault();
  closeDb();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('parseDotenv', () => {
  it('handles plain, export, quoted, multi-line and commented values', () => {
    const { entries, problems } = parseDotenv([
      '# comment',
      '',
      'A=plain value  # comment',
      'export B=exported',
      'C="double \\"q\\" with\\nnewline" # c',
      "D='single # not a comment'",
      'E="line one',
      'line two"',
      'F=pass#word',
      'G=https://x.test/#frag',
      'H=',
      'I = spaced',
      'J=`back tick`',
    ].join('\n'));
    const m = Object.fromEntries(entries.map((e) => [e.key, e.value]));
    expect(problems).toEqual([]);
    expect(m).toEqual({
      A: 'plain value', B: 'exported', C: 'double "q" with\nnewline', D: 'single # not a comment',
      E: 'line one\nline two', F: 'pass#word', G: 'https://x.test/#frag', H: '', I: 'spaced', J: 'back tick',
    });
    expect(entries.find((e) => e.key === 'E')!.line).toBe(7);
  });

  it('flags malformed lines without failing the file, and never echoes their text', () => {
    const { entries, problems } = parseDotenv('GOOD=1\nsecretlooking-no-equals\n1BAD=x\nOPEN="never closed\nAFTER=2\nX="a" junk\n');
    expect(entries.map((e) => e.key)).toEqual(['GOOD', 'AFTER']);
    expect(problems.map((p) => [p.line, p.severity])).toEqual([[2, 'error'], [3, 'error'], [4, 'error'], [6, 'error']]);
    expect(JSON.stringify(problems)).not.toContain('secretlooking');
    expect(JSON.stringify(problems)).not.toContain('never closed');
  });

  it('keeps the last of a repeated key and warns', () => {
    const { entries, problems } = parseDotenv('K=1\nK=2\n');
    expect(entries).toEqual([{ key: 'K', value: '2', line: 2 }]);
    expect(problems[0]).toMatchObject({ line: 1, key: 'K', severity: 'warning' });
  });

  it('masks values and names profiles after files', () => {
    expect(maskValue('short')).toBe('••••••••');
    expect(maskValue('a-much-longer-secret-xy')).toBe('••••••••xy');
    expect(maskValue('')).toBe('(empty)');
    expect(profileNameFromFile('C:\\x\\platform-prod.env')).toBe('platform-prod');
    expect(profileNameFromFile('.env.local')).toBe('env.local');
    expect(profileNameFromFile('.env')).toBe('env');
  });
});

describe('Import .env over HTTP', () => {
  const { text, values } = fortyKeyFile();
  let importId = '';

  it('a 40-key file: one preview, one confirm, values decrypt correctly', async () => {
    const pre = await api<{ import_id: string; files: Array<{ rows: Array<{ key: string; masked: string; status: string }>; problems: unknown[]; counts: Record<string, number> }> }>(
      'POST', '/api/import/env', { files: [{ name: 'platform-prod.env', text }], targets: [{ profile_id: 'platform' }] });
    expect(pre.ok).toBe(true);
    importId = pre.data.import_id;
    const f = pre.data.files[0]!;
    expect(f.rows).toHaveLength(40);
    expect(f.counts).toEqual({ new: 40, duplicate: 0, conflict: 0 });
    expect(f.problems).toHaveLength(2); // the broken line and 9BAD
    // The preview never carries a value
    expect(JSON.stringify(pre.data)).not.toContain(MARK);

    const done = await api<{ files: Array<{ imported: number; created: number }> }>(
      'POST', `/api/import/env/${importId}/commit`, { files: [{ index: 0, target: { profile_id: 'platform' }, tag: 'platform-prod' }] });
    expect(done.ok).toBe(true);
    expect(done.data.files[0]).toMatchObject({ imported: 40, created: 40 });
    expect(JSON.stringify(done.data)).not.toContain(MARK);
    expect(pendingImportCount()).toBe(0);

    const stored = listSecrets('platform');
    expect(stored).toHaveLength(40);
    for (const s of stored) {
      expect(s.category).toBe('env');
      expect(s.metadata.tags).toContain('platform-prod');
      expect(getSecret(s.id).value).toBe(values[s.label]);
    }
  });

  it('the import id cannot be reused', async () => {
    const again = await api('POST', `/api/import/env/${importId}/commit`, { files: [{ index: 0, target: { profile_id: 'platform' } }] });
    expect(again.ok).toBe(false);
    expect(again.error).toMatch(/expired|already used/);
  });

  it('re-importing the same file reports every key as a duplicate and writes nothing', async () => {
    const pre = await api<{ import_id: string; files: Array<{ counts: Record<string, number> }> }>(
      'POST', '/api/import/env', { files: [{ name: 'platform-prod.env', text }], targets: [{ profile_id: 'platform' }] });
    expect(pre.data.files[0]!.counts).toEqual({ new: 0, duplicate: 40, conflict: 0 });
    const done = await api<{ files: Array<{ imported: number; skipped: number }> }>(
      'POST', `/api/import/env/${pre.data.import_id}/commit`, { files: [{ index: 0, target: { profile_id: 'platform' } }] });
    expect(done.data.files[0]).toMatchObject({ imported: 0, skipped: 40 });
    expect(listSecrets('platform')).toHaveLength(40);
  });

  it('conflicts: skip, overwrite or keep both; unticked keys are left out', async () => {
    const t = 'KEY_01=changed-1\nKEY_02=changed-2\nKEY_03=changed-3\nKEY_04=changed-4\nNEW_ONE=fresh\n';
    const pre = await api<{ import_id: string; files: Array<{ rows: Array<{ key: string; status: string }> }> }>(
      'POST', '/api/import/env', { files: [{ name: 'tweak.env', text: t }], targets: [{ profile_id: 'platform' }] });
    expect(pre.data.files[0]!.rows.map((r) => r.status)).toEqual(['conflict', 'conflict', 'conflict', 'conflict', 'new']);
    const done = await api<{ files: Array<Record<string, number>> }>('POST', `/api/import/env/${pre.data.import_id}/commit`, {
      files: [{ index: 0, target: { profile_id: 'platform' }, exclude: ['NEW_ONE'],
        conflicts: { KEY_01: 'skip', KEY_02: 'overwrite', KEY_03: 'keep_both' } }],
    });
    expect(done.data.files[0]).toMatchObject({ created: 0, overwritten: 1, kept_both: 1, skipped: 3 });
    const byLabel = (k: string) => listSecrets('platform').filter((s) => s.label === k).map((s) => getSecret(s.id).value).sort();
    expect(byLabel('KEY_01')).toEqual([values['KEY_01']]);
    expect(byLabel('KEY_02')).toEqual(['changed-2']);
    expect(byLabel('KEY_03')).toEqual(['changed-3', values['KEY_03']].sort());
    expect(byLabel('KEY_04')).toEqual([values['KEY_04']]); // no choice given = skip
    expect(byLabel('NEW_ONE')).toEqual([]);
  });

  it('several files at once, one into a new profile named after the file', async () => {
    const pre = await api<{ import_id: string; files: Array<{ target: { is_new: boolean; display: string } }> }>('POST', '/api/import/env', {
      files: [{ name: 'reporter-bot.env', text: 'BOT_TOKEN=abc\n' }, { name: 'other.env', text: 'OTHER=1\n' }],
      targets: [null, { profile_id: 'platform' }],
    });
    expect(pre.data.files[0]!.target).toMatchObject({ is_new: true, display: 'reporter-bot' });
    // Re-target without re-sending the file
    const re = await api<{ files: Array<{ target: { is_new: boolean; display: string } }> }>('POST', `/api/import/env/${pre.data.import_id}/preview`, {
      targets: [{ new_profile: 'Reporter Bot' }, { profile_id: 'platform' }],
    });
    expect(re.data.files[0]!.target.display).toBe('Reporter Bot');
    const done = await api<{ files: Array<{ profile_id: string; imported: number }> }>('POST', `/api/import/env/${pre.data.import_id}/commit`, {
      files: [{ index: 0, target: { new_profile: 'Reporter Bot' }, tag: 'Reporter Bot' }, { index: 1, target: { profile_id: 'platform' } }],
    });
    const pid = done.data.files[0]!.profile_id;
    expect(listProfiles().find((p) => p.id === pid)?.display).toBe('Reporter Bot');
    const s = listSecrets(pid);
    expect(s.map((x) => x.label)).toEqual(['BOT_TOKEN']);
    expect(s[0]!.metadata.tags).toEqual(['reporter-bot']);
  });

  it('records each import in the audit log with file, profile and count, no values', () => {
    const { entries } = getAuditLog({ action: 'import', limit: 50 });
    const first = entries.find((e) => e.item_label === 'platform-prod.env (40 keys)');
    expect(first).toBeTruthy();
    expect(first!.profile_id).toBe('platform');
    expect(typeof first!.ts).toBe('number');
    expect(JSON.stringify(entries)).not.toContain(MARK);
  });

  it('locking the vault wipes a pending import', async () => {
    parseImport([{ name: 'x.env', text: `A=${MARK}\n` }]);
    expect(pendingImportCount()).toBe(1);
    lockVault();
    expect(pendingImportCount()).toBe(0);
    await unlockVault(PASS, '127.0.0.1');
    expect(() => commitImport('nope', [])).toThrow(/expired/);
  });

  it('no plaintext value is written to any file in the data dir', () => {
    closeDb(); // flush the WAL into the db file before scanning
    const scan = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? scan(p) : [p];
    });
    const files = scan(tmpDir);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(readFileSync(f).includes(MARK)).toBe(false);
  });
});
