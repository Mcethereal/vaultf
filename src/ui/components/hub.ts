/**
 * MCP hub: the owner's other MCP servers (Graphify, GitHub, Cloudflare...),
 * configured once in VaultF and shared with the agents the owner picks.
 * Keys come from the vault and never reach the agents.
 */
import * as api from '../client.js';
import type { HubServerView, HubBindingView, HubServerConfig } from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import { icon } from '../icons.js';
import { liveRefresh } from '../live.js';

interface VaultItem { id: string; label: string; profile: string }

interface Preset {
  id: string; name: string; label: string; hint: string; config: HubServerConfig; secretFor?: string;
}

// Remote servers that accept a token in a header (checked against their docs, Dec 2026)
const PRESETS: Preset[] = [
  {
    id: 'github', name: 'github', label: 'GitHub', secretFor: 'Authorization',
    hint: 'GitHub\'s remote MCP server with a personal access token from the vault. Add one server per account (github-work, github-personal).',
    config: { transport: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: [{ name: 'Authorization', prefix: 'Bearer ' }] },
  },
  {
    id: 'cloudflare', name: 'cloudflare', label: 'Cloudflare', secretFor: 'Authorization',
    hint: 'Cloudflare\'s API MCP server with a Cloudflare API token (user or account token). One server per account.',
    config: { transport: 'http', url: 'https://mcp.cloudflare.com/mcp', headers: [{ name: 'Authorization', prefix: 'Bearer ' }] },
  },
  {
    id: 'stdio', name: '', label: 'Local program', hint: 'A server VaultF starts on this PC, e.g. npx some-mcp-server. Put keys in environment variables from the vault.',
    config: { transport: 'stdio', command: 'npx', args: ['-y', ''], env: [] },
  },
  {
    id: 'http', name: '', label: 'Remote URL', hint: 'Any Streamable HTTP (or older HTTP+SSE) MCP server. Put keys in headers from the vault.',
    config: { transport: 'http', url: 'https://', headers: [] },
  },
];

function ago(ts: number | null): string {
  if (!ts) return 'never';
  const d = Date.now() - ts;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString();
}

const STATE: Record<string, { label: string; cls: string }> = {
  ready: { label: 'Running', cls: 'pill-done' },
  starting: { label: 'Starting', cls: 'pill-claimed' },
  stopped: { label: 'Idle', cls: 'pill-posted' },
  error: { label: 'Error', cls: 'pill-failed' },
};

function where(s: HubServerView): string {
  const c = s.config;
  return c.transport === 'stdio' ? `${c.command ?? ''} ${(c.args ?? []).join(' ')}`.trim() : (c.url ?? '');
}

function accessCell(s: HubServerView, agent: { id: string; name: string }): string {
  const a = s.access.find((x) => x.agent_id === agent.id);
  const mode = !a ? 'none' : a.tools.includes('*') ? 'all' : 'some';
  const count = a && mode === 'some' ? ` (${a.tools.length})` : '';
  return `<div class="hub-access-row">
    <span class="hub-agent">${escHtml(agent.name)}</span>
    <select data-access="${escHtml(s.id)}" data-agent="${escHtml(agent.id)}">
      <option value="none" ${mode === 'none' ? 'selected' : ''}>No access</option>
      <option value="all" ${mode === 'all' ? 'selected' : ''}>All tools</option>
      <option value="some" ${mode === 'some' ? 'selected' : ''}>Chosen tools${count}</option>
    </select>
    ${mode === 'some' ? `<button class="btn-ghost btn-sm" data-pick="${escHtml(s.id)}" data-agent="${escHtml(agent.id)}">Choose</button>` : ''}
  </div>`;
}

