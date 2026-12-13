import * as api from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import type { AgentKey, AgentKeyCreated } from '../../shared/types.js';
import { icon } from '../icons.js';

type ToolDef = { name: string; ic: Parameters<typeof icon>[0]; desc: string; write?: boolean; color: string };

/** What an agent can call. Kept in step with src/mcp/server.ts and src/mail/mcp-tools.ts. */
const VAULT_TOOLS: ToolDef[] = [
  { name: 'authenticate',        ic: 'fingerprint', color: '#6366f1', desc: 'Trade the agent key for a 6-hour scoped token. Only works while unlocked.' },
  { name: 'list_accounts',       ic: 'layers',      color: '#8b5cf6', desc: 'Every account grouped by service: two Cloudflares, three GitHubs. No values.' },
  { name: 'list_profiles',       ic: 'profile',     color: '#0ea5e9', desc: 'Profiles this key may read.' },
  { name: 'list_secrets',        ic: 'list',        color: '#14b8a6', desc: 'Labels and metadata, filter by type or service. No values.' },
  { name: 'get_secret',          ic: 'key',         color: '#f59e0b', desc: 'One decrypted value by id. Audited.' },
  { name: 'get_secret_by_label', ic: 'search',      color: '#f97316', desc: 'Find by name, partial and case-insensitive. Audited.' },
  { name: 'get_context',         ic: 'note',        color: '#eab308', desc: 'Load the profile\'s notes as agent instructions.' },
  { name: 'list_mcp_servers',    ic: 'mcp',         color: '#a855f7', desc: 'MCP server configs stored in the profile.' },
  { name: 'credential_request',  ic: 'bolt',        color: '#10b981', desc: 'Call an API with a stored key it never sees. Allowed hosts only; you approve each agent once.' },
  { name: 'create_secret',       ic: 'plus',        color: '#ef4444', desc: 'Save a new secret.', write: true },
];

const MAIL_TOOLS: ToolDef[] = [
  { name: 'mail_list_mailboxes', ic: 'inbox',     color: '#e11d48', desc: 'Connected mailboxes. Never their tokens.' },
  { name: 'mail_search',         ic: 'search',    color: '#e11d48', desc: 'List or search a folder. Marked untrusted.' },
  { name: 'mail_read',           ic: 'mail-open', color: '#e11d48', desc: 'One message as inert text.' },
  { name: 'mail_draft',          ic: 'pencil',    color: '#e11d48', desc: 'Save a draft and get its content hash.', write: true },
  { name: 'mail_send',           ic: 'send',      color: '#e11d48', desc: 'Send a saved draft exactly as shown, after you say so.', write: true },
  { name: 'mail_label / move / archive', ic: 'archive', color: '#e11d48', desc: 'Low-risk triage.', write: true },
];

const BOARD_TOOLS: ToolDef[] = [
  { name: 'vaultf_board_agents', ic: 'agents', color: '#0ea5e9', desc: 'Who else is connected, by name. Also tells the agent its own name.' },
  { name: 'vaultf_board_post',   ic: 'send',   color: '#0ea5e9', desc: 'Leave a task or note for one agent, any agent, or you. Replies thread.' },
  { name: 'vaultf_board_list / vaultf_board_read', ic: 'list', color: '#0ea5e9', desc: 'Its inbox and threads. It only sees items sent by it, to it, or to any agent.' },
  { name: 'vaultf_board_claim',  ic: 'check',  color: '#0ea5e9', desc: 'Take an open task so no other agent starts it.' },
  { name: 'vaultf_board_update', ic: 'pencil', color: '#0ea5e9', desc: 'Done or failed with a result, release, or cancel its own task.' },
  { name: 'vaultf_board_wait',   ic: 'bolt',   color: '#0ea5e9', desc: 'Idle until something new arrives (up to 2 minutes per call).' },
];

