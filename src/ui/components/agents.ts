import * as api from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import type { AgentKey, AgentKeyCreated } from '../../shared/types.js';
import { icon } from '../icons.js';
import { liveRefresh, onLive, enableBrowserNotifications } from '../live.js';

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
  { name: 'vaultf_board_agents', ic: 'agents', color: '#0ea5e9', desc: 'Who is connected, what each is good at, who is online, plus a short how-to.' },
  { name: 'vaultf_board_profile', ic: 'tag',   color: '#0ea5e9', desc: 'The agent sets its own skills, so work for skill:images finds it.' },
  { name: 'vaultf_board_post',   ic: 'send',   color: '#0ea5e9', desc: 'A task, note or artifact for one agent, a skill, any agent, or you. Replies thread.' },
  { name: 'vaultf_board_list / vaultf_board_read', ic: 'list', color: '#0ea5e9', desc: 'Its inbox and threads. It only sees items sent by it, to it, or to any agent.' },
  { name: 'vaultf_board_claim',  ic: 'check',  color: '#0ea5e9', desc: 'Take an open task so no other agent starts it.' },
  { name: 'vaultf_board_update', ic: 'pencil', color: '#0ea5e9', desc: 'Done or failed with a result, hand off with notes, release, or cancel.' },
  { name: 'vaultf_board_wait',   ic: 'bolt',   color: '#0ea5e9', desc: 'Idle until something new arrives (up to 2 minutes per call).' },
];

function toolCard(t: ToolDef): string {
  return `<div class="tool-card">
    <span class="brand-tile" style="width:32px;height:32px;--brand:${t.color}">${icon(t.ic, 15)}</span>
    <div><code>${escHtml(t.name)}</code><span class="tool-tag ${t.write ? 'write' : 'read'}">${t.write ? 'write' : 'read'}</span>
    <p>${escHtml(t.desc)}</p></div>
  </div>`;
}

const CLIENT_LABEL: Record<string, string> = {
  'claude-desktop': 'Claude Desktop',
  'claude-code': 'Claude Code',
  antigravity: 'Antigravity',
  freebuff: 'Freebuff',
  custom: 'Other MCP app',
};