function serverCard(s: HubServerView, agents: Array<{ id: string; name: string }>): string {
  const st = STATE[s.status.state] ?? { label: s.status.state, cls: 'pill-posted' };
  const enabledTools = s.tools.filter((t) => !t.disabled).length;
  return `<div class="card hub-card ${s.enabled ? '' : 'hub-off'}">
    <div class="hub-card-head">
      <div style="min-width:0">
        <div class="hub-name">${icon('plug', 15)} <span class="mono">${escHtml(s.name)}</span>
          <span class="board-pill ${st.cls}">${s.enabled ? st.label : 'Off'}</span>
          <span class="text-muted" style="font-size:12px">${s.config.transport === 'stdio' ? 'local program' : 'remote'}</span></div>
        <div class="hub-where mono">${escHtml(where(s))}</div>
        ${s.config.description ? `<div class="text-muted" style="font-size:12.5px;margin-top:2px">${escHtml(s.config.description)}</div>` : ''}
      </div>
      <div class="flex gap-2" style="flex-shrink:0">
        <button class="btn-ghost btn-sm" data-restart="${escHtml(s.id)}" title="Start (or restart) and list its tools">${icon('refresh', 13)} ${s.status.state === 'ready' ? 'Restart' : 'Test'}</button>
        ${s.status.state === 'ready' ? `<button class="btn-ghost btn-sm" data-stop="${escHtml(s.id)}">Stop</button>` : ''}
        <button class="btn-ghost btn-sm" data-edit="${escHtml(s.id)}">${icon('pencil', 13)} Edit</button>
        <button class="btn-ghost btn-sm" data-del="${escHtml(s.id)}" title="Remove">${icon('trash', 13)}</button>
      </div>
    </div>
    ${s.status.last_error ? `<div class="hub-error">${escHtml(s.status.last_error)}${s.status.retry_at ? ` <span class="text-muted">(next try in ${Math.max(1, Math.ceil((s.status.retry_at - Date.now()) / 1000))}s)</span>` : ''}</div>` : ''}
    <div class="hub-meta text-muted">
      ${s.tools.length ? `${enabledTools} of ${s.tools.length} tools shared` : 'Tools not known yet: press Test'}
      · used ${ago(s.status.last_used_at)}${s.status.restarts ? ` · ${s.status.restarts} restart${s.status.restarts === 1 ? '' : 's'}` : ''}
    </div>
    <div class="hub-grid">
      <div>
        <div class="hub-sub">Who may use it</div>
        ${agents.length ? agents.map((a) => accessCell(s, a)).join('') : '<div class="text-muted" style="font-size:12.5px">No agents yet. Connect one on the Agents page.</div>'}
      </div>
      <div>
        <div class="hub-sub">Tools <span class="text-muted" style="font-weight:400;text-transform:none;letter-spacing:0">(untick to keep a tool from every agent)</span></div>
        <div class="hub-tools">
          ${s.tools.map((t) => `<label class="check-line" title="${escHtml(t.description)}"><input type="checkbox" data-tool="${escHtml(s.id)}" value="${escHtml(t.name)}" ${t.disabled ? '' : 'checked'} />
            <span class="mono">${escHtml(t.name)}</span>${t.read_only ? ' <span class="text-muted" style="font-size:11px">read-only</span>' : ''}</label>`).join('') || '<span class="text-muted" style="font-size:12.5px">-</span>'}
        </div>
      </div>
    </div>
    ${s.status.log.length ? `<details class="hub-log"><summary>Server output (${s.status.log.length} lines, vault values masked)</summary><pre>${escHtml(s.status.log.join('\n'))}</pre></details>` : ''}
  </div>`;
}

