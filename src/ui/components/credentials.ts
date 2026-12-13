import * as api from '../client.js';
import { toast } from './toast.js';
import { renderApiAccess } from './api-access.js';
import { escHtml } from '../app.js';
import type { SecretSummary, SecretCategory, CredentialSubtype, SecretMeta } from '../../shared/types.js';
import { icon } from '../icons.js';
import { openEnvImport } from './env-import.js';
import { brandTile } from '../brand.js';
import { getProvider, detectProvider, PROVIDERS } from '../../shared/providers.js';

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

const CAT_ICON: Record<SecretCategory, Parameters<typeof icon>[0]> = {
  credential: 'key',
  env:        'env',
  note:       'note',
  mcp:        'mcp',
  file:       'file',
  mail_oauth: 'mail',
};

const CATEGORIES: SecretCategory[] = ['credential', 'env', 'note', 'mcp', 'file'];

// ─── Main view ───────────────────────────────────────────────────────────────

export async function renderCredentials(root: HTMLElement, profileId: string) {
  if (!profileId) {
    root.innerHTML = `<div class="page"><p class="text-muted">Select a profile to view credentials.</p></div>`;
    return;
  }

  let view: 'grid' | 'services' = (localStorage.getItem('vaultf-cred-view') as 'grid' | 'services') ?? 'grid';
  let providerFilter = '';

  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div>
        <div class="page-title">Credentials</div>
        <div class="page-subtitle" id="cred-summary">&nbsp;</div>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn-ghost btn-icon" id="btn-import-env" title="Import secrets from .env files">${icon('env', 14)} Import .env</button>
        <button class="btn-primary btn-icon" id="btn-add-secret">${icon('plus', 14)} Add secret</button>
      </div>
    </div>
    <div id="service-strip" class="service-strip"></div>
    <div class="toolbar">
      <div class="search-box">${icon('search', 14)}<input id="search-input" placeholder="Search names and tags..." /></div>
      <select id="cat-filter" style="max-width:170px">
        <option value="">All types</option>
        ${CATEGORIES.map(c => `<option value="${c}">${CAT_LABEL[c]}</option>`).join('')}
      </select>
      <div class="seg" role="tablist">
        <button data-view="grid" title="All items">${icon('list', 14)} All</button>
        <button data-view="services" title="Group accounts by service">${icon('connectors', 14)} By service</button>
      </div>
    </div>
    <div id="secrets-grid"></div>
  </div>`;

  const grid = root.querySelector<HTMLElement>('#secrets-grid')!;
  const strip = root.querySelector<HTMLElement>('#service-strip')!;
  let secrets: SecretSummary[] = [];

  async function refresh() {
    secrets = await api.listSecrets(profileId).catch(() => []);
    renderStrip();
    renderGrid();
  }

  function providerCounts(): Array<[string, number]> {
    const m = new Map<string, number>();
    for (const s of secrets) if (s.provider) m.set(s.provider, (m.get(s.provider) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  function renderStrip() {
    const counts = providerCounts();
    const summary = root.querySelector<HTMLElement>('#cred-summary');
    if (summary) {
      summary.textContent = secrets.length
        ? `${secrets.length} item${secrets.length === 1 ? '' : 's'} across ${counts.length} service${counts.length === 1 ? '' : 's'}, encrypted at rest`
        : 'Nothing stored in this profile yet';
    }
    strip.innerHTML = counts.length ? counts.map(([id, n]) => `
      <button class="service-chip ${providerFilter === id ? 'active' : ''}" data-provider="${escHtml(id)}">
        ${brandTile(id, 22)}<span>${escHtml(getProvider(id)?.name ?? id)}</span><span class="chip-count">${n}</span>
      </button>`).join('') : '';
    strip.querySelectorAll<HTMLElement>('[data-provider]').forEach(b => b.addEventListener('click', () => {
      providerFilter = providerFilter === b.dataset['provider'] ? '' : b.dataset['provider']!;
      renderStrip();
      renderGrid();
    }));
  }

  function card(s: SecretSummary): string {
    const sub   = s.metadata.subtype ? `<span class="meta-chip">${escHtml(s.metadata.subtype)}</span>` : '';
    const url   = s.metadata.url_normalized ? `<span>${escHtml(s.metadata.url_normalized)}</span>` : '';
    const user  = s.metadata.username ? `<span>${icon('profile', 11)} ${escHtml(s.metadata.username)}</span>` : '';
    const vname = s.metadata.var_name ? `<span class="mono text-xs">${escHtml(s.metadata.var_name)}</span>` : '';
    const tile  = s.provider
      ? brandTile(s.provider, 38)
      : `<span class="brand-tile cat-tile-icon cat-${s.category}" style="width:38px;height:38px">${icon(CAT_ICON[s.category], 18)}</span>`;
    return `
      <div class="card secret-card" data-id="${s.id}" style="--brand:${escHtml(getProvider(s.provider)?.color ?? 'var(--accent)')}">
        <div class="secret-card-top">
          ${tile}
          <div class="secret-card-head">
            <div class="secret-card-label">${escHtml(s.label)}</div>
            <div class="secret-card-sub"><span class="badge badge-${s.category}">${CAT_LABEL[s.category]}</span>${sub}</div>
          </div>
          <button class="btn-ghost btn-xs card-delete" data-delete="${s.id}" title="Delete">${icon('trash', 13)}</button>
        </div>
        <div class="secret-card-meta">${url}${user}${vname}
          <span style="margin-left:auto">${timeAgo(s.updated_at)}</span>
        </div>
      </div>`;
  }

  function renderGrid() {
    const q   = (root.querySelector<HTMLInputElement>('#search-input')?.value ?? '').toLowerCase();
    const cat = (root.querySelector<HTMLSelectElement>('#cat-filter')?.value ?? '') as SecretCategory | '';
    root.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.classList.toggle('active', b.dataset['view'] === view));
    const filtered = secrets.filter(s =>
      (!q || s.label.toLowerCase().includes(q) || (s.metadata.tags ?? []).some(t => t.toLowerCase().includes(q))
          || (getProvider(s.provider)?.name.toLowerCase().includes(q) ?? false)) &&
      (!cat || s.category === cat) &&
      (!providerFilter || s.provider === providerFilter)
    );

    if (!filtered.length) {
      grid.className = '';
      grid.innerHTML = secrets.length === 0
        ? `<div class="empty-state empty-hero">
             <div class="empty-art">${icon('vault', 30)}</div>
             <div class="empty-title">Your vault is ready</div>
             <div class="empty-desc">Add an API key, token or note, or pick a service from Connectors to get the right fields and a link to where the token lives.</div>
             <div class="flex gap-2" style="margin-top:16px;justify-content:center">
               <button class="btn-primary" data-empty-add>${icon('plus', 14)} Add secret</button>
               <a class="btn-ghost" href="#connectors">${icon('connectors', 14)} Browse connectors</a>
             </div>
           </div>`
        : `<div class="empty-state">
             <div class="empty-art">${icon('search', 26)}</div>
             <div class="empty-title">No matches</div>
             <div class="empty-desc">Try a different search, type or service.</div>
           </div>`;
      grid.querySelector('[data-empty-add]')?.addEventListener('click', () => openAddModal(profileId, refresh));
      return;
    }

    if (view === 'services') {
      const groups = new Map<string, SecretSummary[]>();
      for (const s of filtered) {
        const k = s.provider ?? '';
        groups.set(k, [...(groups.get(k) ?? []), s]);
      }
      const order = [...groups.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : (getProvider(a)?.name ?? a).localeCompare(getProvider(b)?.name ?? b)));
      grid.className = 'service-groups';
      grid.innerHTML = order.map(k => {
        const items = groups.get(k)!;
        const p = getProvider(k);
        return `
          <section class="service-group">
            <header>
              ${k ? brandTile(k, 28) : `<span class="brand-tile" style="width:28px;height:28px">${icon('key', 14)}</span>`}
              <span class="service-name">${escHtml(p?.name ?? 'Other')}</span>
              <span class="chip-count">${items.length} ${items.length === 1 ? 'item' : 'items'}</span>
            </header>
            <div class="secret-grid">${items.map(card).join('')}</div>
          </section>`;
      }).join('');
    } else {
      grid.className = 'secret-grid';
      grid.innerHTML = filtered.map(card).join('');
    }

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
  root.querySelectorAll<HTMLElement>('[data-view]').forEach(b => b.addEventListener('click', () => {
    view = b.dataset['view'] as 'grid' | 'services';
    localStorage.setItem('vaultf-cred-view', view);
    renderGrid();
  }));
  root.querySelector('#btn-add-secret')?.addEventListener('click', () => openAddModal(profileId, refresh));
  root.querySelector('#btn-import-env')?.addEventListener('click', () => openEnvImport(profileId, refresh));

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
              <div class="cat-tile-glyph">${icon(CAT_ICON[c], 16)}</div>
              <div style="font-weight:600;font-size:11.5px">${CAT_LABEL[c]}</div>
            </div>`).join('')}
        </div>
        <input type="hidden" id="m-cat" value="credential" />
      </div>

      <div class="form-row-2">
        <div>
          <label>Name / Label</label>
          <input id="m-label" placeholder="e.g. GitHub - work account" />
        </div>
        <div>
          <label>Service</label>
          <div class="service-select">
            <span id="m-provider-tile">${brandTile(null, 26, '?')}</span>
            <select id="m-provider">
              <option value="">Auto-detect</option>
              ${PROVIDERS.map(p => `<option value="${p.id}">${escHtml(p.name)}</option>`).join('')}
            </select>
          </div>
        </div>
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
            ${icon('eye', 15)}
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

  // Live service preview: explicit choice wins, else detect from name and URL
  const providerSel = overlay.querySelector<HTMLSelectElement>('#m-provider')!;
  const providerTile = overlay.querySelector<HTMLElement>('#m-provider-tile')!;
  function updateProviderTile() {
    const id = providerSel.value || detectProvider({
      label: overlay.querySelector<HTMLInputElement>('#m-label')?.value,
      url: overlay.querySelector<HTMLInputElement>('#m-url')?.value,
    });
    providerTile.innerHTML = brandTile(id, 26, '?');
    providerSel.options[0]!.text = !providerSel.value && id ? `Auto: ${getProvider(id)?.name}` : 'Auto-detect';
  }
  providerSel.addEventListener('change', updateProviderTile);
  overlay.addEventListener('input', e => {
    const t = e.target as HTMLElement;
    if (t.id === 'm-label' || t.id === 'm-url') updateProviderTile();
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
      provider:     providerSel.value || undefined,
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
        <div class="flex items-center gap-3">
        ${(() => {
          const pid = detectProvider({ label: s.label, provider: s.metadata.provider, tags: s.metadata.tags, url: s.metadata.url, url_normalized: s.metadata.url_normalized });
          return pid ? brandTile(pid, 42) : `<span class="brand-tile cat-tile-icon cat-${s.category}" style="width:42px;height:42px">${icon(CAT_ICON[s.category], 20)}</span>`;
        })()}
        <div>
          <div style="font-weight:600;font-size:16px">${escHtml(s.label)}</div>
          <span class="badge badge-${s.category}" style="font-size:11px;margin-top:4px">${CAT_LABEL[s.category]}${sub}</span>
        </div>
        </div>
        <button class="btn-ghost btn-sm" id="btn-close" title="Close">${icon('x', 14)}</button>
      </div>

      <div style="margin-bottom:16px">
        <label>Primary Value</label>
        <div class="reveal-value mono" id="reveal-val" style="cursor:pointer;user-select:none" title="Click to reveal">
          Click to reveal
        </div>
        <div class="flex gap-2" style="margin-top:8px">
          <button class="btn-ghost btn-sm btn-icon" id="btn-copy">${icon('copy', 13)} Copy (30s clear)</button>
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

      ${s.category === 'credential' || s.category === 'env' ? '<div id="api-access-box" style="margin-bottom:16px"></div>' : ''}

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

  const apiBox = overlay.querySelector<HTMLElement>('#api-access-box');
  if (apiBox) {
    const pid = detectProvider({ label: s.label, provider: s.metadata.provider, tags: s.metadata.tags, url: s.metadata.url, url_normalized: s.metadata.url_normalized });
    void renderApiAccess(apiBox, s.id, pid);
  }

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
