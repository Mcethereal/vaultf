import * as api from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import type { SecretSummary, SecretCategory, CredentialSubtype, SecretMeta } from '../../shared/types.js';

// ─── Category display config ─────────────────────────────────────────────────

const CAT_LABEL: Record<SecretCategory, string> = {
  credential: 'Credential',
  env:        'Env Var',
  note:       'Note / Context',
  mcp:        'MCP Server',
  file:       'File / Cert',
  mail_oauth: 'Mailbox',
};

const CAT_DESC: Record<SecretCategory, string> = {
  credential: 'API key, token, password, OAuth, SSH key, database URL...',
  env:        'Environment variable to inject into a process',
  note:       'Free-text note or agent context (supports markdown)',
  mcp:        'MCP server config (command + args + env)',
  file:       'File path, certificate, PEM, or config snippet',
  mail_oauth: 'Connected mailbox (managed on the Mail page)',
};

const SUBTYPES: Array<{ value: CredentialSubtype; label: string }> = [
  { value: 'api-key',            label: 'API Key' },
  { value: 'oauth-token',        label: 'OAuth Token' },
  { value: 'username-password',  label: 'Username + Password' },
  { value: 'ssh-key',            label: 'SSH Key' },
  { value: 'database-url',       label: 'Database URL' },
  { value: 'service-account',    label: 'Service Account / JSON Key' },
  { value: 'certificate',        label: 'Certificate / PEM' },
  { value: 'webhook-secret',     label: 'Webhook Secret' },
  { value: 'other',              label: 'Other' },
];

const CATEGORIES: SecretCategory[] = ['credential', 'env', 'note', 'mcp', 'file'];

// ─── Main view ───────────────────────────────────────────────────────────────

