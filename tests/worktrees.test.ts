/**
 * Per-agent git worktrees tied to tasks, against a real git repository.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomBytes } from 'node:crypto';
import { rmSync, mkdirSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const rawBase = `${process.env['TEMP'] ?? '/tmp'}/vaultf-test-wt-${randomBytes(4).toString('hex')}`;
mkdirSync(rawBase, { recursive: true });
// git reports real paths: on macOS /tmp is a link to /private/tmp, and
// Windows TEMP can be a short 8.3 name (RUNNER~1)
const base = realpathSync.native(rawBase);
const tmpDir = join(base, 'data');
process.env['VAULT_DATA_DIR'] = tmpDir;
process.env['AUTO_LOCK_MINUTES'] = '60';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { initVault, createAgentKey, agentAuth } from '../src/server/auth.js';
import { createProfile } from '../src/server/profiles.js';
import { lockVault, getSessionToken } from '../src/server/session.js';
import { closeDb } from '../src/server/db.js';
import { getAuditLog } from '../src/server/audit.js';
import { buildMcpServer } from '../src/mcp/server.js';

const repo = join(base, 'site');
const g = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function connect(name: string) {
  const { raw_key, id } = await createAgentKey(name, ['work'], false);
  const { scoped_token } = await agentAuth(raw_key, getSessionToken(), '127.0.0.1');
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name, version: '0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return {
    id,
    call: async (tool: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name: tool, arguments: { scoped_token, ...args } }) as { content: Array<{ text?: string }>; isError?: boolean };
      const text = r.content.map((c) => c.text ?? '').join('\n');
      let data: Record<string, any> = {};
      try { data = JSON.parse(text) as Record<string, unknown>; } catch { /* error */ }
      return { text, data, isError: r.isError === true };
    },
  };
}

let ann: Awaited<ReturnType<typeof connect>>;
let ben: Awaited<ReturnType<typeof connect>>;

beforeAll(async () => {
  mkdirSync(repo, { recursive: true });
  g(repo, 'init', '-q', '-b', 'main');
  g(repo, 'config', 'user.email', 't@example.com');
  g(repo, 'config', 'user.name', 'T');
  writeFileSync(join(repo, 'README.md'), '# site\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-q', '-m', 'init');
  await initVault('wt-test-pass');
  createProfile({ display: 'Work' });
  ann = await connect('Ann Agent');
  ben = await connect('ben');
});

afterAll(() => {
  lockVault();
  closeDb();
  rmSync(base, { recursive: true, force: true });
});

describe('worktrees', () => {
  it('needs a project with a repo_path', async () => {
    expect((await ann.call('vaultf_worktree_create', {})).text).toMatch(/no repo_path/);
    await ann.call('vaultf_project_create', { name: 'site', repo_path: join(base, 'missing') });
    expect((await ann.call('vaultf_worktree_create', { project: 'site' })).text).toMatch(/does not exist/);
    await ann.call('vaultf_project_create', { name: 'site', repo_path: repo });
  });

  it('gives each agent its own checkout and branch per task', async () => {
    const task = await ben.call('vaultf_board_post', { kind: 'task', to: 'Ann Agent', title: 'Header', project: 'site' });
    const claim = await ann.call('vaultf_board_claim', { id: task.data['id'], worktree: true });
    const w = claim.data['worktree'];
    expect(w.branch).toBe(`vaultf/ann-agent/${task.data['id']}`);
    expect(w.path).toBe(join(base, 'site.worktrees', `ann-agent-${task.data['id']}`));
    expect(existsSync(join(w.path, 'README.md'))).toBe(true);
    expect(g(w.path, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(w.branch);
    // Asking again returns the same one
    const again = await ann.call('vaultf_worktree_create', { project: 'site', task_id: task.data['id'] });
    expect(again.data['created']).toBe(false);
    expect(again.data['worktree'].id).toBe(w.id);

    // ben gets his own, separate
    const own = await ben.call('vaultf_worktree_create', { project: 'site' });
    expect(own.data['worktree'].path).not.toBe(w.path);
    expect(own.data['worktree'].branch).toMatch(/^vaultf\/ben\/work-/);

    // Work shows up in the list: uncommitted, then a commit ahead of main
    writeFileSync(join(w.path, 'header.ts'), 'export {}\n');
    let list = await ben.call('vaultf_worktree_list', { project: 'site' });
    const mine = list.data['worktrees'].find((x: { id: string }) => x.id === w.id);
    expect(mine.changed_files).toBe(1);
    expect((await ben.call('vaultf_worktree_remove', { id: w.id })).text).toMatch(/belongs to Ann Agent/);
    expect((await ann.call('vaultf_worktree_remove', { id: w.id })).text).toMatch(/uncommitted/);
    g(w.path, 'add', '.');
    g(w.path, '-c', 'user.email=a@x', '-c', 'user.name=A', 'commit', '-q', '-m', 'header');
    list = await ann.call('vaultf_worktree_list', { mine: true });
    expect(list.data['worktrees'][0].ahead).toBe(1);

    // Removing keeps the branch (unmerged): the work is never lost
    const rm = await ann.call('vaultf_worktree_remove', { id: w.id, delete_branch: true });
    expect(rm.text).toMatch(/branch .* was kept/);
    expect(existsSync(w.path)).toBe(false);
    expect(g(repo, 'branch', '--list', w.branch)).toContain(w.branch);
    expect(getAuditLog({ action: 'worktree_create' }).total).toBe(2);
  });

  it('refuses odd base refs', async () => {
    expect((await ann.call('vaultf_worktree_create', { project: 'site', base: '--upload-pack=x' })).isError).toBe(true);
    expect((await ann.call('vaultf_worktree_create', { project: 'site', base: 'nope-branch' })).text).toMatch(/not a branch or commit/);
  });
});
