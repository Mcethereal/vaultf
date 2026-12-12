import * as api from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import type { AgentKey, AgentKeyCreated } from '../../shared/types.js';

export async function renderAgents(root: HTMLElement) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div class="page-title">Agent Keys</div>
      <button class="btn-primary" id="btn-new-agent">+ New agent key</button>
    </div>
    <p class="text-muted text-sm" style="margin-bottom:16px">
      Agent keys allow AI agents (Freebuff, Kiro, Antigravity) to read credentials after you've unlocked the vault.
      Each key is shown once �?store it in the agent's MCP config immediately.
    </p>
    <div id="agents-list"></div>
  </div>`;

  const listEl = root.querySelector<HTMLElement>('#agents-list')!;
  let agents: AgentKey[] = [];

  async function refresh() {
    agents = await api.listAgents().catch(() => []);
    renderList();
  }

  function renderList() {
    if (!agents.length) {
      listEl.innerHTML = `<p class="text-muted">No agent keys yet.</p>`;
      return;
    }
    listEl.innerHTML = agents.map(a => {
      const revoked = a.revoked_at !== null;
      return `
        <div class="agent-row" style="${revoked ? 'opacity:0.5' : ''}">
          <div class="agent-name" style="flex:1">${escHtml(a.name)}</div>
          <div>
            ${a.profiles.map(p => `<span class="badge badge-credential" style="margin-right:4px;font-size:11px">${escHtml(p)}</span>`).join('')}
          </div>
          <span class="badge ${a.can_write ? 'badge-mcp' : 'badge-env'}">${a.can_write ? '✏️ read-write' : '👁 read-only'}</span>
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

function openNewAgentModal(onCreated: (a: AgentKeyCreated) => void) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-title">New Agent Key</div>
      <div class="form-row">
        <label>Agent Name</label>
        <input id="a-name" placeholder="freebuff" />
      </div>
      <div class="form-row">
        <label>Allowed Profiles (comma-separated)</label>
        <input id="a-profiles" placeholder="profile-slug-1, profile-slug-2" />
        <div style="font-size:11px;color:var(--muted);margin-top:4px">Use the profile slugs shown in the sidebar. Leave blank to allow all.</div>
      </div>
      <div class="form-row">
        <label>
          <input type="checkbox" id="a-write" style="width:auto;margin-right:6px" />
          Allow write access (agent can create secrets)
        </label>
      </div>
      <div class="modal-actions">
        <button class="btn-ghost" id="a-cancel">Cancel</button>
        <button class="btn-primary" id="a-create">Generate Key</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  async function create() {
    const name     = (overlay.querySelector<HTMLInputElement>('#a-name')?.value ?? '').trim();
    const profRaw  = overlay.querySelector<HTMLInputElement>('#a-profiles')?.value ?? '';
    const canWrite = overlay.querySelector<HTMLInputElement>('#a-write')?.checked ?? false;
    const profiles = profRaw.split(',').map(s => s.trim()).filter(Boolean);

    if (!name)             { toast('Name required', 'error'); return; }
    if (!profiles.length)  { toast('At least one profile required', 'error'); return; }

    try {
      const created = await api.createAgent({ name, profiles, can_write: canWrite });
      overlay.remove();
      onCreated(created);
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Failed', 'error');
    }
  }

  overlay.querySelector('#a-create')?.addEventListener('click', create);
  overlay.querySelector('#a-cancel')?.addEventListener('click', () => overlay.remove());
}

function showKeyOnce(agent: AgentKeyCreated) {
  // Detect install path relative to this page's origin for a sensible default
  const isWin = navigator.platform.startsWith('Win');
  const defaultPath = isWin
    ? 'D:\\\\Vault_F\\\\dist\\\\mcp\\\\stdio.js'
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
          // Optional — the MCP server reads the session file automatically
          // from the default location. Set this only if your data dir is custom.
          VAULT_DATA_DIR: '(optional — only needed if you changed VAULT_DATA_DIR in .env)',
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
        The agent reads the session token automatically — no <code>VAULTF_SESSION_FILE</code> needed.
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
