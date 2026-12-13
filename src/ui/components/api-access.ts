/**
 * "Agent API access" panel inside a credential's view: the host allowlist,
 * how the key is sent, and which agents may use it through credential_request.
 */
import * as api from '../client.js';
import type { ApiAccessConfig, ApiGrant } from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import { icon } from '../icons.js';
import { API_PRESETS, presetForProvider } from '../../proxy/types.js';

function authText(c: ApiAccessConfig): string {
  return c.auth.in === 'header'
    ? `header <code>${escHtml(c.auth.name)}: ${escHtml(c.auth.format)}</code>`
    : `query parameter <code>?${escHtml(c.auth.name)}={secret}</code>`;
}

const STATUS_LABEL: Record<string, string> = { approved: 'Allowed', pending: 'Asked, waiting for you', denied: 'Blocked' };
const STATUS_CLASS: Record<string, string> = { approved: 'badge-env', pending: 'badge-note', denied: 'badge-file' };

export async function renderApiAccess(box: HTMLElement, secretId: string, providerId: string | null) {
  let data: Awaited<ReturnType<typeof api.getApiAccess>>;
  try {
    data = await api.getApiAccess(secretId);
  } catch {
    box.innerHTML = '';
    return;
  }

  function view() {
    const c = data.config;
    if (!c) {
      box.innerHTML = `
        <div class="api-access">
          <div class="api-access-head">${icon('bolt', 14)} <strong>Agent API access</strong> <span class="badge badge-file" style="font-size:10px">Off</span></div>
          <p class="text-muted text-sm" style="margin:6px 0 10px">Let agents call an API with this key through VaultF. The agent gets the response, never the key.</p>
          <button class="btn-ghost btn-sm" id="aa-setup">${icon('plus', 12)} Set up</button>
        </div>`;
      box.querySelector('#aa-setup')?.addEventListener('click', () => form(null));
      return;
    }
    const grantFor = (agentId: string): ApiGrant | undefined => data.grants.find((g) => g.agent_id === agentId);
    const rows = data.agents.map((a) => {
      const g = grantFor(a.id);
      const status = g?.status;
      const badge = status ? `<span class="badge ${STATUS_CLASS[status]}" style="font-size:10px">${STATUS_LABEL[status]}</span>` : '<span class="text-muted text-sm">Not asked</span>';
      const used = g?.use_count ? `<span class="text-muted text-sm">${g.use_count} call${g.use_count === 1 ? '' : 's'}</span>` : '';
      const btns = status === 'approved'
        ? `<button class="btn-ghost btn-sm" data-deny="${escHtml(a.id)}">Revoke</button>`
        : `<button class="btn-primary btn-sm" data-approve="${escHtml(a.id)}">Allow</button>${status === 'pending' ? ` <button class="btn-ghost btn-sm" data-deny="${escHtml(a.id)}">Block</button>` : ''}`;
      return `<div class="api-agent-row">${icon('robot', 13)} <span style="flex:1">${escHtml(a.name)}</span> ${used} ${badge} ${btns}</div>`;
    }).join('');
    box.innerHTML = `
      <div class="api-access">
        <div class="api-access-head">${icon('bolt', 14)} <strong>Agent API access</strong> <span class="badge badge-env" style="font-size:10px">On</span>
          <span style="flex:1"></span><button class="btn-ghost btn-sm" id="aa-edit">${icon('pencil', 12)} Edit</button></div>
        <div class="text-sm" style="margin:8px 0 4px">Hosts: ${c.hosts.map((h) => `<span class="meta-chip api-host">${escHtml(h)}</span>`).join(' ')}</div>
        <div class="text-sm text-muted" style="margin-bottom:10px">Sent as ${authText(c)}</div>
        <label style="margin-top:4px">Agents</label>
        ${rows || '<div class="text-muted text-sm">No agent key can read this profile yet.</div>'}
      </div>`;
    box.querySelector('#aa-edit')?.addEventListener('click', () => form(c));
    box.querySelectorAll<HTMLButtonElement>('[data-approve],[data-deny]').forEach((b) => {
      b.addEventListener('click', async () => {
        const agentId = b.dataset['approve'] ?? b.dataset['deny']!;
        const status = b.dataset['approve'] ? 'approved' : 'denied';
        try {
          await api.grantApiAccess(secretId, agentId, status);
          data = await api.getApiAccess(secretId);
          view();
        } catch (e: unknown) { toast(e instanceof Error ? e.message : 'Failed', 'error'); }
      });
    });
  }

  function form(current: ApiAccessConfig | null) {
    const suggested = current ? null : presetForProvider(providerId);
    const start: ApiAccessConfig = current ?? suggested?.config ?? { hosts: [], auth: { in: 'header', name: 'Authorization', format: 'Bearer {secret}' } };
    box.innerHTML = `
      <div class="api-access">
        <div class="api-access-head">${icon('bolt', 14)} <strong>Agent API access</strong></div>
        <div class="form-row" style="margin-top:10px">
          <label>Preset</label>
          <select id="aa-preset">
            <option value="">Custom</option>
            ${API_PRESETS.map((p) => `<option value="${p.id}" ${suggested?.id === p.id ? 'selected' : ''}>${escHtml(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="form-row">
          <label>Allowed hosts <span class="text-muted" style="text-transform:none;letter-spacing:0">(one per line, HTTPS)</span></label>
          <textarea id="aa-hosts" style="min-height:60px;font-family:var(--mono)" placeholder="generativelanguage.googleapis.com">${escHtml(start.hosts.join('\n'))}</textarea>
        </div>
        <div class="form-row-2">
          <div><label>Send key as</label>
            <select id="aa-in"><option value="header">Header</option><option value="query">Query parameter</option></select></div>
          <div><label id="aa-name-label">Header name</label><input id="aa-name" style="font-family:var(--mono)" /></div>
        </div>
        <div class="form-row" id="aa-format-row">
          <label>Header value</label>
          <input id="aa-format" style="font-family:var(--mono)" placeholder="{secret}" />
          <div class="text-muted text-sm" style="margin-top:4px">Type the placeholder, never the key itself. {secret} is this key, {secret2} the secondary secret, {basic} is base64(username:secret).</div>
        </div>
        <div class="flex gap-2">
          <button class="btn-primary btn-sm" id="aa-save">Save</button>
          <button class="btn-ghost btn-sm" id="aa-cancel">Cancel</button>
          ${current ? '<span style="flex:1"></span><button class="btn-danger btn-sm" id="aa-off">Turn off</button>' : ''}
        </div>
      </div>`;
    const $ = <T extends HTMLElement>(id: string) => box.querySelector<T>(id)!;
    const fill = (c: ApiAccessConfig) => {
      $<HTMLTextAreaElement>('#aa-hosts').value = c.hosts.join('\n');
      $<HTMLSelectElement>('#aa-in').value = c.auth.in;
      $<HTMLInputElement>('#aa-name').value = c.auth.name;
      $<HTMLInputElement>('#aa-format').value = c.auth.in === 'header' ? c.auth.format : '{secret}';
      sync();
    };
    const sync = () => {
      const q = $<HTMLSelectElement>('#aa-in').value === 'query';
      $('#aa-name-label').textContent = q ? 'Parameter name' : 'Header name';
      $('#aa-format-row').style.display = q ? 'none' : '';
    };
    fill(start);
    $<HTMLSelectElement>('#aa-in').addEventListener('change', sync);
    $<HTMLSelectElement>('#aa-preset').addEventListener('change', (e) => {
      const p = API_PRESETS.find((x) => x.id === (e.target as HTMLSelectElement).value);
      if (!p) return;
      const hosts = $<HTMLTextAreaElement>('#aa-hosts').value.trim();
      fill({ ...p.config, hosts: p.config.hosts.length ? p.config.hosts : hosts.split('\n').filter(Boolean) });
    });
    $('#aa-cancel').addEventListener('click', view);
    box.querySelector('#aa-off')?.addEventListener('click', async () => {
      if (!confirm('Turn off agent API access for this key? Agents will no longer be able to use it for calls.')) return;
      await api.clearApiAccess(secretId);
      data = await api.getApiAccess(secretId);
      view();
    });
    $('#aa-save').addEventListener('click', async () => {
      const inWhere = $<HTMLSelectElement>('#aa-in').value;
      const name = $<HTMLInputElement>('#aa-name').value.trim();
      const fmtEl = $<HTMLInputElement>('#aa-format');
      if (inWhere === 'header') {
        if (!fmtEl.value.trim()) fmtEl.value = '{secret}';
        if (!/\{secret\}|\{secret2\}|\{basic\}/.test(fmtEl.value)) {
          toast('Header value must contain {secret}. Type {secret} literally, not the key itself: VaultF fills the key in.', 'error');
          fmtEl.focus();
          return;
        }
      }
      const config: ApiAccessConfig = {
        hosts: $<HTMLTextAreaElement>('#aa-hosts').value.split(/[\n,]/).map((h) => h.trim()).filter(Boolean),
        auth: inWhere === 'query' ? { in: 'query', name } : { in: 'header', name, format: $<HTMLInputElement>('#aa-format').value.trim() },
      };
      try {
        await api.setApiAccess(secretId, config);
        data = await api.getApiAccess(secretId);
        toast('Agent API access saved', 'success');
        view();
      } catch (e: unknown) { toast(e instanceof Error ? e.message : 'Could not save', 'error'); }
    });
  }

  view();
}
