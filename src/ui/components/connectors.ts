/**
 * Connectors — pre-built service templates.
 * Each connector pre-fills the Add Secret form with the right fields
 * and links directly to the service's token/API page.
 */

import * as api from '../client.js';
import { toast } from './toast.js';
import { escHtml } from '../app.js';
import type { SecretCategory, CredentialSubtype, SecretMeta } from '../../shared/types.js';

// ─── Connector definitions ────────────────────────────────────────────────────

interface Field {
  id: string;
  label: string;
  placeholder: string;
  type?: 'text' | 'password' | 'url';
  hint?: string;
}

interface Connector {
  id: string;
  name: string;
  logo: string;          // emoji or initials
  color: string;         // accent color
  category: SecretCategory;
  subtype: CredentialSubtype;
  description: string;
  tokenUrl: string;      // where to get the credential
  fields: Field[];
  notes?: string;
}

const CONNECTORS: Connector[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    logo: 'CF',
    color: '#f38020',
    category: 'credential',
    subtype: 'api-key',
    description: 'API token for Cloudflare — DNS, Workers, Pages, R2.',
    tokenUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    fields: [
      { id: 'value',    label: 'API Token',   placeholder: 'cfat_xxxxxxxxxxxx',    type: 'password' },
      { id: 'username', label: 'Account Email', placeholder: 'you@example.com',   type: 'text' },
      { id: 'extra-account-id', label: 'Account ID', placeholder: '1234abcd...',  type: 'text', hint: 'Found in the right sidebar of any Cloudflare dashboard page' },
    ],
    notes: 'Create a scoped token — avoid Global API Keys.',
  },
  {
    id: 'github',
    name: 'GitHub',
    logo: 'GH',
    color: '#6e40c9',
    category: 'credential',
    subtype: 'api-key',
    description: 'Personal access token (classic or fine-grained).',
    tokenUrl: 'https://github.com/settings/tokens',
    fields: [
      { id: 'value',    label: 'Personal Access Token', placeholder: 'ghp_xxxxxxxxxxxx', type: 'password' },
      { id: 'username', label: 'GitHub Username',        placeholder: 'your-username',    type: 'text' },
    ],
  },
  {
    id: 'zoho-mail',
    name: 'Zoho Mail',
    logo: 'ZM',
    color: '#e42527',
    category: 'credential',
    subtype: 'oauth-token',
    description: 'OAuth client credentials for Zoho Mail API.',
    tokenUrl: 'https://api-console.zoho.com/',
    fields: [
      { id: 'value',       label: 'Client Secret',  placeholder: 'xxxxxxxxxxxxxxxxxxxxxxxx', type: 'password' },
      { id: 'username',    label: 'Client ID',       placeholder: '1000.xxxxxxxxxxxxxxxx',   type: 'text' },
      { id: 'extra-email', label: 'Account Email',  placeholder: 'you@zoho.com',             type: 'text' },
    ],
    notes: 'Generate via Zoho API Console → Server-based Applications.',
  },
  {
    id: 'gmail',
    name: 'Gmail / Google',
    logo: 'G',
    color: '#ea4335',
    category: 'credential',
    subtype: 'oauth-token',
    description: 'OAuth2 client credentials for Google APIs.',
    tokenUrl: 'https://console.cloud.google.com/apis/credentials',
    fields: [
      { id: 'value',         label: 'Client Secret', placeholder: 'GOCSPX-xxxxxxxxx',      type: 'password' },
      { id: 'username',      label: 'Client ID',      placeholder: 'xxxxxxxx.apps.googleusercontent.com', type: 'text' },
      { id: 'extra-account', label: 'Google Account', placeholder: 'you@gmail.com',         type: 'text' },
    ],
  },
  {
    id: 'discord',
    name: 'Discord',
    logo: 'DC',
    color: '#5865f2',
    category: 'credential',
    subtype: 'api-key',
    description: 'Bot token or OAuth2 credentials.',
    tokenUrl: 'https://discord.com/developers/applications',
    fields: [
      { id: 'value',        label: 'Bot Token / Secret', placeholder: 'MTxxxxxxxx.xxxxxx', type: 'password' },
      { id: 'username',     label: 'Application ID',     placeholder: '1234567890',         type: 'text' },
      { id: 'extra-server', label: 'Server / Guild ID',  placeholder: '9876543210',         type: 'text', hint: 'Right-click your server → Copy Server ID (developer mode must be on)' },
    ],
  },
  {
    id: 'bitwarden',
    name: 'Bitwarden',
    logo: 'BW',
    color: '#175ddc',
    category: 'credential',
    subtype: 'api-key',
    description: 'Bitwarden Secrets Manager or personal API key.',
    tokenUrl: 'https://vault.bitwarden.com/#/settings/security/security-keys',
    fields: [
      { id: 'value',       label: 'Client Secret', placeholder: 'xxxxxxxxxxxxxxxxxxxxxxxx', type: 'password' },
      { id: 'username',    label: 'Client ID',      placeholder: 'user.xxxxxxxxx',           type: 'text' },
    ],
    notes: 'Account Settings → Security → API Key.',
  },
  {
    id: 'supabase',
    name: 'Supabase',
    logo: 'SB',
    color: '#3ecf8e',
    category: 'credential',
    subtype: 'api-key',
    description: 'Service role key and anon key for a Supabase project.',
    tokenUrl: 'https://supabase.com/dashboard/project/_/settings/api',
    fields: [
      { id: 'value',           label: 'Service Role Key', placeholder: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...', type: 'password' },
      { id: 'extra-anon',      label: 'Anon / Public Key', placeholder: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...', type: 'password', hint: 'Safe to expose in frontend — still worth storing here' },
      { id: 'extra-url',       label: 'Project URL',       placeholder: 'https://xxxx.supabase.co', type: 'url' },
    ],
    notes: 'Store the service role key here, never in frontend code.',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    logo: 'AI',
    color: '#10a37f',
    category: 'credential',
    subtype: 'api-key',
    description: 'OpenAI API key for GPT, embeddings, and DALL-E.',
    tokenUrl: 'https://platform.openai.com/api-keys',
    fields: [
      { id: 'value',    label: 'API Key',      placeholder: 'sk-proj-xxxxxxxxxxxxxxxx', type: 'password' },
      { id: 'username', label: 'Organization', placeholder: 'org-xxxxxxxxxxxx',          type: 'text' },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    logo: 'AN',
    color: '#d4a574',
    category: 'credential',
    subtype: 'api-key',
    description: 'Anthropic API key for Claude.',
    tokenUrl: 'https://console.anthropic.com/settings/keys',
    fields: [
      { id: 'value', label: 'API Key', placeholder: 'sk-ant-api03-xxxxxxxxxxxxxxxx', type: 'password' },
    ],
  },
  {
    id: 'netlify',
    name: 'Netlify',
    logo: 'NT',
    color: '#00c7b7',
    category: 'credential',
    subtype: 'api-key',
    description: 'Personal access token for Netlify deployments.',
    tokenUrl: 'https://app.netlify.com/user/applications#personal-access-tokens',
    fields: [
      { id: 'value', label: 'Personal Access Token', placeholder: 'nfp_xxxxxxxxxxxxxxxxxxxxxxxx', type: 'password' },
    ],
  },
  {
    id: 'vercel',
    name: 'Vercel',
    logo: 'VC',
    color: '#ffffff',
    category: 'credential',
    subtype: 'api-key',
    description: 'Access token for Vercel deployments and API.',
    tokenUrl: 'https://vercel.com/account/tokens',
    fields: [
      { id: 'value',    label: 'Access Token', placeholder: 'xxxxxxxxxxxxxxxxxxxxxxxx', type: 'password' },
      { id: 'username', label: 'Team ID (optional)', placeholder: 'team_xxxxxxxxxxxx', type: 'text' },
    ],
  },
  {
    id: 'aws',
    name: 'AWS',
    logo: 'AWS',
    color: '#ff9900',
    category: 'credential',
    subtype: 'api-key',
    description: 'IAM access key and secret for AWS services.',
    tokenUrl: 'https://console.aws.amazon.com/iam/home#/security_credentials',
    fields: [
      { id: 'username',       label: 'Access Key ID',     placeholder: 'AKIAIOSFODNN7EXAMPLE',    type: 'text' },
      { id: 'value',          label: 'Secret Access Key', placeholder: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', type: 'password' },
      { id: 'extra-region',   label: 'Default Region',    placeholder: 'us-east-1',                type: 'text' },
    ],
    notes: 'Use IAM roles with least-privilege. Rotate regularly.',
  },
  {
    id: 'custom-db',
    name: 'Database',
    logo: 'DB',
    color: '#4f86c6',
    category: 'credential',
    subtype: 'database-url',
    description: 'Database connection string (Postgres, MySQL, MongoDB, etc.).',
    tokenUrl: '',
    fields: [
      { id: 'value',    label: 'Connection URL', placeholder: 'postgresql://user:pass@host:5432/dbname', type: 'password' },
      { id: 'username', label: 'Username',        placeholder: 'db_user', type: 'text' },
      { id: 'extra-host', label: 'Host',          placeholder: 'db.example.com', type: 'text' },
    ],
  },
];

// Group connectors
const GROUPS: Array<{ label: string; ids: string[] }> = [
  { label: 'Infrastructure & Cloud',  ids: ['cloudflare', 'aws', 'netlify', 'vercel', 'supabase'] },
  { label: 'AI Providers',            ids: ['openai', 'anthropic'] },
  { label: 'Communication & Identity', ids: ['github', 'discord', 'gmail', 'zoho-mail', 'bitwarden'] },
  { label: 'Data',                    ids: ['custom-db'] },
];

// ─── Main render ──────────────────────────────────────────────────────────────

export async function renderConnectors(root: HTMLElement, profileId: string) {
  const profiles = await api.listProfiles().catch(() => []);

  root.innerHTML = `<div class="page">
    <div class="page-header">
      <div>
        <div class="page-title">Connectors</div>
        <div class="text-muted text-sm" style="margin-top:2px">
          Pre-built templates — click any service to add its credentials to your vault.
        </div>
      </div>
      ${profiles.length > 1 ? `
        <select id="conn-profile" style="max-width:160px">
          ${profiles.map(p => `<option value="${p.id}" ${p.id === profileId ? 'selected' : ''}>${escHtml(p.display)}</option>`).join('')}
        </select>` : ''}
    </div>

    ${GROUPS.map(g => {
      const conns = g.ids.map(id => CONNECTORS.find(c => c.id === id)).filter(Boolean) as Connector[];
      return `
        <div style="margin-bottom:28px">
          <div style="font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.06em;
                      color:var(--muted);margin-bottom:12px">${g.label}</div>
          <div class="connector-grid">
            ${conns.map(c => connectorCard(c)).join('')}
          </div>
        </div>`;
    }).join('')}
  </div>

  <style>
    .connector-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 10px;
    }
    .connector-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px 14px;
      cursor: pointer;
      transition: border-color .15s, transform .1s;
      display: flex;
      flex-direction: column;
      gap: 8px;
      position: relative;
    }
    .connector-card:hover {
      border-color: var(--muted);
      transform: translateY(-1px);
    }
    .connector-logo {
      width: 36px; height: 36px;
      border-radius: 8px;
      display: flex; align-items: center; justify-content: center;
      font-weight: 700; font-size: 11px; letter-spacing: -.5px;
      flex-shrink: 0;
    }
    .connector-name { font-weight: 600; font-size: 13px; }
    .connector-desc { font-size: 11px; color: var(--muted); line-height: 1.4; }
    .connector-link {
      font-size: 10px; color: var(--accent);
      text-decoration: none; display: inline-block; margin-top: 2px;
    }
    .connector-link:hover { text-decoration: underline; }
  </style>`;

  // Active profile
  let activeProfile = profileId;
  root.querySelector<HTMLSelectElement>('#conn-profile')?.addEventListener('change', e => {
    activeProfile = (e.target as HTMLSelectElement).value;
  });

  // Click handlers
  root.querySelectorAll<HTMLElement>('[data-connector]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset['connector']!;
      const conn = CONNECTORS.find(c => c.id === id);
      if (conn) openConnectorModal(conn, activeProfile);
    });
  });
}