export async function renderHub(root: HTMLElement) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div>
        <div class="page-title">MCP hub</div>
        <div class="page-subtitle">Set up your other MCP servers once. Every agent you allow gets their tools through VaultF as <span class="mono">server__tool</span>, the keys stay in the vault, and every call is in the audit log.</div>
      </div>
      <button class="btn-primary btn-icon" id="h-add">${icon('plus', 14)} Add server</button>
    </div>
    <div id="h-list"><div class="text-muted">Loading...</div></div>
  </div>`;

  let snap: api.HubSnapshot | null = null;
  const list = root.querySelector<HTMLElement>('#h-list')!;

  const load = async () => {
    try { snap = await api.getHub(); } catch (e) { list.innerHTML = `<div class="hub-error">${escHtml(e instanceof Error ? e.message : 'Failed')}</div>`; return; }
    if (!snap.enabled) {
      list.innerHTML = '<div class="hub-error">The MCP hub is turned off (HUB_ENABLED=false in .env).</div>';
      return;
    }
    list.innerHTML = snap.servers.length
      ? snap.servers.map((s) => serverCard(s, snap!.agents)).join('')
      : `<div class="empty-state"><div class="empty-title">No servers yet</div>
          <div class="empty-desc">Add GitHub, Cloudflare, Graphify or any MCP server. Several accounts of one service? Add one server per account, e.g. github-work and github-personal.</div></div>`;
  };

  const byId = (id: string) => snap?.servers.find((s) => s.id === id);
  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    try { await fn(); if (okMsg) toast(okMsg, 'success'); } catch (e) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
    await load();
  };

  list.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!t) return;
    const d = t.dataset;
    if (d['restart']) {
      t.disabled = true;
      t.innerHTML = 'Starting...';
      void run(async () => { const s = await api.restartHubServer(d['restart']!); toast(`${s.name}: ${s.tools.length} tools`, 'success'); });
    }
    if (d['stop']) void run(() => api.stopHubServer(d['stop']!), 'Stopped');
    if (d['edit']) { const s = byId(d['edit']); if (s) void editor(s, null, load); }
    if (d['del']) {
      const s = byId(d['del']);
      if (s && confirm(`Remove ${s.name}? Agents lose its tools right away. Its keys stay in the vault.`)) void run(() => api.deleteHubServer(s.id), 'Removed');
    }
    if (d['pick']) { const s = byId(d['pick']); if (s) pickTools(s, d['agent']!, load); }
  });

  list.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    const d = el.dataset;
    if (d['access']) {
      const s = byId(d['access']);
      if (!s) return;
      if (el.value === 'some') { pickTools(s, d['agent']!, load); return; }
      void run(() => api.setHubAccess(s.id, d['agent']!, el.value === 'all' ? ['*'] : []), 'Access saved');
    }
    if (d['tool']) {
      const s = byId(d['tool']);
      if (!s) return;
      const off = new Set(s.config.disabled_tools ?? []);
      if ((el as HTMLInputElement).checked) off.delete(el.value); else off.add(el.value);
      void run(() => api.updateHubServer(s.id, { config: { ...stripViews(s.config), disabled_tools: [...off] } }));
    }
  });

  root.querySelector('#h-add')?.addEventListener('click', () => choosePreset(load));
  liveRefresh(root, (e) => e.type === 'hub' || (e.type === 'audit' && e.action.startsWith('hub_')) || e.type === 'agents', load, 600);
  await load();
}

/** The UI shows labels next to vault references; the server wants the plain config back. */
function stripViews(c: HubServerView['config']): HubServerConfig {
  const clean = (l: HubBindingView[] | undefined) => (l ?? []).map(({ secret_label: _l, secret_profile: _p, ...b }) => b);
  return { ...c, env: clean(c.env), headers: clean(c.headers) };
}

function choosePreset(done: () => Promise<void>) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal" style="max-width:560px">
    <div class="modal-title">Add an MCP server</div>
    <div class="hub-presets">${PRESETS.map((p) => `<button class="hub-preset" data-p="${p.id}"><strong>${escHtml(p.label)}</strong><span>${escHtml(p.hint)}</span></button>`).join('')}</div>
    <div class="modal-actions"><button class="btn-ghost" id="x">Cancel</button></div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#x')?.addEventListener('click', close);
  overlay.querySelectorAll<HTMLElement>('[data-p]').forEach((b) => b.addEventListener('click', () => {
    close();
    void editor(null, PRESETS.find((p) => p.id === b.dataset['p'])!, done);
  }));
}

async function vaultItems(): Promise<VaultItem[]> {
  const out: VaultItem[] = [];
  for (const p of await api.listProfiles()) {
    for (const s of await api.listSecrets(p.id)) {
      if (s.category === 'credential' || s.category === 'env') out.push({ id: s.id, label: s.label, profile: p.display });
    }
  }
  return out;
}

function bindingRow(b: Partial<HubBindingView>, items: VaultItem[], kind: 'env' | 'header'): string {
  const fromVault = Boolean(b.secret_id) || (!b.value && kind === 'header');
  return `<div class="hub-bind" data-bind>
    <input data-f="name" placeholder="${kind === 'env' ? 'GITHUB_TOKEN' : 'Authorization'}" value="${escHtml(b.name ?? '')}" />
    <select data-f="src"><option value="vault" ${fromVault ? 'selected' : ''}>From vault</option><option value="text" ${fromVault ? '' : 'selected'}>Text</option></select>
    <select data-f="secret" ${fromVault ? '' : 'hidden'}><option value="">Pick a vault item...</option>${items.map((i) => `<option value="${escHtml(i.id)}" ${i.id === b.secret_id ? 'selected' : ''}>${escHtml(i.label)} · ${escHtml(i.profile)}</option>`).join('')}</select>
    <input data-f="value" placeholder="value (not secret)" value="${escHtml(b.value ?? '')}" ${fromVault ? 'hidden' : ''} />
    <input data-f="field" placeholder="field" title="value, secret_value, username or extra:&lt;key&gt;" value="${escHtml(b.field ?? '')}" ${fromVault ? '' : 'hidden'} style="width:90px" />
    <input data-f="prefix" placeholder="prefix" title="Put in front of the value, e.g. Bearer " value="${escHtml(b.prefix ?? '')}" style="width:80px" />
    <button class="btn-ghost btn-sm" data-rm title="Remove">${icon('x', 12)}</button>
  </div>`;
}

function readBindings(box: HTMLElement): HubBindingView[] {
  return [...box.querySelectorAll<HTMLElement>('[data-bind]')].map((row) => {
    const v = (f: string) => row.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-f="${f}"]`)!.value;
    const b: HubBindingView = { name: v('name').trim() };
    if (v('src') === 'vault') { b.secret_id = v('secret'); if (v('field').trim()) b.field = v('field').trim(); } else b.value = v('value');
    if (v('prefix')) b.prefix = v('prefix');
    return b;
  }).filter((b) => b.name);
}