export async function renderAgents(root: HTMLElement) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div>
        <div class="page-title">Agents</div>
        <div class="page-subtitle">Agent keys let Claude, Antigravity, Cursor and others read the profiles you allow, only while the vault is unlocked. This page updates live.</div>
      </div>
      <div class="flex gap-2">
        <button class="btn-ghost btn-sm" id="btn-new-agent" title="Make a key and paste it into an app yourself">${icon('key', 13)} New key manually</button>
        <button class="btn-primary btn-icon" id="btn-connect">${icon('plug', 14)} Connect an agent</button>
      </div>
    </div>
    <div id="approvals"></div>
    <div id="agents-list"></div>

    <div class="section-title">Tools your agents get</div>
    <div class="tool-grid">${VAULT_TOOLS.map(toolCard).join('')}</div>
    <div class="section-title">Agent board tools <span style="text-transform:none;letter-spacing:0;font-weight:500">(<a href="#board">open the board</a>)</span></div>
    <div class="tool-grid">${BOARD_TOOLS.map(toolCard).join('')}</div>
    <div class="section-title">Mail tools <span style="text-transform:none;letter-spacing:0;font-weight:500">(when MAIL_ENABLED=true)</span></div>
    <div class="tool-grid">${MAIL_TOOLS.map(toolCard).join('')}</div>
  </div>`;

  const listEl = root.querySelector<HTMLElement>('#agents-list')!;
  const apprEl = root.querySelector<HTMLElement>('#approvals')!;
  let agents: AgentKey[] = [];

  async function refresh() {
    agents = await api.listAgents().catch(() => []);
    renderList();
    await renderApprovals();
  }

  /** Everything waiting for the owner: API access, emails to approve, tasks for you. */
  async function renderApprovals() {
    const r = await api.listApprovals().catch(() => ({ items: [] as api.PendingApproval[], desktop_notifications: false }));
    const pending = r.items;
    const askPopups = !r.desktop_notifications && 'Notification' in window && Notification.permission === 'default';
    if (!pending.length) {
      apprEl.innerHTML = askPopups ? popupsBanner() : '';
      wirePopups();
      return;
    }
    apprEl.innerHTML = `<div class="section-title" style="margin-top:0">${icon('bell', 12)} Waiting for you <span class="chip-count">${pending.length}</span></div>
      ${askPopups ? popupsBanner() : ''}
      ${pending.map(approvalRow).join('')}`;
    wirePopups();
    apprEl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const [act, id] = [btn.dataset['act']!, btn.dataset['id']!];
        btn.disabled = true;
        try {
          if (act === 'grant-ok' || act === 'grant-no') {
            await api.decideApiGrant(id, act === 'grant-ok' ? 'approved' : 'denied');
            toast(act === 'grant-ok' ? 'Allowed' : 'Blocked', 'success');
          } else if (act === 'draft-ok') {
            await api.approveDraft(id);
            toast('Approved. The agent can send it now.', 'success');
          } else if (act === 'draft-no') {
            if (!confirm('Discard this draft? The agent will have to write a new one.')) { btn.disabled = false; return; }
            await api.discardDraft(id);
            toast('Draft discarded', 'success');
          }
        } catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
        await renderApprovals();
      });
    });
    apprEl.querySelectorAll<HTMLButtonElement>('[data-toggle-draft]').forEach(b => b.addEventListener('click', () => {
      b.closest('.approval-row')?.classList.toggle('open');
    }));
  }

  function popupsBanner(): string {
    return `<div class="info-banner" id="popups-banner">${icon('bell', 14)}
      <span style="flex:1">Get a pop-up when an agent asks for something, even when this tab is in the background.</span>
      <button class="btn-ghost btn-sm" id="btn-popups">Turn on pop-ups</button></div>`;
  }

  function wirePopups() {
    apprEl.querySelector('#btn-popups')?.addEventListener('click', async () => {
      const p = await enableBrowserNotifications();
      toast(p === 'granted' ? 'Pop-ups are on' : 'Your browser blocked pop-ups for this page', p === 'granted' ? 'success' : 'error');
      await renderApprovals();
    });
  }

  function approvalRow(a: api.PendingApproval): string {
    const when = timeAgo(a.created_at);
    if (a.kind === 'api_grant') {
      return `<div class="agent-row approval-row">
        <span class="brand-tile" style="width:34px;height:34px;--brand:#10b981">${icon('bolt', 16)}</span>
        <div style="flex:1"><strong>${escHtml(a.agent)}</strong> wants to call APIs with <strong>${escHtml(a.title)}</strong>
          <div class="text-muted text-sm">The agent gets responses only, never the key. Asked ${when}.</div></div>
        <button class="btn-primary btn-sm" data-act="grant-ok" data-id="${escHtml(a.id)}">Allow</button>
        <button class="btn-ghost btn-sm" data-act="grant-no" data-id="${escHtml(a.id)}">Block</button>
      </div>`;
    }
    if (a.kind === 'mail_draft' && a.draft) {
      const d = a.draft;
      const line = (k: string, v: string[]) => v.length ? `<div><span class="text-muted">${k}</span> ${escHtml(v.join(', '))}</div>` : '';
      return `<div class="agent-row approval-row draft">
        <span class="brand-tile" style="width:34px;height:34px;--brand:#e11d48">${icon('send', 16)}</span>
        <div style="flex:1;min-width:0"><strong>${escHtml(a.agent)}</strong> wants to send <strong>${escHtml(d.subject || '(no subject)')}</strong>
          <div class="text-muted text-sm">From ${escHtml(d.from)} to ${escHtml(d.to.join(', '))} · ${when} · <button class="link-btn" data-toggle-draft>Show email</button></div>
          <div class="draft-preview">${line('To', d.to)}${line('Cc', d.cc)}${line('Bcc', d.bcc)}<pre>${escHtml(d.body)}</pre></div></div>
        <button class="btn-primary btn-sm" data-act="draft-ok" data-id="${escHtml(a.id)}">Approve</button>
        <button class="btn-ghost btn-sm" data-act="draft-no" data-id="${escHtml(a.id)}">Discard</button>
      </div>`;
    }
    return `<div class="agent-row approval-row">
      <span class="brand-tile" style="width:34px;height:34px;--brand:#0ea5e9">${icon('board', 16)}</span>
      <div style="flex:1"><strong>${escHtml(a.agent)}</strong> left you a task: <strong>${escHtml(a.title)}</strong>
        <div class="text-muted text-sm">${when}</div></div>
      <a class="btn-ghost btn-sm" href="#board">Open board</a>
    </div>`;
  }

  function renderList() {
    if (!agents.length) {
      listEl.innerHTML = `<div class="empty-state empty-hero" style="padding:36px 24px">
        <div class="empty-art">${icon('robot', 28)}</div>
        <div class="empty-title">No agents connected yet</div>
        <div class="empty-desc">Press <strong>Connect an agent</strong>: VaultF makes a key, writes it into Claude Desktop, Claude Code, Antigravity, Freebuff or any other MCP app for you and checks the connection. You never copy the key. Other apps: use <strong>New key manually</strong> or <code>npm run vaultf -- mcp-config</code>.</div>
        <button class="btn-primary btn-icon" id="btn-connect-empty" style="margin-top:14px">${icon('plug', 14)} Connect an agent</button>
      </div>`;
      listEl.querySelector('#btn-connect-empty')?.addEventListener('click', () => openConnectWizard(agents, null));
      return;
    }
    const now = Date.now();
    listEl.innerHTML = agents.map(a => {
      const revoked = a.revoked_at !== null;
      const online = !revoked && a.last_seen_at !== null && now - a.last_seen_at < 5 * 60_000;
      const seen = a.last_seen_at ?? a.last_used_at;
      return `
        <div class="agent-row" style="${revoked ? 'opacity:0.5' : ''}">
          <span class="agent-avatar ${online ? 'online' : ''}" title="${online ? 'Online' : 'Not seen in the last 5 minutes'}">
            <span class="brand-tile" style="width:34px;height:34px;--brand:${revoked ? '#9ca3af' : '#6366f1'}">${icon('robot', 16)}</span>
          </span>
          <div style="flex:1;min-width:0">
            <div class="agent-name">${escHtml(a.name)}${a.client ? ` <span class="text-muted text-sm" style="font-weight:400">· ${escHtml(CLIENT_LABEL[a.client] ?? a.client)}</span>` : ''}</div>
            ${a.about ? `<div class="text-muted text-sm">${escHtml(a.about)}</div>` : ''}
            <div class="skill-chips">${a.skills.map(sk => `<span class="skill-chip">${escHtml(sk)}</span>`).join('')}${!revoked ? `<button class="link-btn" data-skills="${a.id}">${a.skills.length ? 'edit skills' : '+ add skills'}</button>` : ''}</div>
          </div>
          <div>
            ${a.profiles.map(p => `<span class="badge badge-credential" style="margin-right:4px;font-size:11px">${p === '*' ? 'all profiles' : escHtml(p)}</span>`).join('')}
          </div>
          <span class="badge ${a.can_write ? 'badge-mcp' : 'badge-env'}">${a.can_write ? `${icon('pencil', 11)}&nbsp;read-write` : `${icon('eye', 11)}&nbsp;read-only`}</span>
          <span class="agent-status text-muted">${online ? '<span class="online-text">Online</span>' : seen ? `Seen ${timeAgo(seen)}` : 'Never used'}</span>
          ${!revoked
            ? `<button class="btn-ghost btn-sm" data-reconnect="${a.id}" title="Write a fresh key into an app (keeps the name, skills and board history)">${icon('refresh', 12)} Reconnect</button>
               <button class="btn-danger btn-sm" data-revoke="${a.id}">Revoke</button>`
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
    listEl.querySelectorAll<HTMLButtonElement>('[data-reconnect]').forEach(btn => {
      btn.addEventListener('click', () => openConnectWizard(agents, agents.find(x => x.id === btn.dataset['reconnect']) ?? null));
    });
    listEl.querySelectorAll<HTMLButtonElement>('[data-skills]').forEach(btn => {
      btn.addEventListener('click', () => {
        const a = agents.find(x => x.id === btn.dataset['skills']);
        if (a) editSkills(a, refresh);
      });
    });
  }

  root.querySelector('#btn-new-agent')?.addEventListener('click', () => {
    openNewAgentModal(async (created) => {
      showKeyOnce(created);
      await refresh();
    });
  });
  root.querySelector('#btn-connect')?.addEventListener('click', () => openConnectWizard(agents, null));

  // Live: new approvals, agents signing in, keys made or revoked
  liveRefresh(root, (e) => e.type === 'agents' || e.type === 'approval' || e.type === 'approvals'
    || (e.type === 'audit' && /^(agent_auth|agent_connect|agent_update|api_grant|mail_draft|mail_send)$/.test(e.action)), refresh);

  await refresh();
}