function connectorCard(c: Connector): string {
  const logoStyle = `background:${c.color}22;color:${c.color}`;
  return `
    <div class="connector-card" data-connector="${c.id}">
      <div class="connector-logo" style="${logoStyle}">${escHtml(c.logo)}</div>
      <div class="connector-name">${escHtml(c.name)}</div>
      <div class="connector-desc">${escHtml(c.description)}</div>
      ${c.tokenUrl ? `<a class="connector-link" href="${escHtml(c.tokenUrl)}" target="_blank"
         onclick="event.stopPropagation()">Get token &rarr;</a>` : ''}
    </div>`;
}

// ─── Connector modal ──────────────────────────────────────────────────────────

function openConnectorModal(conn: Connector, profileId: string) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  const logoStyle = `background:${conn.color}22;color:${conn.color}`;

  overlay.innerHTML = `
    <div class="modal" style="max-width:500px">
      <div class="flex gap-3 items-center" style="margin-bottom:16px">
        <div class="connector-logo" style="${logoStyle};width:40px;height:40px;border-radius:9px;
             display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex-shrink:0">
          ${escHtml(conn.logo)}
        </div>
        <div>
          <div style="font-weight:600;font-size:16px">${escHtml(conn.name)}</div>
          <div style="font-size:12px;color:var(--muted)">${escHtml(conn.description)}</div>
        </div>
      </div>

      ${conn.tokenUrl ? `
        <div style="background:rgba(99,102,241,.08);border:1px solid rgba(99,102,241,.2);
                    border-radius:8px;padding:10px 14px;margin-bottom:16px;
                    display:flex;align-items:center;justify-content:space-between;gap:12px">
          <span style="font-size:12px;color:var(--muted)">Don't have credentials yet?</span>
          <a href="${escHtml(conn.tokenUrl)}" target="_blank"
             style="font-size:12px;color:var(--accent);white-space:nowrap;font-weight:500">
            Open ${escHtml(conn.name)} &rarr;
          </a>
        </div>` : ''}

      <div class="form-row">
        <label>Name / Label</label>
        <input id="conn-label" value="${escHtml(conn.name)}" />
      </div>

      ${conn.fields.map(f => {
        const isExtraField = f.id.startsWith('extra-');
        const isValue = f.id === 'value';
        const isPassword = f.type === 'password';
        return `
          <div class="form-row">
            <label>${escHtml(f.label)}</label>
            <div style="position:relative">
              <input id="conn-${escHtml(f.id)}"
                     type="${isPassword ? 'password' : (f.type ?? 'text')}"
                     placeholder="${escHtml(f.placeholder)}"
                     ${isPassword ? `style="padding-right:44px"` : ''} />
              ${isPassword ? `
                <button type="button" data-toggle-for="conn-${escHtml(f.id)}"
                  style="position:absolute;right:0;top:0;bottom:0;width:40px;background:none;border:none;
                         color:var(--muted);cursor:pointer;font-size:13px;border-left:1px solid var(--border)">
                  &#x1F441;
                </button>` : ''}
            </div>
            ${f.hint ? `<div style="font-size:11px;color:var(--muted);margin-top:3px">${escHtml(f.hint)}</div>` : ''}
          </div>`;
      }).join('')}

      ${conn.notes ? `
        <div style="background:rgba(245,158,11,.07);border:1px solid rgba(245,158,11,.2);
                    border-radius:6px;padding:8px 12px;font-size:12px;color:var(--warn);margin-bottom:4px">
          ${escHtml(conn.notes)}
        </div>` : ''}

      <div class="modal-actions">
        <button class="btn-ghost" id="conn-cancel">Cancel</button>
        <button class="btn-primary" id="conn-save">Save to vault</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // Show/hide toggles for all password fields
  overlay.querySelectorAll<HTMLButtonElement>('[data-toggle-for]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = overlay.querySelector<HTMLInputElement>(`#${btn.dataset['toggleFor']}`)!;
      if (inp.type === 'password') { inp.type = 'text'; btn.style.color = 'var(--accent)'; }
      else { inp.type = 'password'; btn.style.color = 'var(--muted)'; }
    });
  });

  async function save() {
    const label = (overlay.querySelector<HTMLInputElement>('#conn-label')?.value ?? '').trim();
    const value = overlay.querySelector<HTMLInputElement>('#conn-value')?.value ?? '';
    if (!label) { toast('Label required', 'error'); return; }
    if (!value) { toast(`${conn.fields.find(f => f.id === 'value')?.label ?? 'Primary value'} required`, 'error'); return; }

    // Collect extras
    const extras: Array<{ key: string; value: string }> = [];
    conn.fields.forEach(f => {
      if (!f.id.startsWith('extra-')) return;
      const v = overlay.querySelector<HTMLInputElement>(`#conn-${f.id}`)?.value.trim();
      if (v) extras.push({ key: f.label, value: v });
    });

    const username = overlay.querySelector<HTMLInputElement>('#conn-username')?.value.trim();

    const meta: SecretMeta = {
      subtype: conn.subtype,
      url: conn.tokenUrl || undefined,
      url_normalized: conn.tokenUrl ? new URL(conn.tokenUrl).hostname : undefined,
      username: username || undefined,
      notes: conn.notes || undefined,
      extras: extras.length ? extras : undefined,
    };

    try {
      await api.createSecret(profileId, {
        category: conn.category,
        label,
        value,
        metadata: meta,
      });
      toast(`${conn.name} saved`, 'success');
      overlay.remove();
    } catch (e: unknown) {
      toast(e instanceof Error ? e.message : 'Failed to save', 'error');
    }
  }

  overlay.querySelector('#conn-save')?.addEventListener('click', save);
  overlay.querySelector('#conn-cancel')?.addEventListener('click', () => overlay.remove());
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  setTimeout(() => overlay.querySelector<HTMLInputElement>('#conn-label')?.focus(), 50);
}