async function editor(existing: HubServerView | null, preset: Preset | null, done: () => Promise<void>) {
  const items = await vaultItems().catch(() => [] as VaultItem[]);
  const cfg: HubServerConfig = existing ? stripViews(existing.config) : structuredClone(preset!.config);
  const name = existing?.name ?? preset?.name ?? '';
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal" style="max-width:720px">
    <div class="modal-title">${existing ? `Edit ${escHtml(existing.name)}` : `Add ${escHtml(preset!.label)}`}</div>
    ${preset ? `<div class="text-muted" style="font-size:12.5px;margin:-4px 0 12px">${escHtml(preset.hint)}</div>` : ''}
    <div class="form-row"><label>Name <span class="text-muted" style="text-transform:none;letter-spacing:0;font-weight:400">(tools appear as name__tool)</span></label>
      <input id="e-name" value="${escHtml(name)}" placeholder="github-work" maxlength="32" /></div>
    <div class="form-row"><label>Description</label><input id="e-desc" value="${escHtml(cfg.description ?? '')}" placeholder="What agents use it for (optional)" /></div>
    ${cfg.transport === 'stdio' ? `
      <div class="form-row"><label>Command</label><input id="e-cmd" class="hub-code" value="${escHtml(cfg.command ?? '')}" placeholder="npx" /></div>
      <div class="form-row"><label>Arguments (one per line)</label><textarea id="e-args" class="hub-code" rows="3">${escHtml((cfg.args ?? []).join('\n'))}</textarea></div>
      <div class="form-row"><label>Working folder (optional)</label><input id="e-cwd" class="hub-code" value="${escHtml(cfg.cwd ?? '')}" /></div>
      <div class="form-row"><label>Environment variables</label><div id="e-binds">${(cfg.env ?? []).map((b) => bindingRow(b, items, 'env')).join('')}</div>
        <button class="btn-ghost btn-sm" id="e-addb">${icon('plus', 12)} Add variable</button></div>`
    : `
      <div class="form-row"><label>URL</label><input id="e-url" class="hub-code" value="${escHtml(cfg.url ?? '')}" /></div>
      <div class="form-row"><label>Headers</label><div id="e-binds">${(cfg.headers ?? []).map((b) => bindingRow(b, items, 'header')).join('')}</div>
        <button class="btn-ghost btn-sm" id="e-addb">${icon('plus', 12)} Add header</button></div>`}
    <div class="form-row"><label>Timeout per call (seconds)</label><input id="e-timeout" type="number" min="1" max="600" value="${cfg.timeout_ms ? Math.round(cfg.timeout_ms / 1000) : ''}" placeholder="60" style="width:100px" /></div>
    <div class="text-muted" style="font-size:12px">Vault values are read only when VaultF starts the server. Agents never see them, and they are masked in results and logs.</div>
    <div class="modal-actions">
      <button class="btn-ghost" id="e-cancel">Cancel</button>
      <button class="btn-primary" id="e-save">${existing ? 'Save' : 'Add and test'}</button>
    </div>
  </div>`;
  document.body.appendChild(overlay);
  const kind = cfg.transport === 'stdio' ? 'env' : 'header';
  const binds = overlay.querySelector<HTMLElement>('#e-binds')!;
  binds.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('[data-rm]'); if (b) b.closest('[data-bind]')?.remove(); });
  binds.addEventListener('change', (e) => {
    const el = e.target as HTMLSelectElement;
    if (el.dataset['f'] !== 'src') return;
    const row = el.closest<HTMLElement>('[data-bind]')!;
    const vault = el.value === 'vault';
    row.querySelector<HTMLElement>('[data-f="secret"]')!.hidden = !vault;
    row.querySelector<HTMLElement>('[data-f="field"]')!.hidden = !vault;
    row.querySelector<HTMLElement>('[data-f="value"]')!.hidden = vault;
  });
  overlay.querySelector('#e-addb')?.addEventListener('click', () => binds.insertAdjacentHTML('beforeend', bindingRow({}, items, kind)));
  const close = () => overlay.remove();
  overlay.querySelector('#e-cancel')?.addEventListener('click', close);
  overlay.querySelector('#e-save')?.addEventListener('click', async () => {
    const val = (id: string) => overlay.querySelector<HTMLInputElement>(id)?.value ?? '';
    const next: HubServerConfig = { transport: cfg.transport, disabled_tools: cfg.disabled_tools ?? [] };
    if (val('#e-desc').trim()) next.description = val('#e-desc').trim();
    if (cfg.transport === 'stdio') {
      next.command = val('#e-cmd').trim();
      next.args = val('#e-args').split('\n').map((a) => a.trim()).filter(Boolean);
      if (val('#e-cwd').trim()) next.cwd = val('#e-cwd').trim();
      next.env = readBindings(binds);
    } else {
      next.url = val('#e-url').trim();
      next.headers = readBindings(binds);
    }
    const secs = Number(val('#e-timeout'));
    if (secs > 0) next.timeout_ms = secs * 1000;
    try {
      const saved = existing
        ? await api.updateHubServer(existing.id, { name: val('#e-name'), config: next })
        : await api.createHubServer({ name: val('#e-name'), config: next });
      close();
      if (!existing) {
        try { const s = await api.restartHubServer(saved.id); toast(`${s.name} works: ${s.tools.length} tools. Now choose who may use it.`, 'success'); }
        catch (e) { toast(`Saved, but it did not start: ${e instanceof Error ? e.message : ''}`, 'error'); }
      } else toast('Saved. It restarts with the new settings on next use.', 'success');
      await done();
    } catch (e) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
  });
  overlay.querySelector<HTMLInputElement>('#e-name')?.focus();
}

function pickTools(s: HubServerView, agentId: string, done: () => Promise<void>) {
  const cur = s.access.find((a) => a.agent_id === agentId)?.tools ?? [];
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal" style="max-width:520px">
    <div class="modal-title">Tools of ${escHtml(s.name)} this agent may use</div>
    ${s.tools.length ? `<div class="hub-tools" style="max-height:360px">${s.tools.map((t) => `<label class="check-line" title="${escHtml(t.description)}">
      <input type="checkbox" value="${escHtml(t.name)}" ${cur.includes('*') || cur.includes(t.name) ? 'checked' : ''} ${t.disabled ? 'disabled' : ''}/>
      <span class="mono">${escHtml(t.name)}</span>${t.read_only ? ' <span class="text-muted" style="font-size:11px">read-only</span>' : ''}${t.disabled ? ' <span class="text-muted" style="font-size:11px">off for everyone</span>' : ''}</label>`).join('')}</div>
      <button class="btn-ghost btn-sm" id="t-ro" style="margin-top:8px">Only read-only tools</button>`
    : '<div class="text-muted">Press Test on the server first so VaultF learns its tools.</div>'}
    <div class="modal-actions"><button class="btn-ghost" id="t-cancel">Cancel</button><button class="btn-primary" id="t-save">Save</button></div>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => { overlay.remove(); void done(); };
  overlay.querySelector('#t-cancel')?.addEventListener('click', close);
  overlay.querySelector('#t-ro')?.addEventListener('click', () => {
    overlay.querySelectorAll<HTMLInputElement>('input[type=checkbox]').forEach((c) => { c.checked = s.tools.find((t) => t.name === c.value)?.read_only === true; });
  });
  overlay.querySelector('#t-save')?.addEventListener('click', async () => {
    const tools = [...overlay.querySelectorAll<HTMLInputElement>('input[type=checkbox]:checked')].map((c) => c.value);
    try { await api.setHubAccess(s.id, agentId, tools); toast('Access saved', 'success'); } catch (e) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
    close();
  });
}