function editSkills(a: AgentKey, done: () => Promise<void>) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal" style="max-width:480px">
    <div class="modal-title">${escHtml(a.name)}: skills</div>
    <p class="text-muted text-sm" style="margin-bottom:12px">Other agents can send work to <code>skill:&lt;name&gt;</code>, and whoever has the skill picks it up. Agents can also set their own with <code>vaultf_board_profile</code>.</p>
    <div class="form-row"><label>Skills (comma separated)</label><input id="s-skills" value="${escHtml(a.skills.join(', '))}" placeholder="images, frontend, code-review, research, mail" /></div>
    <div class="form-row"><label>About (one line)</label><input id="s-about" maxlength="300" value="${escHtml(a.about)}" placeholder="e.g. Claude Code in the website repo; good at React and tests" /></div>
    <div class="modal-actions"><button class="btn-ghost" id="s-cancel">Cancel</button><button class="btn-primary" id="s-save">Save</button></div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#s-cancel')?.addEventListener('click', close);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  overlay.querySelector('#s-save')?.addEventListener('click', async () => {
    const skills = overlay.querySelector<HTMLInputElement>('#s-skills')!.value.split(',').map(x => x.trim()).filter(Boolean);
    const about = overlay.querySelector<HTMLInputElement>('#s-about')!.value;
    try { await api.updateAgent(a.id, { skills, about }); toast('Saved', 'success'); close(); await done(); }
    catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
  });
  overlay.querySelector<HTMLInputElement>('#s-skills')?.focus();
}