export async function renderCredentials(root: HTMLElement, profileId: string) {
  if (!profileId) {
    root.innerHTML = `<div class="page"><p class="text-muted">Select a profile to view credentials.</p></div>`;
    return;
  }

  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div class="page-title">Credentials</div>
      <button class="btn-primary" id="btn-add-secret">+ Add secret</button>
    </div>
    <div class="flex gap-2" style="margin-bottom:16px">
      <input id="search-input" placeholder="Search..." style="max-width:220px" />
      <select id="cat-filter">
        <option value="">All types</option>
        ${CATEGORIES.map(c => `<option value="${c}">${CAT_LABEL[c]}</option>`).join('')}
      </select>
    </div>
    <div id="secrets-grid" class="secret-grid"></div>
  </div>`;

  const grid = root.querySelector<HTMLElement>('#secrets-grid')!;
  let secrets: SecretSummary[] = [];

  async function refresh() {
    secrets = await api.listSecrets(profileId).catch(() => []);
    renderGrid();
  }

  function renderGrid() {
    const q   = (root.querySelector<HTMLInputElement>('#search-input')?.value ?? '').toLowerCase();
    const cat = (root.querySelector<HTMLSelectElement>('#cat-filter')?.value ?? '') as SecretCategory | '';
    const filtered = secrets.filter(s =>
      (!q || s.label.toLowerCase().includes(q) || (s.metadata.tags ?? []).some(t => t.toLowerCase().includes(q))) &&
      (!cat || s.category === cat)
    );

    if (!filtered.length) {
      grid.innerHTML = secrets.length === 0
        ? `<div class="empty-state" style="grid-column:1/-1">
             <div class="empty-icon">&#x1F5C4;</div>
             <div class="empty-title">No secrets yet</div>
             <div class="empty-desc">Click <strong>+ Add secret</strong> to store your first credential.</div>
           </div>`
        : `<div class="empty-state" style="grid-column:1/-1">
             <div class="empty-icon">&#x1F50D;</div>
             <div class="empty-title">No matches</div>
             <div class="empty-desc">Try a different search or category.</div>
           </div>`;
      return;
    }

    grid.innerHTML = filtered.map(s => {
      const sub   = s.metadata.subtype ? `<span class="text-xs text-muted">${escHtml(s.metadata.subtype)}</span>` : '';
      const url   = s.metadata.url_normalized ? `<span>${escHtml(s.metadata.url_normalized)}</span>` : '';
      const user  = s.metadata.username ? `<span>${escHtml(s.metadata.username)}</span>` : '';
      const vname = s.metadata.var_name ? `<span class="mono text-xs">${escHtml(s.metadata.var_name)}</span>` : '';
      return `
        <div class="card secret-card" data-id="${s.id}">
          <div class="secret-card-top">
            <span class="badge badge-${s.category}">${CAT_LABEL[s.category]}</span>
            <button class="btn-ghost btn-xs" data-delete="${s.id}">&#x2715;</button>
          </div>
          <div class="secret-card-label">${escHtml(s.label)}</div>
          ${sub ? `<div>${sub}</div>` : ''}
          <div class="secret-card-meta">${url}${user}${vname}
            <span style="margin-left:auto">${timeAgo(s.updated_at)}</span>
          </div>
        </div>`;
    }).join('');

    grid.querySelectorAll<HTMLElement>('.secret-card').forEach(el => {
      el.addEventListener('click', e => {
        if ((e.target as HTMLElement).closest('[data-delete]')) return;
        openSecretModal(el.dataset['id']!, refresh);
      });
    });

    grid.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach(btn => {
      btn.addEventListener('click', async e => {
        e.stopPropagation();
        const id = btn.dataset['delete']!;
        const s  = secrets.find(x => x.id === id);
        if (!confirm(`Delete "${s?.label}"?`)) return;
        await api.deleteSecret(id);
        toast('Deleted', 'success');
        refresh();
      });
    });
  }

  root.querySelector('#search-input')?.addEventListener('input', renderGrid);
  root.querySelector('#cat-filter')?.addEventListener('change', renderGrid);
  root.querySelector('#btn-add-secret')?.addEventListener('click', () => openAddModal(profileId, refresh));

  await refresh();
}

// ─── Add modal ───────────────────────────────────────────────────────────────

function openAddModal(profileId: string, onDone: () => void) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="max-width:520px">
      <div class="modal-title">Add Secret</div>

      <div class="form-row">
        <label>Type</label>
        <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px" id="cat-picker">
          ${CATEGORIES.map((c, i) => `
            <div class="cat-tile ${i === 0 ? 'selected' : ''}" data-cat="${c}" title="${CAT_DESC[c]}">
              <div style="font-weight:600;font-size:12px">${CAT_LABEL[c]}</div>
            </div>`).join('')}
        </div>
        <input type="hidden" id="m-cat" value="credential" />
      </div>

      <div class="form-row">
        <label>Name / Label</label>
        <input id="m-label" placeholder="e.g. GitHub Personal Token" />
      </div>

      <div id="m-subtype-row" class="form-row">
        <label>Subtype</label>
        <select id="m-subtype">
          ${SUBTYPES.map(s => `<option value="${s.value}">${s.label}</option>`).join('')}
        </select>
      </div>

      <div class="form-row">
        <label id="value-label">Primary Value</label>
        <div style="position:relative">
          <input id="m-value" type="password" placeholder="Paste secret value" autocomplete="off"
            style="padding-right:44px" />
          <button type="button" id="toggle-value" title="Show/hide"
            style="position:absolute;right:0;top:0;bottom:0;width:40px;background:none;border:none;
                   color:var(--muted);cursor:pointer;font-size:14px;border-left:1px solid var(--border)">
            &#x1F441;
          </button>
        </div>
      </div>

      <div id="m-extra-fields"></div>

      <div class="form-row">
        <label>Notes</label>
        <textarea id="m-notes" placeholder="Optional notes, IDs, instructions..."></textarea>
      </div>

      <div class="modal-actions">
        <button class="btn-ghost" id="m-cancel">Cancel</button>
        <button class="btn-primary" id="m-save">Save</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // Inject cat-tile styles inline (no class sheet needed)
  const style = document.createElement('style');
  style.textContent = `
    .cat-tile { padding:8px 4px; border:1px solid var(--border); border-radius:6px; text-align:center;
                cursor:pointer; transition:border-color .15s,background .15s; font-size:11px; color:var(--muted); }
    .cat-tile:hover { border-color:var(--muted); color:var(--text); }
    .cat-tile.selected { border-color:var(--accent); background:rgba(99,102,241,.12); color:var(--text); }
  `;
  overlay.querySelector('.modal')!.prepend(style);

  const catInput     = overlay.querySelector<HTMLInputElement>('#m-cat')!;
  const subtypeRow   = overlay.querySelector<HTMLElement>('#m-subtype-row')!;
  const extraFields  = overlay.querySelector<HTMLElement>('#m-extra-fields')!;
  const valueLabel   = overlay.querySelector<HTMLElement>('#value-label')!;
  const valueInput   = overlay.querySelector<HTMLInputElement>('#m-value')!;

  function switchCategory(cat: SecretCategory) {
    catInput.value = cat;
    overlay.querySelectorAll('.cat-tile').forEach(t => t.classList.remove('selected'));
    overlay.querySelector<HTMLElement>(`[data-cat="${cat}"]`)?.classList.add('selected');

    subtypeRow.style.display = cat === 'credential' ? '' : 'none';

    // Value label + placeholder per category
    const labelMap: Record<SecretCategory, string> = {
      credential: 'Primary Value (token / key / password)',
      env: 'Value',
      note: 'Content (markdown supported)',
      mcp: 'Display value (optional)',
      file: 'File path or content',
      mail_oauth: '',
    };
    valueLabel.textContent = labelMap[cat];
    valueInput.placeholder = cat === 'note' ? 'Write your note here...' : 'Paste secret value';
    valueInput.type = cat === 'note' ? 'text' : 'password';

    // Category-specific extra fields
    if (cat === 'credential') {
      extraFields.innerHTML = `
        <div class="form-row-2">
          <div><label>URL / Service</label><input id="m-url" placeholder="https://api.example.com" /></div>
          <div><label>Username / Email</label><input id="m-username" placeholder="you@example.com" /></div>
        </div>
        <div class="form-row">
          <label>Secondary Secret (optional)</label>
          <input id="m-secret2" type="password" placeholder="e.g. API secret, client secret" autocomplete="off" />
        </div>
        <div id="m-extras-section">
          <label style="display:flex;justify-content:space-between;align-items:center">
            Extra fields
            <button type="button" class="btn-ghost btn-sm" id="btn-add-extra">+ Add field</button>
          </label>
          <div id="m-extras-list"></div>
        </div>`;

      document.getElementById('btn-add-extra')?.addEventListener('click', () => {
        const list = document.getElementById('m-extras-list')!;
        const row = document.createElement('div');
        row.style.cssText = 'display:grid;grid-template-columns:1fr 1fr auto;gap:8px;margin-top:6px';
        row.innerHTML = `
          <input placeholder="Key (e.g. Account ID)" />
          <input placeholder="Value" />
          <button class="btn-ghost btn-sm" style="align-self:end">x</button>`;
        row.querySelector('button')!.addEventListener('click', () => row.remove());
        list.appendChild(row);
      });

    } else if (cat === 'env') {
      extraFields.innerHTML = `
        <div class="form-row">
          <label>Variable Name</label>
          <input id="m-varname" placeholder="MY_API_TOKEN" style="font-family:var(--mono)" />
        </div>`;

    } else if (cat === 'mcp') {
      extraFields.innerHTML = `
        <div class="form-row">
          <label>Command</label>
          <input id="m-cmd" placeholder="node" style="font-family:var(--mono)" />
        </div>
        <div class="form-row">
          <label>Args (space-separated)</label>
          <input id="m-args" placeholder="/path/to/server.js --port 3000" style="font-family:var(--mono)" />
        </div>`;
    } else {
      extraFields.innerHTML = '';
    }
  }

  overlay.querySelectorAll<HTMLElement>('.cat-tile').forEach(tile => {
    tile.addEventListener('click', () => switchCategory(tile.dataset['cat'] as SecretCategory));
  });

  // Init with credential
  switchCategory('credential');
  subtypeRow.style.display = '';

  // Show/hide toggle for value field
  overlay.querySelector('#toggle-value')?.addEventListener('click', () => {
    const inp = overlay.querySelector<HTMLInputElement>('#m-value')!;
    const btn = overlay.querySelector<HTMLButtonElement>('#toggle-value')!;
    if (inp.type === 'password') {
      inp.type = 'text';
      btn.style.color = 'var(--accent)';
      btn.title = 'Hide value';
    } else {
      inp.type = 'password';
      btn.style.color = 'var(--muted)';
      btn.title = 'Show value';
    }
  });

  async function save() {
    const label = (overlay.querySelector<HTMLInputElement>('#m-label')?.value ?? '').trim();
    const value = overlay.querySelector<HTMLInputElement>('#m-value')?.value ?? '';
    const cat   = catInput.value as SecretCategory;
    if (!label) { toast('Name required', 'error'); return; }

    const extras: Array<{ key: string; value: string }> = [];
    document.querySelectorAll<HTMLDivElement>('#m-extras-list > div').forEach(row => {
      const inputs = row.querySelectorAll('input');
      const k = inputs[0]?.value.trim();
      const v = inputs[1]?.value.trim();
      if (k && v) extras.push({ key: k, value: v });
    });

    const argsRaw = overlay.querySelector<HTMLInputElement>('#m-args')?.value.trim() ?? '';

    const meta: SecretMeta = {
      subtype:      (overlay.querySelector<HTMLSelectElement>('#m-subtype')?.value as CredentialSubtype) || undefined,
      url:          overlay.querySelector<HTMLInputElement>('#m-url')?.value      || undefined,
      username:     overlay.querySelector<HTMLInputElement>('#m-username')?.value || undefined,
      secret_value: overlay.querySelector<HTMLInputElement>('#m-secret2')?.value  || undefined,
      var_name:     overlay.querySelector<HTMLInputElement>('#m-varname')?.value  || undefined,
      command:      overlay.querySelector<HTMLInputElement>('#m-cmd')?.value      || undefined,
      args:         argsRaw ? argsRaw.split(/\s+/) : undefined,
      notes:        overlay.querySelector<HTMLTextAreaElement>('#m-notes')?.value || undefined,
      extras:       extras.length ? extras : undefined,
    };

    try {
      await api.createSecret(profileId, { category: cat, label, value, metadata: meta });
      toast('Saved', 'success');
      overlay.remove();
      onDone();
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Failed to save', 'error');
    }
  }

  overlay.querySelector('#m-save')?.addEventListener('click', save);
  overlay.querySelector('#m-cancel')?.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  // Focus label input
  setTimeout(() => overlay.querySelector<HTMLInputElement>('#m-label')?.focus(), 50);
}

// ─── View modal ───────────────────────────────────────────────────────────────

async function openSecretModal(id: string, onDone: () => void) {
  const s = await api.getSecret(id).catch(() => null);
  if (!s) { toast('Could not load secret', 'error'); return; }

  const sub = s.metadata.subtype ? `<span style="color:var(--muted);font-size:12px"> &middot; ${escHtml(s.metadata.subtype)}</span>` : '';
  const extrasHtml = (s.metadata.extras ?? []).map(e =>
    `<div style="display:grid;grid-template-columns:140px 1fr;gap:8px;padding:4px 0;border-bottom:1px solid var(--border)">
      <span style="color:var(--muted);font-size:12px">${escHtml(e.key)}</span>
      <span class="mono" style="font-size:12px">${escHtml(e.value)}</span>
    </div>`).join('');

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal" style="max-width:520px">
      <div class="flex justify-between items-center" style="margin-bottom:16px">
        <div>
          <div style="font-weight:600;font-size:16px">${escHtml(s.label)}</div>
          <span class="badge badge-${s.category}" style="font-size:11px;margin-top:4px">${CAT_LABEL[s.category]}${sub}</span>
        </div>
        <button class="btn-ghost btn-sm" id="btn-close">x</button>
      </div>

      <div style="margin-bottom:16px">
        <label>Primary Value</label>
        <div class="reveal-value mono" id="reveal-val" style="cursor:pointer;user-select:none" title="Click to reveal">
          Click to reveal
        </div>
        <div class="flex gap-2" style="margin-top:8px">
          <button class="btn-ghost btn-sm" id="btn-copy">Copy (30s clear)</button>
        </div>
        <div class="reveal-timer" id="reveal-timer"></div>
      </div>

      ${s.metadata.url ? `
        <div style="margin-bottom:12px">
          <label>URL</label>
          <a href="${escHtml(s.metadata.url)}" target="_blank" class="mono" style="font-size:12px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
            ${escHtml(s.metadata.url)}
          </a>
        </div>` : ''}

      ${s.metadata.username ? `
        <div style="margin-bottom:12px">
          <label>Username</label>
          <div class="mono" style="font-size:13px">${escHtml(s.metadata.username)}</div>
        </div>` : ''}

      ${s.metadata.var_name ? `
        <div style="margin-bottom:12px">
          <label>Variable Name</label>
          <div class="mono" style="font-size:13px">${escHtml(s.metadata.var_name)}</div>
        </div>` : ''}

      ${s.metadata.command ? `
        <div style="margin-bottom:12px">
          <label>Command</label>
          <div class="mono" style="font-size:12px">${escHtml(s.metadata.command)} ${(s.metadata.args ?? []).map(escHtml).join(' ')}</div>
        </div>` : ''}

      ${extrasHtml ? `<div style="margin-bottom:12px"><label>Extra fields</label>${extrasHtml}</div>` : ''}

      ${s.metadata.notes ? `
        <div style="margin-bottom:12px">
          <label>Notes</label>
          <div style="white-space:pre-wrap;font-size:13px;color:var(--muted);max-height:120px;overflow-y:auto">${escHtml(s.metadata.notes)}</div>
        </div>` : ''}

      <div style="font-size:11px;color:var(--muted);margin-bottom:16px">
        ID: <span class="mono">${escHtml(s.id)}</span>
        &nbsp;&middot;&nbsp; Updated ${timeAgo(s.updated_at)}
      </div>

      <div class="modal-actions">
        <button class="btn-danger btn-sm" id="btn-delete">Delete</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  let revealTimer: ReturnType<typeof setTimeout> | null = null;
  const revealEl = overlay.querySelector<HTMLElement>('#reveal-val')!;
  const timerEl  = overlay.querySelector<HTMLElement>('#reveal-timer')!;
  let revealed = false;

  function hideValue() {
    revealEl.textContent = 'Click to reveal';
    revealEl.style.color = '';
    timerEl.textContent = '';
    revealed = false;
    if (revealTimer) clearTimeout(revealTimer);
  }

  revealEl.addEventListener('click', () => {
    if (revealed) { hideValue(); return; }
    revealEl.textContent = s.value;
    revealEl.style.color = 'var(--success)';
    timerEl.textContent = 'Hidden in 30s';
    revealed = true;
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = setTimeout(hideValue, 30_000);
  });

  overlay.querySelector('#btn-copy')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(s.value);
    toast('Copied — clears in 30s', 'success');
    setTimeout(() => navigator.clipboard.writeText('').catch(() => {}), 30_000);
  });

  overlay.querySelector('#btn-delete')?.addEventListener('click', async () => {
    if (!confirm(`Delete "${s.label}"?`)) return;
    await api.deleteSecret(id);
    toast('Deleted', 'success');
    overlay.remove();
    onDone();
  });

  overlay.querySelector('#btn-close')?.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000)      return 'just now';
  if (diff < 3_600_000)   return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000)  return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString();
}
