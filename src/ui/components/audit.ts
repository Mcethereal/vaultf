import * as api from '../client.js';
import { escHtml } from '../app.js';
import type { AuditAction } from '../../shared/types.js';

const ACTION_COLORS: Record<AuditAction, string> = {
  read: 'var(--accent)', list: 'var(--muted)', unlock: 'var(--success)',
  lock: 'var(--warn)', create: 'var(--success)', update: 'var(--accent)',
  delete: 'var(--danger)', agent_auth: 'var(--accent)',
  mail_list: 'var(--muted)', mail_search: 'var(--muted)', mail_read: 'var(--accent)',
  mail_draft: 'var(--accent)', mail_send: 'var(--warn)', mail_update: 'var(--accent)',
  mail_denied: 'var(--danger)',
  api_request: 'var(--warn)', api_denied: 'var(--danger)', api_grant: 'var(--accent)',
  board_post: 'var(--accent)', board_claim: 'var(--success)', board_update: 'var(--muted)',
  agent_connect: 'var(--success)', agent_update: 'var(--accent)',
  import: 'var(--success)',
};

export async function renderAudit(root: HTMLElement, profileId: string | null) {
  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div class="page-title">Audit Log</div>
      <button class="btn-ghost btn-sm" id="btn-export">Download JSONL</button>
    </div>
    <div class="flex gap-2" style="margin-bottom:16px">
      <select id="f-profile" style="max-width:160px">
        <option value="">All profiles</option>
      </select>
      <select id="f-caller" style="max-width:160px">
        <option value="">All callers</option>
        <option value="ui">ui</option>
      </select>
    </div>
    <div style="overflow-x:auto">
      <table class="audit-table">
        <thead>
          <tr>
            <th>Time</th><th>Action</th><th>Profile</th><th>Item</th><th>Caller</th>
          </tr>
        </thead>
        <tbody id="audit-body"></tbody>
      </table>
    </div>
    <div id="audit-pagination" class="flex gap-2 items-center" style="margin-top:16px"></div>
  </div>`;

  const profileFilter = root.querySelector<HTMLSelectElement>('#f-profile')!;
  const profiles = await api.listProfiles().catch(() => []);
  profiles.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.display;
    if (p.id === profileId) opt.selected = true;
    profileFilter.appendChild(opt);
  });

  // Callers = the UI plus every agent key name (revoked ones too, for history)
  const callerFilter = root.querySelector<HTMLSelectElement>('#f-caller')!;
  const agents = await api.listAgents().catch(() => []);
  [...new Set(agents.map(a => a.name))].sort().forEach(name => {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    callerFilter.appendChild(opt);
  });

  let page = 0;
  const limit = 50;

  async function load() {
    const body    = root.querySelector<HTMLElement>('#audit-body')!;
    const pager   = root.querySelector<HTMLElement>('#audit-pagination')!;
    const profile = profileFilter.value;
    const caller  = root.querySelector<HTMLSelectElement>('#f-caller')?.value ?? '';

    const result = await api.getAudit({
      limit,
      offset: page * limit,
      profile_id: profile || undefined,
      caller: caller || undefined,
    }).catch(() => ({ entries: [], total: 0 }));

    body.innerHTML = result.entries.map(e => {
      const profileCell = escHtml(e.profile_id ?? '--');
      const itemCell    = escHtml(e.item_label  ?? '--');
      return `
        <tr>
          <td class="mono text-sm text-muted">${new Date(e.ts).toLocaleString()}</td>
          <td><span style="color:${ACTION_COLORS[e.action] ?? 'var(--muted)'};font-weight:500">${escHtml(e.action)}</span></td>
          <td class="text-sm">${profileCell}</td>
          <td class="text-sm" style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"
              title="${escHtml(e.item_label ?? '')}">${itemCell}</td>
          <td class="mono text-sm">${escHtml(e.caller)}</td>
        </tr>`;
    }).join('') || `<tr><td colspan="5" class="text-muted" style="text-align:center;padding:24px">No entries yet</td></tr>`;

    const totalPages = Math.ceil(result.total / limit);
    pager.innerHTML = totalPages > 1 ? `
      <button class="btn-ghost btn-sm" id="btn-prev" ${page === 0 ? 'disabled' : ''}>&larr; Prev</button>
      <span class="text-muted text-sm">Page ${page + 1} of ${totalPages} &middot; ${result.total} entries</span>
      <button class="btn-ghost btn-sm" id="btn-next" ${page >= totalPages - 1 ? 'disabled' : ''}>Next &rarr;</button>
    ` : `<span class="text-muted text-sm">${result.total} entries</span>`;

    pager.querySelector('#btn-prev')?.addEventListener('click', () => { page--; load(); });
    pager.querySelector('#btn-next')?.addEventListener('click', () => { page++; load(); });
  }

  profileFilter.addEventListener('change', () => { page = 0; load(); });
  root.querySelector('#f-caller')?.addEventListener('change', () => { page = 0; load(); });

  root.querySelector('#btn-export')?.addEventListener('click', async () => {
    const all = await api.getAudit({ limit: 10000 });
    const blob = new Blob([all.entries.map(e => JSON.stringify(e)).join('\n')], { type: 'application/jsonl' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `vaultf-audit-${Date.now()}.jsonl`;
    a.click();
  });

  await load();
}