// ─── Connect an agent ────────────────────────────────────────────────────────

const WIZ_CLIENTS: Array<{ id: api.ClientId; name: string; desc: string; color: string }> = [
  { id: 'claude-desktop', name: 'Claude Desktop', desc: 'The Claude app for Windows and Mac.', color: '#d97757' },
  { id: 'claude-code', name: 'Claude Code', desc: 'The claude command line, every project.', color: '#6366f1' },
  { id: 'antigravity', name: 'Antigravity', desc: 'Google Antigravity (Gemini).', color: '#0ea5e9' },
  { id: 'freebuff', name: 'Freebuff', desc: 'Freebuff CLI (~/.agents/mcp.json).', color: '#10b981' },
  { id: 'custom', name: 'Other MCP app', desc: 'Write directly into any mcp.json file (Cursor, Kiro, Windsurf, etc.).', color: '#8b5cf6' },
];

/**
 * Makes the key, writes it into the app's config on this PC, checks it with a
 * real call through the bridge, then waits for the app itself to sign in.
 * The key never reaches this page.
 */
function openConnectWizard(agents: AgentKey[], reconnect: AgentKey | null) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal wizard" style="max-width:680px">
    <div class="modal-title">${icon('plug', 16)} ${reconnect ? `Reconnect ${escHtml(reconnect.name)}` : 'Connect an agent'}</div>
    <div id="wiz-body"></div>
  </div>`;
  document.body.appendChild(overlay);
  const body = overlay.querySelector<HTMLElement>('#wiz-body')!;
  const close = () => { stopWait?.(); overlay.remove(); };
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  let stopWait: (() => void) | null = null;
  let detected: api.ClientInfo[] = [];
  let platform = '';
  let client: api.ClientId = (reconnect?.client as api.ClientId | null) ?? 'claude-desktop';
  let customConfigPath = '';

  function clientStateInfo(id: api.ClientId): { text: string; ok: boolean } {
    const d = detected.find(x => x.id === id);
    if (!d) return { text: '', ok: false };
    if (id === 'custom') return { text: 'Any mcp.json path', ok: false };
    return {
      text: d.configured ? 'VaultF already added' : d.detected ? 'Found on this PC' : 'Not found',
      ok: d.detected,
    };
  }

  function updateClientStates() {
    for (const c of WIZ_CLIENTS) {
      const el = body.querySelector<HTMLElement>(`[data-client-state="${c.id}"]`);
      if (!el) continue;
      const info = clientStateInfo(c.id);
      el.textContent = info.text;
      el.className = `client-state${info.ok ? ' ok' : ''}`;
      el.style.display = info.text ? '' : 'none';
    }
  }

  function stepChoose() {
    body.innerHTML = `
      <p class="text-muted text-sm" style="margin-bottom:14px">VaultF makes a key for the app, writes it into the app's settings on this PC and checks the connection. You never see or copy the key, and no chat ever gets it.</p>
      <div class="form-row"><label>App</label>
        <div class="client-cards">${WIZ_CLIENTS.map(c => {
          return `<button type="button" class="client-card ${c.id === client ? 'active' : ''}" data-client="${c.id}">
            <span class="brand-tile" style="width:30px;height:30px;--brand:${c.color}">${icon('robot', 14)}</span>
            <strong>${c.name}</strong><span class="text-muted text-sm">${c.desc}</span>
            <span class="client-state" data-client-state="${c.id}" style="display:none"></span>
          </button>`;
        }).join('')}</div>
      </div>
      <div class="form-row" id="w-config-path-row" style="${client === 'custom' ? '' : 'display:none'}">
        <label>MCP config file path</label>
        <input id="w-config-path" placeholder="~/.cursor/mcp.json" value="${escHtml(customConfigPath)}" autocomplete="off" />
        <div class="path-chips">
          <button type="button" class="path-chip" data-path-preset="~/.cursor/mcp.json">~/.cursor/mcp.json</button>
          <button type="button" class="path-chip" data-path-preset="~/.kiro/settings/mcp.json">~/.kiro/settings/mcp.json</button>
          <button type="button" class="path-chip" data-path-preset="~/.agents/mcp.json">~/.agents/mcp.json</button>
        </div>
      </div>
      ${reconnect ? `<div class="info-banner">${icon('info', 14)}<span>${escHtml(reconnect.name)} gets a new key. The old key stops working at once; its name, skills and board history stay.</span></div>`
        : `<div class="form-row"><label>Agent name <span class="text-muted" style="text-transform:none;letter-spacing:0;font-weight:400">(other agents address it by this name)</span></label>
        <input id="w-name" autocomplete="off" /></div>
        <div class="text-sm text-muted" id="w-name-hint" style="margin:-6px 0 10px"></div>`}
      <div class="form-row"><label>Profiles it may use</label><div id="w-profiles" class="profile-checks"><span class="text-muted">Loading...</span></div></div>
      <div class="form-row"><label style="display:flex;align-items:center;gap:6px;text-transform:none;letter-spacing:0">
        <input type="checkbox" id="w-write" ${reconnect?.can_write ? 'checked' : ''} /> Allow write access (save secrets, draft and send mail, label mail)</label></div>
      <div class="modal-actions">
        <button class="btn-ghost" id="w-cancel">Cancel</button>
        <button class="btn-primary" id="w-go">${icon('plug', 13)} ${reconnect ? 'Reconnect' : 'Connect'}</button>
      </div>`;
    updateClientStates();
    const nameEl = body.querySelector<HTMLInputElement>('#w-name');
    const hintEl = body.querySelector<HTMLElement>('#w-name-hint');
    const pathRow = body.querySelector<HTMLElement>('#w-config-path-row');
    const pathEl = body.querySelector<HTMLInputElement>('#w-config-path');
    pathEl?.addEventListener('input', () => { customConfigPath = pathEl.value; });
    body.querySelectorAll<HTMLButtonElement>('[data-path-preset]').forEach(btn => btn.addEventListener('click', () => {
      if (!pathEl) return;
      pathEl.value = btn.dataset['pathPreset'] ?? '';
      customConfigPath = pathEl.value;
      pathEl.focus();
    }));
    const suggest = () => {
      if (!nameEl) return;
      const base: string = client;
      let n: string = base; let i = 2;
      while (agents.some(a => a.name.toLowerCase() === n.toLowerCase())) n = `${base}-${i++}`;
      nameEl.value = n;
      updateHint();
    };
    const updateHint = () => {
      if (!nameEl || !hintEl) return;
      const taken = agents.find(a => a.name.toLowerCase() === nameEl.value.trim().toLowerCase());
      hintEl.textContent = !taken ? '' : taken.revoked_at !== null
        ? 'A revoked key used this name. Pick another one.'
        : `"${taken.name}" exists already: connecting replaces its key (it keeps its skills and board history).`;
    };
    nameEl?.addEventListener('input', updateHint);
    body.querySelectorAll<HTMLButtonElement>('[data-client]').forEach(b => b.addEventListener('click', () => {
      const prevDefault = nameEl && WIZ_CLIENTS.some(c => nameEl.value.startsWith(c.id));
      client = b.dataset['client'] as api.ClientId;
      body.querySelectorAll('[data-client]').forEach(x => x.classList.toggle('active', x === b));
      if (pathRow) pathRow.style.display = client === 'custom' ? '' : 'none';
      if (prevDefault || !nameEl?.value) suggest();
    }));
    if (nameEl) suggest();
    body.querySelector('#w-cancel')?.addEventListener('click', close);

    const profBox = body.querySelector<HTMLElement>('#w-profiles')!;
    void api.listProfiles().then(profiles => {
      const had = new Set(reconnect?.profiles ?? []);
      const all = had.has('*');
      profBox.innerHTML = `<label class="check-line strong"><input type="checkbox" id="w-all" ${all ? 'checked' : ''}/> All profiles <span class="text-muted" style="font-weight:400;font-size:12px">(including ones you add later)</span></label>`
        + profiles.map(p => `<label class="check-line"><input type="checkbox" data-prof value="${escHtml(p.id)}" ${all || had.has(p.id) || (!reconnect && profiles.length === 1) ? 'checked' : ''} ${all ? 'disabled' : ''}/>
          <span class="profile-dot" style="background:${escHtml(p.color)}"></span>${escHtml(p.display)}</label>`).join('');
      const allEl = profBox.querySelector<HTMLInputElement>('#w-all')!;
      allEl.addEventListener('change', () => profBox.querySelectorAll<HTMLInputElement>('[data-prof]').forEach(c => { c.disabled = allEl.checked; if (allEl.checked) c.checked = true; }));
    });

    body.querySelector('#w-go')?.addEventListener('click', async () => {
      const allProfiles = profBox.querySelector<HTMLInputElement>('#w-all')?.checked ?? false;
      const profiles = allProfiles ? ['*'] : [...profBox.querySelectorAll<HTMLInputElement>('[data-prof]:checked')].map(c => c.value);
      if (!profiles.length) { toast('Pick at least one profile', 'error'); return; }
      let configPath: string | undefined;
      if (client === 'custom') {
        configPath = pathEl?.value.trim() ?? '';
        if (!configPath) { toast("Enter the path to the app's mcp.json file", 'error'); pathEl?.focus(); return; }
        customConfigPath = configPath;
      }
      const canWrite = body.querySelector<HTMLInputElement>('#w-write')?.checked ?? false;
      let agentId = reconnect?.id;
      const name = nameEl?.value.trim() ?? reconnect?.name ?? '';
      if (!agentId) {
        if (!name) { toast('Give the agent a name', 'error'); return; }
        const existing = agents.find(a => a.name.toLowerCase() === name.toLowerCase());
        if (existing?.revoked_at !== null && existing) { toast('A revoked key used this name. Pick another one.', 'error'); return; }
        if (existing) agentId = existing.id;
      }
      await stepRun({ client, profiles, can_write: canWrite, ...(agentId ? { agent_id: agentId } : { name }), ...(configPath ? { config_path: configPath } : {}) }, name);
    });
  }

  async function stepRun(req: Parameters<typeof api.connectAgent>[0], name: string) {
    const label = WIZ_CLIENTS.find(c => c.id === req.client)!.name;
    body.innerHTML = `<div class="wiz-steps">
      <div class="wiz-step run">${spinner()} Making a key and writing it into ${escHtml(label)}...</div>
    </div>`;
    let r: api.ConnectResult;
    try {
      r = await api.connectAgent(req);
    } catch (e: unknown) {
      body.innerHTML = `<div class="wiz-steps"><div class="wiz-step bad">${icon('warning', 14)} ${escHtml(e instanceof Error ? e.message : 'Failed')}</div></div>
        <div class="modal-actions"><button class="btn-ghost" id="w-back">Back</button></div>`;
      body.querySelector('#w-back')?.addEventListener('click', stepChoose);
      return;
    }
    const agentName = r.agent.name || name;
    const check = r.check;
    const desktopRunning = r.client === 'claude-desktop' && r.claude_desktop_running;
    body.innerHTML = `<div class="wiz-steps">
      <div class="wiz-step ok">${icon('check', 14)} <div>Key made for <strong>${escHtml(agentName)}</strong> and saved into ${escHtml(label)}. It was never shown.
        <div class="text-muted text-sm mono">${r.files.map(escHtml).join('<br>')}</div></div></div>
      <div class="wiz-step ${check.ok ? 'ok' : 'bad'}">${icon(check.ok ? 'check' : 'warning', 14)} <div>${check.ok
        ? `Live check passed: VaultF started the bridge like ${escHtml(label)} will, signed in${check.you ? ` as <strong>${escHtml(check.you)}</strong>` : ''} and made a real call. Profiles: ${escHtml(check.profiles.join(', ') || '(none)')}.`
        : `Live check failed: ${escHtml(check.message)}`}</div></div>
      <div class="wiz-step">${icon('info', 14)} <div><strong>Last step, in ${escHtml(label)}:</strong><ul>${r.next_steps.map(st => `<li>${escHtml(st)}</li>`).join('')}</ul>
        ${desktopRunning ? `<div class="warn-box">${icon('warning', 13)} Claude Desktop is running right now, so it is still using its old settings.
          <button class="btn-ghost btn-sm" id="w-restart">${icon('refresh', 12)} Restart Claude Desktop for me</button></div>` : ''}</div></div>
      <div class="wiz-step run" id="w-wait">${spinner()} Waiting for ${escHtml(label)} to sign in as ${escHtml(agentName)}...</div>
    </div>
    <div class="modal-actions"><button class="btn-primary" id="w-done">Done</button></div>`;
    body.querySelector('#w-done')?.addEventListener('click', close);
    body.querySelector('#w-restart')?.addEventListener('click', async (ev) => {
      if (!confirm('Restart Claude Desktop now?\n\nThis closes every Claude Desktop window, including chats that are running and any Remote Control session, then opens it again.')) return;
      const b = ev.currentTarget as HTMLButtonElement; b.disabled = true;
      try { const res = await api.restartClaudeDesktop(); toast(res.message, res.ok ? 'success' : 'error', 6000); }
      catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
    });

    // The app's own sign-in shows up as an agent_auth audit event under the agent's name
    const waitEl = body.querySelector<HTMLElement>('#w-wait')!;
    const listeningSince = Date.now();
    const off = onLive((e) => {
      if (e.type !== 'audit' || e.action !== 'agent_auth' || e.caller !== agentName) return;
      // The wizard's own check signed in a moment ago; that event may still be arriving
      if (Date.now() - listeningSince < 1500) return;
      off();
      waitEl.className = 'wiz-step ok';
      waitEl.innerHTML = `${icon('check', 14)} <div><strong>${escHtml(label)} is connected.</strong> It signed in as ${escHtml(agentName)}. Try asking it: <em>"Use vaultf_board_agents to see who is on the VaultF board"</em>.</div>`;
    });
    stopWait = off;
  }

  void api.connectClients().then(r => { detected = r.clients; platform = r.platform; updateClientStates(); }).catch(() => undefined);
  void platform;
  stepChoose();
}

function spinner(): string { return '<span class="spinner"></span>'; }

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