function toolCard(t: ToolDef): string {
  return `<div class="tool-card">
    <span class="brand-tile" style="width:32px;height:32px;--brand:${t.color}">${icon(t.ic, 15)}</span>
    <div><code>${escHtml(t.name)}</code><span class="tool-tag ${t.write ? 'write' : 'read'}">${t.write ? 'write' : 'read'}</span>
    <p>${escHtml(t.desc)}</p></div>
  </div>`;
}

export async function renderAgents(root: HTMLElement) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div>
        <div class="page-title">Agents</div>
        <div class="page-subtitle">Agent keys let Claude, Cursor, Kiro and others read the profiles you allow, only while the vault is unlocked.</div>
      </div>
      <button class="btn-primary btn-icon" id="btn-new-agent">${icon('plus', 14)} New agent key</button>
    </div>
    <div id="api-requests"></div>
    <div id="agents-list"></div>

    <div class="section-title">Tools your agents get</div>
    <div class="tool-grid">${VAULT_TOOLS.map(toolCard).join('')}</div>
    <div class="section-title">Agent board tools <span style="text-transform:none;letter-spacing:0;font-weight:500">(<a href="#board">open the board</a>)</span></div>
    <div class="tool-grid">${BOARD_TOOLS.map(toolCard).join('')}</div>
    <div class="section-title">Mail tools <span style="text-transform:none;letter-spacing:0;font-weight:500">(when MAIL_ENABLED=true)</span></div>
    <div class="tool-grid">${MAIL_TOOLS.map(toolCard).join('')}</div>
  </div>`;

  const listEl = root.querySelector<HTMLElement>('#agents-list')!;
  const reqEl = root.querySelector<HTMLElement>('#api-requests')!;
  let agents: AgentKey[] = [];

  async function refresh() {
    agents = await api.listAgents().catch(() => []);
    renderList();
    await renderRequests();
  }

  /** Agents asking to use a credential for API calls (credential_request). */
  async function renderRequests() {
    const pending = await api.listApiGrants('pending').catch(() => []);
    if (!pending.length) { reqEl.innerHTML = ''; return; }
    reqEl.innerHTML = `<div class="section-title" style="margin-top:0">API access requests</div>
      ${pending.map(g => `
        <div class="agent-row">
          <span class="brand-tile" style="width:34px;height:34px;--brand:#10b981">${icon('bolt', 16)}</span>
          <div style="flex:1"><strong>${escHtml(g.agent_name)}</strong> wants to call APIs with <strong>${escHtml(g.secret_label ?? g.secret_id)}</strong>
            <div class="text-muted text-sm">The agent gets responses only, never the key. Asked ${timeAgo(g.requested_at)}.</div></div>
          <button class="btn-primary btn-sm" data-grant-ok="${escHtml(g.id)}">Allow</button>
          <button class="btn-ghost btn-sm" data-grant-no="${escHtml(g.id)}">Block</button>
        </div>`).join('')}`;
    reqEl.querySelectorAll<HTMLButtonElement>('[data-grant-ok],[data-grant-no]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset['grantOk'] ?? btn.dataset['grantNo']!;
        try {
          await api.decideApiGrant(id, btn.dataset['grantOk'] ? 'approved' : 'denied');
          toast(btn.dataset['grantOk'] ? 'Allowed' : 'Blocked', 'success');
        } catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
        await renderRequests();
      });
    });
  }

  function renderList() {
    if (!agents.length) {
      listEl.innerHTML = `<div class="empty-state empty-hero" style="padding:36px 24px">
        <div class="empty-art">${icon('robot', 28)}</div>
        <div class="empty-title">No agents connected yet</div>
        <div class="empty-desc">Create a key per agent, then on Windows double-click <code>connect-claude.bat</code> (Claude Desktop) or <code>connect-antigravity.bat</code> (Antigravity) and paste it. Other agents: run <code>npm run vaultf -- mcp-config</code> for a ready-to-paste config.</div>
      </div>`;
      return;
    }
    listEl.innerHTML = agents.map(a => {
      const revoked = a.revoked_at !== null;
      return `
        <div class="agent-row" style="${revoked ? 'opacity:0.5' : ''}">
          <span class="brand-tile" style="width:34px;height:34px;--brand:${revoked ? '#9ca3af' : '#6366f1'}">${icon('robot', 16)}</span>
          <div class="agent-name" style="flex:1">${escHtml(a.name)}</div>
          <div>
            ${a.profiles.map(p => `<span class="badge badge-credential" style="margin-right:4px;font-size:11px">${p === '*' ? 'all profiles' : escHtml(p)}</span>`).join('')}
          </div>
          <span class="badge ${a.can_write ? 'badge-mcp' : 'badge-env'}">${a.can_write ? `${icon('pencil', 11)}&nbsp;read-write` : `${icon('eye', 11)}&nbsp;read-only`}</span>
          <span class="agent-status text-muted">${a.last_used_at ? `Last used ${timeAgo(a.last_used_at)}` : 'Never used'}</span>
          ${!revoked
            ? `<button class="btn-danger btn-sm" data-revoke="${a.id}">Revoke</button>`
            : `<span class="text-danger text-sm">Revoked</span>`
          }
        </div>
      `;
    }).join('');

    listEl.querySelectorAll<HTMLButtonElement>('[data-revoke]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset['revoke']!;
        const a  = agents.find(x => x.id === id);
        if (!confirm(`Revoke key for "${a?.name}"? This cannot be undone.`)) return;
        await api.revokeAgent(id);
        toast(`Revoked ${a?.name}`, 'success');
        refresh();
      });
    });
  }

  root.querySelector('#btn-new-agent')?.addEventListener('click', () => {
    openNewAgentModal(async (created) => {
      showKeyOnce(created);
      await refresh();
    });
  });

  await refresh();
}

function openNewAgentModal(onCreated: (a: AgentKeyCreated) => void | Promise<void>) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-title">New Agent Key</div>
      <div class="form-row">
        <label>Agent Name</label>
        <input id="a-name" placeholder="e.g. claude-code" autocomplete="off" />
      </div>
      <div class="form-row">
        <label>Allowed Profiles</label>
        <div id="a-profiles" style="display:flex;flex-direction:column;gap:6px;font-size:13px">
          <span class="text-muted">Loading profiles...</span>
        </div>
      </div>
      <div class="form-row">
        <label style="display:flex;align-items:center;gap:6px;text-transform:none;letter-spacing:0">
          <input type="checkbox" id="a-write" />
          Allow write access (create secrets, save mail drafts, label/move mail)
        </label>
      </div>
      <div class="modal-actions">
        <button class="btn-ghost" id="a-cancel">Cancel</button>
        <button class="btn-primary" id="a-create">Generate Key</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.querySelector<HTMLInputElement>('#a-name')?.focus();

  const profBox = overlay.querySelector<HTMLElement>('#a-profiles')!;
  api.listProfiles().then(profiles => {
    if (!profiles.length) { profBox.innerHTML = '<span class="text-muted">Create a profile first.</span>'; return; }
    profBox.innerHTML = `
      <label style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-weight:600;margin:0">
        <input type="checkbox" id="a-all-profiles" />
        All profiles <span class="text-muted" style="font-weight:400;font-size:12px">(including ones you add later)</span>
      </label>` + profiles.map(p => `
      <label style="display:flex;align-items:center;gap:8px;text-transform:none;letter-spacing:0;font-weight:400;margin:0">
        <input type="checkbox" data-profile-check value="${escHtml(p.id)}" ${profiles.length === 1 ? 'checked' : ''} />
        <span class="profile-dot" style="background:${escHtml(p.color)}"></span>
        ${escHtml(p.display)} <span class="text-muted mono" style="font-size:11px">${escHtml(p.id)}</span>
      </label>`).join('');
    const all = profBox.querySelector<HTMLInputElement>('#a-all-profiles')!;
    const singles = [...profBox.querySelectorAll<HTMLInputElement>('input[data-profile-check]')];
    all.addEventListener('change', () => {
      for (const c of singles) { c.disabled = all.checked; if (all.checked) c.checked = true; }
    });
  }).catch(() => { profBox.innerHTML = '<span class="text-danger">Could not load profiles.</span>'; });

  const close = () => overlay.remove();

  async function create() {
    const btn      = overlay.querySelector<HTMLButtonElement>('#a-create')!;
    const name     = (overlay.querySelector<HTMLInputElement>('#a-name')?.value ?? '').trim();
    const canWrite = overlay.querySelector<HTMLInputElement>('#a-write')?.checked ?? false;
    const allProfiles = overlay.querySelector<HTMLInputElement>('#a-all-profiles')?.checked ?? false;
    const profiles = allProfiles ? ['*']
      : [...overlay.querySelectorAll<HTMLInputElement>('input[data-profile-check]:checked')].map(c => c.value);

    if (!name)            { toast('Name required', 'error'); return; }
    if (!profiles.length) { toast('Pick at least one profile', 'error'); return; }

    btn.disabled = true;
    try {
      const created = await api.createAgent({ name, profiles, can_write: canWrite });
      close();
      await onCreated(created);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Failed', 'error');
      btn.disabled = false;
    }
  }

  overlay.querySelector('#a-create')?.addEventListener('click', create);
  overlay.querySelector('#a-cancel')?.addEventListener('click', close);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); if (e.key === 'Enter') void create(); });
}

function showKeyOnce(agent: AgentKeyCreated) {
  // Detect install path relative to this page's origin for a sensible default
  const isWin = navigator.platform.startsWith('Win');
  const defaultPath = isWin
    ? 'C:\\\\path\\\\to\\\\vaultf\\\\dist\\\\mcp\\\\stdio.js'
    : '/path/to/VaultF/dist/mcp/stdio.js';
  const sessionFile = isWin
    ? '%LOCALAPPDATA%\\\\VaultF\\\\sessions\\\\current.token'
    : '~/.vaultf/sessions/current.token';

  const snippet = {
    mcpServers: {
      vaultf: {
        command: 'node',
        args: [defaultPath],
        env: {
          VAULTF_AGENT_KEY: agent.raw_key,
        },
      },
    },
  };

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="max-width:580px">
      <div class="modal-title">Save this agent key — shown once</div>
      <p style="color:var(--muted);font-size:13px;margin-bottom:12px">
        Copy the key and paste it into your agent's config. It cannot be recovered after you close this.
      </p>

      <label>Agent Key</label>
      <div class="key-reveal-box mono" id="raw-key" style="margin-bottom:16px">${escHtml(agent.raw_key)}</div>

      <label>mcp.json snippet</label>
      <p style="font-size:11px;color:var(--muted);margin-bottom:6px">
        Replace the <code>args</code> path with the actual path to your built VaultF server.
        VaultF must be running and unlocked; the bridge reads the session token automatically. If you changed <code>VAULT_DATA_DIR</code> or <code>PORT</code>, add the same values to <code>env</code>.
      </p>
      <pre id="snippet-pre" style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius);padding:12px;font-size:11px;overflow:auto;color:var(--text);max-height:240px">${escHtml(JSON.stringify(snippet, null, 2))}</pre>

      <div class="modal-actions" style="margin-top:16px">
        <button class="btn-ghost" id="copy-key">Copy key</button>
        <button class="btn-ghost" id="copy-snippet">Copy snippet</button>
        <button class="btn-primary" id="close-reveal">Done — I saved it</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  overlay.querySelector('#copy-key')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(agent.raw_key);
    toast('Key copied', 'success');
  });
  overlay.querySelector('#copy-snippet')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(JSON.stringify(snippet, null, 2));
    toast('Snippet copied', 'success');
  });
  overlay.querySelector('#close-reveal')?.addEventListener('click', () => overlay.remove());
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000)      return 'just now';
  if (diff < 3_600_000)   return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000)  return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString();
}
